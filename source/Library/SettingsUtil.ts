/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="../Common/FileUtil.ts" />

namespace SettingsUtil {
	export const homePath = NodeUtil.os.homedir();

	const configDir = NodeUtil.getPath(homePath, ".config", "think-tank");
	const configPath = NodeUtil.getPath(configDir, "locations.json");

	export function getLocation(local: string): string {
		let locations: any;
		try {
			locations = JSON.parse(NodeUtil.fs.readFileSync(configPath, ENCODING));
		} catch {
			locations = {};
		}
		return resolveLocation(locations, local);
	}

	function resolveLocation(locations: Dict<string>, local: string): string {
		const headParts = local.split(/(\/)/);
		const tailParts = [];
		while (true) {
			const headString = headParts.join("");
			const tailString = tailParts.join("");
			if (headString) {
				if (headString in locations) {
					return NodeUtil.getPath(locations[headString], tailString);
				} else {
					tailParts.unshift(headParts.pop());
				}
			} else {
				return NodeUtil.getPath(homePath, tailString);
			}
		}
	}

	// TODO: Do we still need this?
	export async function ensure<Type>(path: string, defaults: Type): Promise<void> {
		const lock = await FileUtil.lock(path);
		try {
			const settings = await FileUtil.readJSONRAW(path);
			if (settings == null) {
				await FileUtil.writeJSONRAW(path, defaults);
			}
		} finally {
			lock.release();
		}
	}

	export async function read<Type>(path: string, defaults: Type): Promise<Type> {
		const settings = await FileUtil.readJSONRAW(path) ?? {};
		return merge(defaults, settings);
	}

	export async function edit<Type>(path: string, overrides: Partial<Type>, defaults: Type): Promise<Type> {
		const lock = await FileUtil.lock(path);
		try {
			const settings = await FileUtil.readJSONRAW(path) ?? {};
			const merged = merge(settings, overrides);
			await FileUtil.writeJSONRAW(path, merged);
			return merge(defaults, merged);
		} finally {
			lock.release();
		}
	}

	// merges and deep copies and deleted nulls and undefineds
	export function merge(...values: any[]): any {
		let result = {};
		for (const value of values) {
			if (isPOD(value)) {
				if (isPOD(result)) {
					for (const key in value) {
						const merged = merge(result[key], value[key]);
						if (merged == null) {
							delete result[key];
						} else {
							result[key] = merged;
						}
					}
				} else {
					result = merge(value);
				}
			} else {
				result = value;
			}
		}
		return result;
	}

	function isPOD(value: any): boolean {
		if (value == null) {
			return false;
		}
		if (Array.isArray(value)) {
			return false;
		}
		return typeof value == "object";
	}
}