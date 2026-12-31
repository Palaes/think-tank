/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="../Common/FileUtil.ts" />
/// <reference path="./SettingsUtil.ts" />
/// <reference path="./LibraryUtil.ts" />

namespace FolderLibrary {
	// rootPath/dir/id-title/ is the item; settings.json inside holds the data.
	export async function ensure(rootPath: string, indexPath?: string): Promise<void> {
		await NodeUtil.makeDir(rootPath, { recursive: true });
		if (indexPath) {
			await NodeUtil.makeDir(NodeUtil.path.dirname(indexPath), { recursive: true });
			await SettingsUtil.ensure(indexPath, { lastIndex: 0 });
		}
	}

	export async function listTitles(rootPath: string, query = {}): Promise<Dict<{ dir: string, title: string }>> {
		// TODO: Implement query.
		const result: Dict<{ dir: string, title: string }> = {};
		for (const name of await listItemFolders(rootPath)) {
			const parsed = LibraryUtil.parseName(name);
			if (parsed == null) {
				continue;
			}
			result[parsed.id] = { dir: parsed.dir, title: parsed.title };
		}
		return result;
	}

	export async function listItems(rootPath: string, defaults = {}, query = {}): Promise<Dict<any>> {
		// TODO: Implement query.
		const result: Dict<any> = {};
		for (const name of await listItemFolders(rootPath)) {
			const parsed = LibraryUtil.parseName(name);
			if (parsed == null) {
				continue;
			}
			const settingsPath = NodeUtil.getPath(rootPath, name, "settings.json");
			const settings = await SettingsUtil.read(settingsPath, defaults);
			result[parsed.id] = { ...settings, dir: parsed.dir, title: parsed.title };
		}
		return result;
	}

	// Creates rootPath/dir/id-title and returns the id.
	export async function create(rootPath: string, indexPath: string, dir = "", title = "", data = {}, defaults = {}): Promise<string> {
		const { year, month, day, padded } = await LibraryUtil.nextParts(indexPath);
		const id = `${year}-${month}-${day}-${padded}`;
		const name = LibraryUtil.buildName(id, dir, title);
		const folderPath = NodeUtil.getPath(rootPath, name);
		await NodeUtil.makeDir(folderPath, { recursive: true });
		const settingsPath = NodeUtil.getPath(folderPath, "settings.json");
		await SettingsUtil.edit(settingsPath, data, defaults);
		return id;
	}

	// Finds the folder by id and returns { ...defaults, ...settings, dir, title }.
	export async function read(rootPath: string, id: string, defaults = {}): Promise<any> {
		const folder = await findItemFolder(rootPath, id);
		if (folder == null) {
			return null;
		}
		const settingsPath = NodeUtil.getPath(folder.path, "settings.json");
		const settings = await SettingsUtil.read(settingsPath, defaults);
		return { ...settings, dir: folder.dir, title: folder.title };
	}

	// Moves or renames the folder to rootPath/dir/id-title and merges the data.
	export async function edit(rootPath: string, id: string, dir?: string, title?: string, data = {}, defaults = {}): Promise<any> {
		const folder = await findItemFolder(rootPath, id);
		if (folder == null) {
			return null;
		}
		const newDir = dir === undefined ? folder.dir : dir;
		const newTitle = title === undefined ? folder.title : title;
		const newName = LibraryUtil.buildName(id, newDir, newTitle);
		let folderPath = folder.path;
		if (newName != folder.name) {
			const newPath = NodeUtil.getPath(rootPath, newName);
			await NodeUtil.makeDir(NodeUtil.path.dirname(newPath), { recursive: true });
			await NodeUtil.rename(folder.path, newPath);
			folderPath = newPath;
		}
		const settingsPath = NodeUtil.getPath(folderPath, "settings.json");
		const settings = await SettingsUtil.edit(settingsPath, data, defaults);
		const parsed = LibraryUtil.parseName(newName);
		return { ...settings, dir: parsed.dir, title: parsed.title };
	}

	// Returns { ...defaults, ...settings, dir, title } and then removes the folder.
	export async function remove(rootPath: string, id: string, defaults = {}): Promise<any> {
		const folder = await findItemFolder(rootPath, id);
		if (folder == null) {
			return null;
		}
		const settingsPath = NodeUtil.getPath(folder.path, "settings.json");
		const settings = await SettingsUtil.read(settingsPath, defaults);
		const result = { ...settings, dir: folder.dir, title: folder.title };
		await NodeUtil.remove(folder.path, { recursive: true });
		return result;
	}

	export async function update(rootPath: string): Promise<void> {
		// TODO: Reconcile old-style folders with the canonical layout.
		// - Scan all item folders under rootPath, including folders whose names do not parse yet.
		// - Read the old settings.json title and dir where present.
		// - Assign canonical ids where the folder name has no key, and rename folders to dir/id-title.
		// - Fill missing settings defaults and move the old title/dir fields out of settings.
		// - Repair the index file from the highest existing key.
		// - Report or remove orphan folders.
	}

	async function listItemFolders(rootPath: string): Promise<string[]> {
		const result = [];
		await scan(rootPath, "");
		result.sort();
		return result;

		async function scan(folderPath: string, relative: string): Promise<void> {
			let names = [];
			try {
				names = await NodeUtil.readDir(folderPath);
			} catch {
				// the root may not exist yet
			}
			for (const name of names) {
				const childPath = NodeUtil.getPath(folderPath, name);
				let stat;
				try {
					stat = await NodeUtil.fs.promises.stat(childPath);
				} catch {
					// the folder may vanish during the scan
				}
				if (stat == null || stat.isDirectory() == false) {
					continue;
				}
				const relativePath = relative ? `${relative}/${name}` : name;
				if (await FileUtil.exists(NodeUtil.getPath(childPath, "settings.json"))) {
					result.push(relativePath);
				} else {
					await scan(childPath, relativePath);
				}
			}
		}
	}

	async function findItemFolder(rootPath: string, id: string): Promise<{ name: string, path: string, dir: string, title: string }> {
		for (const name of await listItemFolders(rootPath)) {
			const parsed = LibraryUtil.parseName(name);
			if (parsed == null || parsed.id != id) {
				continue;
			}
			return {
				name,
				path: NodeUtil.getPath(rootPath, name),
				dir: parsed.dir,
				title: parsed.title
			};
		}
		return null;
	}
}
