/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="../Common/FileUtil.ts" />

/// <reference path="./SettingsUtil.ts" />
/// <reference path="./LibraryUtil.ts" />

namespace FolderLibrary {
	export async function listEntries(rootPath: string): Promise<Dict<any>> {
		const result = {};
		for (const itemPath of await listFolders(rootPath)) {
			const { id } = LibraryUtil.parsePath(itemPath);
			const settingsPath = NodeUtil.getPath(rootPath, itemPath, "settings.json");
			result[id] = await FileUtil.readJSONLocked(settingsPath);
		}
		return result;
	}

	export async function listNames(rootPath: string): Promise<Dict<string>> {
		const result = {};
		for (const itemPath of await listFolders(rootPath)) {
			const { id, dir, title } = LibraryUtil.parsePath(itemPath);
			result[id] = LibraryUtil.buildName(title, dir);
		}
		return result;
	}

	export async function resolve(rootPath: string, searchID: string): Promise<string> {
		for (const itemPath of await listFolders(rootPath)) {
			const { id } = LibraryUtil.parsePath(itemPath);
			if (id == searchID) {
				return NodeUtil.getPath(rootPath, itemPath);
			}
		}
		return null;
	}

	export async function create<Type>(rootPath: string, indexPath: string, name: string, data: Type): Promise<string> {
		const id = await LibraryUtil.nextID(indexPath);
		const { title, dir } = LibraryUtil.parseName(name);
		const itemPath = LibraryUtil.buildPath(id, dir, title);
		const settingsPath = NodeUtil.getPath(rootPath, itemPath, "settings.json");
		await FileUtil.writeJSONLocked(settingsPath, data);
		return id;
	}

	export async function read<Type>(rootPath: string, id: string, defaults: Type): Promise<Type> {
		const resolvedPath = await resolve(rootPath, id);
		if (resolvedPath) {
			const settingsPath = NodeUtil.getPath(resolvedPath, "settings.json");
			return await SettingsUtil.read(settingsPath, defaults);
		}
		return null;
	}

	export async function edit<Type>(rootPath: string, id: string, overrides: Partial<Type>, defaults: Type): Promise<Type> {
		const resolvedPath = await resolve(rootPath, id);
		if (resolvedPath) {
			const settingsPath = NodeUtil.getPath(resolvedPath, "settings.json");
			return await SettingsUtil.edit(settingsPath, overrides, defaults);
		}
		return null;
	}

	// TODO: Return success?
	export async function rename(rootPath: string, id: string, name: string): Promise<void> {
		const resolvedPath = await resolve(rootPath, id);
		if (resolvedPath) {
			const { title, dir } = LibraryUtil.parseName(name);
			const relativePath = LibraryUtil.buildPath(id, dir, title);
			const absolutePath = NodeUtil.getPath(rootPath, relativePath);
			await NodeUtil.rename(resolvedPath, absolutePath);
		}
	}

	// TODO: Return success?
	export async function remove(rootPath: string, id: string): Promise<void> {
		const resolvedPath = await resolve(rootPath, id);
		if (resolvedPath) {
			await NodeUtil.remove(resolvedPath);
		}
	}

	export async function listFolders(rootPath: string): Promise<string[]> {
		const result = [];
		await scanFolders(rootPath, "", result);
		result.sort();
		return result;
	}

	async function scanFolders(absolutePath: string, relativePath: string, output: string[]): Promise<void> {
		try {
			const children = await NodeUtil.readDir(absolutePath);
			for (const child of children) {
				try {
					const absoluteChild = NodeUtil.getPath(absolutePath, child);
					const relativeChild = NodeUtil.getPath(relativePath, child);
					const stat = await NodeUtil.fs.promises.stat(absoluteChild);
					if (stat) {
						if (stat.isDirectory()) {
							const childSettings = NodeUtil.getPath(absoluteChild, "settings.json");
							if (await FileUtil.exists(childSettings)) {
								output.push(relativeChild);
							} else {
								await scanFolders(absoluteChild, relativeChild, output);
							}
						}
					}
				} catch {
					// child may have disappeared
				}
			}
		} catch {
			// root may be missing
		}
	}
}