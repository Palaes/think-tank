/// <reference path="./Globals.ts" />
/// <reference path="./NodeUtil.ts" />

namespace FileUtil {
	class Lock {
		public release = () => {};

		public promise = new Promise<void>(resolve => this.release = resolve);
	}

	const locks = {};

	export async function lock(key: string): Promise<Lock> {
		const prev = locks[key];
		const lock = new Lock();
		locks[key] = lock;
		if (prev) {
			await prev.promise;
		}
		return lock;
	}

	export async function exists(path: string): Promise<boolean> {
		try {
			await NodeUtil.access(path);
			return true;
		} catch {
			return false;
		}
	}

	export async function readTextRAW(path: string): Promise<string> {
		try {
			return await NodeUtil.readFile(path, ENCODING);
		} catch {
			console.warn(`unable to read ${path}`);
		}
		return null;
	}

	export async function readJSONRAW(path: string): Promise<any> {
		return parseJSON(path, await readTextRAW(path));
	}

	export async function writeTextRAW(path: string, content: string): Promise<void> {
		try {
			return await NodeUtil.writeFile(path, content, ENCODING);
		} catch {
			console.error(`unable to write ${path}`);
		}
	}

	export async function writeJSONRAW(path: string, data: any): Promise<void> {
		return writeTextRAW(path, JSON.stringify(data, null, "\t"));
	}

	export async function readTextLocked(path: string): Promise<string> {
		const lock = await FileUtil.lock(path);
		const result = await readTextRAW(path);
		lock.release();
		return result;
	}

	export async function readJSONLocked(path: string): Promise<any> {
		return parseJSON(path, await readTextLocked(path));
	}

	export async function writeTextLocked(path: string, content: string): Promise<void> {
		const lock = await FileUtil.lock(path);
		await writeTextRAW(path, content);
		lock.release();
	}

	export async function writeJSONLocked(path: string, data: any): Promise<void> {
		await writeTextLocked(path, JSON.stringify(data, null, "\t"));
	}

	function parseJSON(path: string, content: string): any {
		if (content) {
			try {
				return JSON.parse(content);
			} catch {
				console.error(`unable to parse ${path}`);
			}
		}
		return null;
	}
}