/// <reference path="../../Common/Globals.ts" />
/// <reference path="../Server/PromptUtil.ts" />
/// <reference path="../Server/ArkUtil.ts" />
/// <reference path="../Server/WorkshopUtil.ts" />
/// <reference path="../Workshop/DreamWorkshop.ts" />

namespace EditArks {
	export async function handlePrompts(requestData: any, response: any): Promise<PromptListing> {
		return listPrompts();
	}

	export async function handlePrompt(requestData: any, response: any): Promise<string> {
		if (requestData.content == null) {
			return readPrompt(requestData.arkName, requestData.name);
		}
		return writePrompt(requestData.arkName, requestData.name, requestData.content);
	}

	export async function handleArk(requestData: any, response: any): Promise<string> {
		if (requestData.create) {
			return createArk(requestData.name);
		}
		if (requestData.remove) {
			return removeArk(requestData.name);
		}
		return null;
	}

	export async function readRawArkSettings(arkName: string): Promise<ArkSettings> {
		return ArkUtil.readRawArkSettings(arkName);
	}

	export async function listPrompts(): Promise<PromptListing> {
		return PromptUtil.listPrompts();
	}

	export async function readPrompt(arkName: string, name: string): Promise<string> {
		return PromptUtil.readPrompt(arkName, name);
	}

	export async function writePrompt(arkName: string, name: string, content: string): Promise<string> {
		return PromptUtil.writePrompt(arkName, name, content);
	}

	export async function createArk(name: string): Promise<string> {
		const result = await ArkUtil.createArk(name);
		await DreamWorkshop.scheduleArk(name);
		return result;
	}

	export async function removeArk(name: string): Promise<string> {
		await WorkshopUtil.removeSchedule(`dream-${name}`);
		return ArkUtil.removeArk(name);
	}
}
