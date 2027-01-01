/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="../Common/FileUtil.ts" />

/// <reference path="./SettingsUtil.ts" />
/// <reference path="./LibraryUtil.ts" />

namespace CatalogueLibrary {
	export async function listEntries(cataloguePath: string): Promise<Dict<any>> {
		const catalogueData = await FileUtil.readJSONLocked(cataloguePath) ?? {};
		return catalogueData.entries ?? {};
	}

	export async function listNames(cataloguePath: string): Promise<Dict<string>> {
		const result = {};
		const entries = await listEntries(cataloguePath);
		for (const id in entries) {
			const { title, dir } = entries[id];
			result[id] = LibraryUtil.buildName(title, dir);
		}
		return result;
	}

	export async function create<Type>(indexPath: string, cataloguePath: string, name: string, data: Type): Promise<string> {
		const id = await LibraryUtil.nextID(indexPath);
		const { title, dir } = LibraryUtil.parseName(name);
		const entry = SettingsUtil.merge(data, { title, dir });
		await setEntry(cataloguePath, id, entry);
		return id;
	}

	export async function read<Type>(cataloguePath: string, id: string, defaults: Type): Promise<Type> {
		const entry = await getEntry(cataloguePath, id);
		if (entry) {
			return SettingsUtil.merge(defaults, entry);
		}
		return null;
	}

	export async function edit<Type>(cataloguePath: string, id: string, overrides: Partial<Type>, defaults: Type): Promise<Type> {
		const entry = await getEntry(cataloguePath, id);
		if (entry) {
			const merged = SettingsUtil.merge(entry, overrides);
			await setEntry(cataloguePath, id, merged);
			return SettingsUtil.merge(defaults, merged);
		}
		return null;
	}

	// TODO: Return success?
	export async function rename(rootPath: string, cataloguePath: string, id: string, name: string): Promise<void> {
		const entry = await getEntry(cataloguePath, id);
		if (entry) {
			const { title, dir } = LibraryUtil.parseName(name);
			const updated = SettingsUtil.merge(entry, { title, dir });
			// await renameFiles(rootPath, id, entry, updated);
			await setEntry(cataloguePath, id, updated);
		}
	}

	// TODO: Return success?
	export async function remove(rootPath: string, cataloguePath: string, id: string): Promise<void> {
		const entry = await getEntry(cataloguePath, id);
		if (entry) {
			// await removeFiles(rootPath, id, entry);
			await removeEntry(cataloguePath, id);
		}
	}

	// TODO: Return success?
	export async function attach(rootPath: string, cataloguePath: string, id: string, key: string, ext: string, sourcePath: string): Promise<void> {
		const entry = await getEntry(cataloguePath, id);
		if (entry) {
			const relativePath = LibraryUtil.buildPath(id, entry.dir, entry.title, ext);
			const absolutePath = NodeUtil.getPath(rootPath, relativePath);
			await NodeUtil.rename(sourcePath, absolutePath);
			entry[key] = absolutePath;
			await setEntry(cataloguePath, id, entry);
		}
	}

	async function getEntry(path: string, id: string): Promise<any> {
		const lock = await FileUtil.lock(path);
		try {
			const data = await FileUtil.readJSONRAW(path) ?? {};
			const entries = data.entries ?? {};
			return entries[id];
		} finally {
			lock.release();
		}
	}

	async function setEntry(path: string, id: string, entry: any): Promise<void> {
		const lock = await FileUtil.lock(path);
		try {
			const data = await FileUtil.readJSONRAW(path) ?? {};
			data.entries = data.entries ?? {};
			data.entries[id] = entry;
			await FileUtil.writeJSONRAW(path, data);
		} finally {
			lock.release();
		}
	}

	async function removeEntry(path: string, id: string): Promise<void> {
		const lock = await FileUtil.lock(path);
		try {
			const data = await FileUtil.readJSONRAW(path);
			if (data) {
				if (data.entries) {
					delete data.entries[id];
					await FileUtil.writeJSONRAW(path, data);
				}
			}
		} finally {
			lock.release();
		}
	}
}
