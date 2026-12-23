/// <reference path="../Server/MemoryUtil.ts" />

namespace EditMemory {
	export async function handleMemories(requestData: any, response: any): Promise<string[]> {
		return listMemories(requestData.arkName);
	}

	export async function handleMemory(requestData: any, response: any): Promise<any> {
		if (requestData.create) {
			return createMemory(requestData.arkName);
		}
		if (requestData.remove) {
			return removeMemory(requestData.arkName, requestData.name);
		}
		if (requestData.kind == "entry") {
			if (requestData.entry == null) {
				return readMemoryEntry(requestData.arkName, requestData.name);
			}
			return writeMemoryEntry(requestData.arkName, requestData.name, requestData.entry);
		}
		if (requestData.content == null) {
			return readMemoryFile(requestData.arkName, requestData.name);
		}
		return writeMemoryFile(requestData.arkName, requestData.name, requestData.content);
	}

	export async function listMemories(arkName: string): Promise<string[]> {
		return MemoryUtil.listMemories(arkName);
	}

	export async function readMemoryEntry(arkName: string, name: string): Promise<MemoryEntry> {
		return MemoryUtil.readCatalogueEntry(arkName, name);
	}

	export async function writeMemoryEntry(arkName: string, name: string, entry: MemoryEntry): Promise<MemoryEntry> {
		return MemoryUtil.writeCatalogueEntry(arkName, name, entry);
	}

	export async function readMemoryFile(arkName: string, name: string): Promise<string> {
		return MemoryUtil.readMemoryFile(arkName, name);
	}

	export async function writeMemoryFile(arkName: string, name: string, content: string): Promise<string> {
		return MemoryUtil.writeMemoryFile(arkName, name, content);
	}

	export async function createMemory(arkName: string): Promise<string> {
		return MemoryUtil.createMemory(arkName);
	}

	export async function removeMemory(arkName: string, name: string): Promise<string> {
		return MemoryUtil.removeMemory(arkName, name);
	}
}
