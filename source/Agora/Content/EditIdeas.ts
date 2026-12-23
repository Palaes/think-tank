/// <reference path="../../Common/Globals.ts" />
/// <reference path="../Workshop/IdeaWorkshop.ts" />
/// <reference path="ContentUtil.ts" />

namespace EditIdeas {
	export async function handleIdeas(requestData: any, response: any): Promise<any> {
		return listIdeas();
	}

	export async function handleIdea(requestData: any, response: any): Promise<any> {
		if (requestData.summarize) {
			response.writeHead(200, CTTEXT);
			await summarizeIdea(requestData.name, requestData.key, response);
			response.end();
			return;
		}
		if (requestData.create) {
			return { name: await createIdea(requestData.name, requestData.description) };
		}
		if (requestData.upload) {
			return uploadIdeaInbox(requestData.data, requestData.sort, requestData.ext);
		}
		if (requestData.rename) {
			if (requestData.key) {
				return { name: await renameIdeaEntry(requestData.name, requestData.key, requestData.title) };
			}
			return { name: await renameIdea(requestData.oldName, requestData.newName) };
		}
		if (requestData.remove) {
			if (requestData.inbox) {
				return { name: await removeIdeaInbox(requestData.name) };
			}
			return { name: await removeIdea(requestData.name) };
		}
		if (requestData.kind == "settings") {
			if (requestData.setting == null) {
				return readIdeaSettings();
			}
			return writeIdeaSettings(requestData.setting);
		}
		if (requestData.kind == "summary") {
			if (requestData.content == null) {
				return readIdeaSummary(requestData.name);
			}
			return writeIdeaSummary(requestData.name, requestData.content);
		}
		if (requestData.kind == "description") {
			if (requestData.content == null) {
				return readIdeaDescription(requestData.name);
			}
			return writeIdeaDescription(requestData.name, requestData.content);
		}
		if (requestData.kind == "catalogue") {
			if (requestData.content == null) {
				return readIdeaCatalogue(requestData.name);
			}
			return writeIdeaCatalogue(requestData.name, requestData.content);
		}
		if (requestData.kind == "entry") {
			if (requestData.content == null) {
				return readIdeaEntry(requestData.name, requestData.key);
			}
			return writeIdeaEntry(requestData.name, requestData.key, requestData.content);
		}
		if (requestData.kind == "inbox") {
			if (requestData.content == null) {
				return readIdeaInbox(requestData.name);
			}
			return writeIdeaInbox(requestData.name, requestData.content);
		}
		return null;
	}

	export async function listIdeas(): Promise<{ ideas: IdeaWorkshopInfo[], inbox: string[] }> {
		return { ideas: await IdeaWorkshop.listIdeas(), inbox: await IdeaWorkshop.listInboxNames() };
	}

	export async function createIdea(name: string, description: string): Promise<string> {
		return IdeaWorkshop.createIdea(name, description);
	}

	export async function renameIdea(oldName: string, newName: string): Promise<string> {
		return IdeaWorkshop.renameIdea(oldName, newName);
	}

	export async function renameIdeaEntry(name: string, key: string, title: string): Promise<string> {
		return IdeaWorkshop.renameEntry(name, key, title);
	}

	export async function removeIdea(name: string): Promise<string> {
		return IdeaWorkshop.removeIdea(name);
	}

	export async function readIdeaSettings(): Promise<IdeaSettings> {
		const settings: any = await IdeaWorkshop.readSettings();
		delete settings.lastIndex;
		delete settings.prompt;
		return settings;
	}

	export async function writeIdeaSettings(setting: Partial<IdeaSettings>): Promise<IdeaSettings> {
		const clean: any = { ...setting };
		delete clean.lastIndex;
		delete clean.prompt;
		const result: any = await IdeaWorkshop.editSettings(clean);
		delete result.lastIndex;
		delete result.prompt;
		return result;
	}

	export async function readIdeaSummary(name: string): Promise<string> {
		const summary = await IdeaWorkshop.readSummary(name);
		return summary ?? "";
	}

	export async function writeIdeaSummary(name: string, content: string): Promise<string> {
		return IdeaWorkshop.writeSummary(name, content);
	}

	export async function readIdeaDescription(name: string): Promise<string> {
		return IdeaWorkshop.readDescriptionFile(name);
	}

	export async function writeIdeaDescription(name: string, content: string): Promise<string> {
		return IdeaWorkshop.writeDescription(name, content);
	}

	export async function readIdeaCatalogue(name: string): Promise<IdeaCatalogue> {
		return IdeaWorkshop.readCatalogue(name);
	}

	export async function writeIdeaCatalogue(name: string, catalogue: IdeaCatalogue): Promise<IdeaCatalogue> {
		return IdeaWorkshop.writeCatalogue(name, catalogue);
	}

	export async function readIdeaEntry(name: string, key: string): Promise<string> {
		return IdeaWorkshop.readIdeaEntry(name, key);
	}

	export async function writeIdeaEntry(name: string, key: string, content: string): Promise<string> {
		return IdeaWorkshop.writeIdeaEntry(name, key, content);
	}

	export async function readIdeaInbox(name: string): Promise<string> {
		return IdeaWorkshop.readInbox(name);
	}

	export async function writeIdeaInbox(name: string, content: string): Promise<string> {
		return IdeaWorkshop.writeInbox(name, content);
	}

	export async function uploadIdeaInbox(data: string, sort: boolean, ext: string): Promise<any> {
		const name = ext ? await IdeaWorkshop.uploadInboxImage(ext, data) : await IdeaWorkshop.uploadInbox(data);
		if (name == null) {
			return null;
		}
		if (sort) {
			return { name, report: await IdeaWorkshop.sortInboxItem(name) };
		}
		return { name, report: null };
	}

	export async function removeIdeaInbox(name: string): Promise<string> {
		return IdeaWorkshop.removeInbox(name);
	}

	export async function summarizeIdea(name: string, key: string, response: any): Promise<any> {
		if (key) {
			return ContentUtil.summarizeWith(response, params => IdeaWorkshop.summarizeEntry(params, name, key));
		}
		return ContentUtil.summarizeWith(response, params => IdeaWorkshop.regenerateSummaries(params, [ name ]));
	}
}
