/// <reference path="../Common/FileUtil.ts" />
/// <reference path="../Common/DateUtil.ts" />

namespace LibraryUtil {
	const titleLimit = 80;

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

	export async function nextID(path: string): Promise<string> {
		const date = DateUtil.toLocalDate(Date.now());
		const index = await nextIndex(path);
		const padded = index.toString().padStart(5, "0");
		return `${date}-${padded}`;
	}

	// TODO: Perhaps move to TextUtil and rethink text operations.
	export function cleanName(name: string): string {
		return name
			.normalize("NFD")
			.replace(/[\u0300-\u036F]/g, "")
			.replace(/[^a-zA-Z0-9/]+/g, " ");
	}

	// TODO: Perhaps move to TextUtil and rethink text operations.
	export function limitTitle(title: string): string {
		if (title.length > titleLimit) {
			return title
				.substring(0, titleLimit)
				.split(" ")
				.slice(0, -1)
				.join(" ");
		}
		return title;
	}

	// TODO: Maybe limit title here instead.
	export function buildPath(id: string, dir?: string, title?: string, ext?: string): string {
		let result = id;
		if (dir) {
			result = `${dir}/${result}`;
		}
		if (title) {
			result = `${result} ${title}`;
		}
		if (ext) {
			result = `${result}.${ext}`;
		}
		return NodeUtil.getPath(result);
	}

	export function parsePath(path: string): { id: string, dir?: string, title?: string, ext?: string } {
		let id = path;
		let dir: string;
		let title: string;
		let ext: string;
		let parts = id.split("/");
		if (parts.length > 1) {
			id = parts.pop();
			dir = parts.join("/");
		}
		parts = id.split(".");
		if (parts.length > 1) {
			id = parts.shift();
			ext = parts.join(".");
		}
		parts = id.split(" ");
		if (parts.length > 1) {
			id = parts.shift();
			title = parts.join(" ");
		}
		return { id, dir, title, ext };
	}

	export function buildName(title: string, dir?: string): string {
		let result = title;
		if (dir) {
			result = `${dir}/${result}`;
		}
		return NodeUtil.getPath(result);
	}

	// TODO: Maybe do not limit title here.
	export function parseName(name: string): { title: string, dir?: string } {
		let title = cleanName(name);
		let dir: string;
		let parts = title.split("/");
		if (parts.length > 1) {
			title = parts.pop();
			dir = parts.join("/");
		}
		title = limitTitle(title);
		return { title, dir };
	}
}