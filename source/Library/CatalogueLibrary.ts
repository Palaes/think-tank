/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="./SettingsUtil.ts" />
/// <reference path="./LibraryUtil.ts" />

namespace CatalogueLibrary {
	// Entries live in catalogue.json keyed by id; attachments live at rootPath/dir/id-title.key.ext.
	export async function ensure(cataloguePath: string): Promise<void> {
		await NodeUtil.makeDir(NodeUtil.path.dirname(cataloguePath), { recursive: true });
		await SettingsUtil.ensure(cataloguePath, { lastIndex: 0, entries: {} });
	}

	export async function listTitles(cataloguePath: string, query = {}): Promise<Dict<{ dir: string, title: string }>> {
		// TODO: Implement query.
		const entries = await LibraryUtil.readEntries<any>(cataloguePath);
		const result: Dict<{ dir: string, title: string }> = {};
		for (const id in entries) {
			const entry = entries[id];
			result[id] = { dir: entry.dir ?? "", title: entry.title ?? "" };
		}
		return result;
	}

	export async function listItems(cataloguePath: string, defaults = {}, query = {}): Promise<Dict<any>> {
		// TODO: Implement query.
		const entries = await LibraryUtil.readEntries<any>(cataloguePath);
		const result: Dict<any> = {};
		for (const id in entries) {
			result[id] = SettingsUtil.mergeAll(defaults, entries[id]);
		}
		return result;
	}

	// Saves an entry under a new id with dir and title, and returns the id.
	export async function create(cataloguePath: string, dir = "", title = "", data = {}, defaults = {}): Promise<string> {
		const { year, month, day, padded } = await LibraryUtil.nextParts(cataloguePath);
		const id = `${year}-${month}-${day}-${padded}`;
		const entry = SettingsUtil.mergeAll(defaults, data, {
			dir: LibraryUtil.cleanDir(dir),
			title: LibraryUtil.cleanTitle(title)
		});
		await LibraryUtil.setEntry(cataloguePath, id, entry);
		return id;
	}

	// Records the attachment path under the entry's key property.
	export async function attach(rootPath: string, cataloguePath: string, id: string, dir: string, title: string, key: string, ext: string, defaults = {}): Promise<any> {
		// TODO: Writing the file content and inferring description fields belong to the workshop, not here.
		const entry = await LibraryUtil.getEntry<any>(cataloguePath, id) ?? {};
		entry[key] = LibraryUtil.buildPath(id, dir, title, key, ext);
		await LibraryUtil.setEntry(cataloguePath, id, entry);
		return SettingsUtil.mergeAll(defaults, entry);
	}

	export async function read(cataloguePath: string, id: string, defaults = {}): Promise<any> {
		const entry = await LibraryUtil.getEntry<any>(cataloguePath, id);
		if (entry == null) {
			return null;
		}
		return SettingsUtil.mergeAll(defaults, entry);
	}

	// Edits the entry and moves attachments whose dir or title changed, updating their stored paths.
	export async function edit(rootPath: string, cataloguePath: string, id: string, dir?: string, title?: string, data = {}, defaults = {}): Promise<any> {
		const entry = await LibraryUtil.getEntry<any>(cataloguePath, id);
		if (entry == null) {
			return null;
		}
		const oldDir = entry.dir ?? "";
		const oldTitle = entry.title ?? "";
		const newDir = dir === undefined ? oldDir : LibraryUtil.cleanDir(dir);
		const newTitle = title === undefined ? oldTitle : LibraryUtil.cleanTitle(title);
		const updated = SettingsUtil.mergeAll(entry, data, { dir: newDir, title: newTitle });
		if (newDir != oldDir || newTitle != oldTitle) {
			await moveAttachments(rootPath, id, entry, updated, newDir, newTitle);
		}
		await LibraryUtil.setEntry(cataloguePath, id, updated);
		return SettingsUtil.mergeAll(defaults, updated);
	}

	// Removes the entry and its attachment files, returning the removed item with defaults.
	export async function remove(rootPath: string, cataloguePath: string, id: string, defaults = {}): Promise<any> {
		const entry = await LibraryUtil.getEntry<any>(cataloguePath, id);
		if (entry == null) {
			return null;
		}
		for (const key in entry) {
			const value = entry[key];
			if (typeof value != "string") {
				continue;
			}
			const parsed = LibraryUtil.parsePath(value);
			if (parsed == null || parsed.id != id || parsed.ext == "") {
				continue;
			}
			try {
				await NodeUtil.remove(NodeUtil.getPath(rootPath, value));
			} catch {
				// the attachment may already be gone
			}
		}
		await LibraryUtil.removeEntry(cataloguePath, id);
		return SettingsUtil.mergeAll(defaults, entry);
	}

	export async function update(rootPath: string, cataloguePath: string): Promise<void> {
		// TODO: Reconcile files and catalogue entries.
		// - Walk all files under rootPath.
		// - Files matching dir/id-title.key.ext whose id has no entry: a missing-entry callback creates the entry with { [key]: path }.
		// - Files matching no pattern: a stray-file callback decides whether to move, adopt or ignore them.
		// - For every entry and every known key: a missing-key callback supplies content or data when the file is absent.
		// - Move or rename files whose dir, title or key differs from the entry, and update the stored entry paths.
		// - Repair lastIndex from the highest key in entries and files.
	}

	async function moveAttachments(rootPath: string, id: string, entry: any, updated: any, dir: string, title: string): Promise<void> {
		for (const key in entry) {
			const value = entry[key];
			if (typeof value != "string") {
				continue;
			}
			const parsed = LibraryUtil.parsePath(value);
			if (parsed == null || parsed.id != id || parsed.ext == "") {
				continue;
			}
			const newValue = LibraryUtil.buildPath(id, dir, title, parsed.key, parsed.ext);
			if (newValue == value) {
				continue;
			}
			const newPath = NodeUtil.getPath(rootPath, newValue);
			await NodeUtil.makeDir(NodeUtil.path.dirname(newPath), { recursive: true });
			try {
				await NodeUtil.rename(NodeUtil.getPath(rootPath, value), newPath);
			} catch {
				// the attachment may already be gone
			}
			updated[key] = newValue;
		}
	}
}
