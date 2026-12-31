/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="../Common/FileUtil.ts" />
/// <reference path="./SettingsUtil.ts" />
/// <reference path="../Common/DateUtil.ts" />
/// <reference path="../Common/TextUtil.ts" />

interface NameParts extends DateUtil.Parts {
	time: number;
	index: number;
	padded: string;
}

namespace LibraryUtil {
	const titleLimit = 80;

	export async function ensure(root: string, defaults: any): Promise<void> {
		await NodeUtil.makeDir(root, { recursive: true });
		const settingsPath = NodeUtil.getPath(root, "settings.json");
		await SettingsUtil.ensure(settingsPath, defaults);
		const cataloguePath = NodeUtil.getPath(root, "catalogue.json");
		await SettingsUtil.ensure(cataloguePath, {});
	}

	export async function nextIndex(path: string): Promise<number> {
		const lock = await FileUtil.lock(path);
		try {
			const settings = await FileUtil.readJSONRAW(path) ?? {};
			settings.lastIndex = (settings.lastIndex ?? 0) + 1;
			await FileUtil.writeJSONRAW(path, settings);
			return settings.lastIndex;
		} finally {
			lock.release();
		}
	}

	export async function nextParts(path: string): Promise<NameParts> {
		const time = Date.now();
		const parts = DateUtil.toLocalParts(time);
		const index = await nextIndex(path);
		const padded = index.toString().padStart(5, "0");
		return { time, ...parts, index, padded };
	}

	// A rename keeps the entry's original date and replaces the rest of the name.
	export function buildDatedName(time: number, name: string): string {
		const date = DateUtil.toLocalDate(time ?? Date.now());
		const clean = LibraryUtil.cleanName(name);
		if (clean) {
			return `${date}-${clean}`;
		}
		return date;
	}

	// Drops a stored date, index and excerpt/note kind from a typed name.
	export function cleanName(value: string): string {
		const trimmed = (value ?? "").trim();
		const match = trimmed.match(/^\d{4}-\d{2}-\d{2}[- ]*(?:(?:excerpt|note)-)?(?:\d+(?=[- ]|$)[- ]*)?(.*)$/);
		if (match) {
			return match[1].trim();
		}
		return trimmed;
	}

	// Cleans a logical title into words and spaces only.
	export function cleanTitle(value: string): string {
		let result = (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
		result = result.replace(/['\u2018\u2019]/g, "");
		result = result.replace(/[^a-zA-Z0-9]+/g, " ");
		result = result.trim();
		result = TextUtil.shortifyLineNicely(result, titleLimit);
		return result.replace(/[^a-zA-Z0-9]+/g, " ").trim();
	}

	// Turns a cleaned title into the dash form used in file and folder names.
	export function titleToDashes(title: string): string {
		return LibraryUtil.cleanTitle(title).replace(/ +/g, "-");
	}

	// Turns a dash form back into a logical title.
	export function dashesToTitle(name: string): string {
		return (name ?? "").replace(/-+/g, " ").trim();
	}

	// Cleans a logical directory path, keeping spaces inside each segment.
	export function cleanDir(dir: string): string {
		return cleanDirSegments(dir).join("/");
	}

	function cleanDirSegments(dir: string): string[] {
		const result = [];
		for (const part of (dir ?? "").split(/[\/\\]+/)) {
			const clean = LibraryUtil.cleanTitle(part);
			if (clean) {
				result.push(clean);
			}
		}
		return result;
	}

	// Builds the relative item name: dir/id-title.
	export function buildName(id: string, dir: string, title: string): string {
		const segments = [];
		for (const segment of cleanDirSegments(dir)) {
			segments.push(segment.replace(/ +/g, "-"));
		}
		const clean = LibraryUtil.cleanTitle(title);
		if (clean) {
			segments.push(`${id}-${clean.replace(/ +/g, "-")}`);
		} else {
			segments.push(id);
		}
		return segments.join("/");
	}

	// Parses a relative item name back into dir, id and title.
	export function parseName(name: string): { id: string, dir: string, title: string } {
		const segments = (name ?? "").split(/[\/\\]+/).filter(Boolean);
		if (segments.length == 0) {
			return null;
		}
		const last = segments.pop();
		const match = last.match(/^(\d{4}-\d{2}-\d{2}-\d{5})(?:-(.*))?$/);
		if (match == null) {
			return null;
		}
		const dirSegments = [];
		for (const segment of segments) {
			dirSegments.push(LibraryUtil.dashesToTitle(segment));
		}
		return {
			id: match[1],
			dir: dirSegments.join("/"),
			title: LibraryUtil.dashesToTitle(match[2] ?? "")
		};
	}

	// Builds the relative attachment path: dir/id-title.key.ext.
	export function buildPath(id: string, dir: string, title: string, key: string, ext: string): string {
		let result = LibraryUtil.buildName(id, dir, title);
		if (key) {
			result += `.${key}`;
		}
		if (ext) {
			result += `.${ext}`;
		}
		return result;
	}

	// Parses a relative attachment path back into dir, id, title, key and ext.
	export function parsePath(path: string): { id: string, dir: string, title: string, key: string, ext: string } {
		const segments = (path ?? "").split(/[\/\\]+/).filter(Boolean);
		if (segments.length == 0) {
			return null;
		}
		const last = segments.pop();
		const parts = last.split(".");
		let base = last;
		let key = "";
		let ext = "";
		if (parts.length >= 3) {
			ext = parts.pop();
			key = parts.pop();
			base = parts.join(".");
		} else if (parts.length == 2) {
			ext = parts.pop();
			base = parts[0];
		}
		segments.push(base);
		const parsed = LibraryUtil.parseName(segments.join("/"));
		if (parsed == null) {
			return null;
		}
		return { ...parsed, key, ext };
	}

	export async function readEntries<EntryType>(path: string): Promise<EntryType> {
		const data = await FileUtil.readJSONLocked(path) ?? {};
		return data.entries ?? {};
	}

	export async function setEntry<EntryType>(path: string, name: string, entry: EntryType): Promise<void> {
		const lock = await FileUtil.lock(path);
		try {
			const data = await FileUtil.readJSONRAW(path) ?? {};
			data.entries = data.entries ?? {};
			data.entries[name] = entry;
			await FileUtil.writeJSONRAW(path, data);
		} finally {
			lock.release();
		}
	}

	export async function getEntry<EntryType>(path: string, name: string): Promise<EntryType> {
		const data = await FileUtil.readJSONLocked(path) ?? {};
		const entries = data.entries ?? {};
		return entries[name];
	}

	export async function removeEntry(path: string, name: string): Promise<void> {
		const lock = await FileUtil.lock(path);
		try {
			const data = await FileUtil.readJSONRAW(path) ?? {};
			data.entries = data.entries ?? {};
			delete data.entries[name];
			await FileUtil.writeJSONRAW(path, data);
		} finally {
			lock.release();
		}
	}

	export async function listDirectoryEntries(root: string): Promise<string[]> {
		try {
			return await NodeUtil.readDir(root);
		} catch {
			console.warn(`unable to list directory of ${root}`);
		}
		return [];
	}

	export async function listFoldersWithSettings(root: string): Promise<string[]> {
		const result = [];
		for (const folder of await listDirectoryEntries(root)) {
			const settingsPath = NodeUtil.getPath(root, folder, "settings.json");
			if (await FileUtil.exists(settingsPath)) {
				result.push(folder);
			}
		}
		result.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true }));
		return result;
	}
}
