/// <reference path="../../Common/NodeUtil.ts" />
/// <reference path="../../Common/FileUtil.ts" />
/// <reference path="../../Common/SettingsUtil.ts" />
/// <reference path="../../Common/ServerUtil.ts" />

/// <reference path="../../Adapter/TTSService.ts" />

/// <reference path="AgoraUtil.ts" />
/// <reference path="ContextUtil.ts" />
/// <reference path="SpeechUtil.ts" />
/// <reference path="ParamsUtil.ts" />

/// <reference path="../Content/EditArks.ts" />
/// <reference path="../Content/EditChats.ts" />
/// <reference path="../Content/EditContext.ts" />
/// <reference path="../Content/EditDocuments.ts" />
/// <reference path="../Content/EditIdeas.ts" />
/// <reference path="../Content/EditImages.ts" />
/// <reference path="../Content/EditMemory.ts" />
/// <reference path="../Content/EditModels.ts" />
/// <reference path="../Content/EditTodos.ts" />

namespace AgoraServer {
	export async function handleModels(requestData: any, response: any): Promise<ModelMeta[]> {
		return AgoraUtil.loadModels();
	}

	export async function handleArks(requestData: any, response: any): Promise<string[]> {
		return AgoraUtil.loadArks();
	}

	export async function handleChats(requestData: any, response: any): Promise<ChatMeta[]> {
		return AgoraUtil.loadChats();
	}

	export async function handleCreate(requestData: any, response: any): Promise<ChatMeta> {
		return AgoraUtil.createChat();
	}

	export async function handleCopy(requestData: any, response: any): Promise<ChatMeta> {
		if (requestData.chatID) {
			return AgoraUtil.copyChat(requestData.chatID, requestData.title);
		}
		return null;
	}

	export async function handleClear(requestData: any, response: any): Promise<void> {
		if (requestData.chatID) {
			response.writeHead(200, CTTEXT);
			await AgoraUtil.clearChat(requestData.chatID, requestData.remember, response);
			response.end();
		}
	}

	export async function handleDelete(requestData: any, response: any): Promise<void> {
		if (requestData.chatID) {
			response.writeHead(200, CTTEXT);
			await AgoraUtil.deleteChat(requestData.chatID, requestData.remember, response);
			response.end();
		}
	}

	export async function handleArchive(requestData: any, response: any): Promise<void> {
		if (requestData.chatID) {
			response.writeHead(200, CTTEXT);
			await AgoraUtil.archiveChat(requestData.chatID, requestData.remember, response);
			response.end();
		}
	}

	export async function handleSettings(requestData: any, response: any): Promise<any> {
		if (requestData.chatID) {
			if (requestData.setting) {
				const edited = await AgoraUtil.editChatSettings(requestData.chatID, requestData.setting);
				if (requestData.combine) {
					return AgoraUtil.getCombinedSettings(requestData.chatID);
				}
				return edited;
			}
			if (requestData.combine) {
				return AgoraUtil.getCombinedSettings(requestData.chatID);
			}
			return AgoraUtil.readChatSettings(requestData.chatID);
		}
		if (requestData.arkName) {
			if (requestData.setting) {
				return AgoraUtil.editArkSettings(requestData.arkName, requestData.setting);
			}
			return AgoraUtil.readArkSettings(requestData.arkName);
		}
		if (requestData.setting) {
			return AgoraUtil.editGlobalSettings(requestData.setting);
		}
		return AgoraUtil.readGlobalSettings();
	}

	export async function handleTranscript(requestData: any, response: any): Promise<string> {
		if (requestData.chatID) {
			return AgoraUtil.getTranscript(requestData.chatID);
		}
		return null;
	}

	export async function handleContext(requestData: any, response: any): Promise<ContextEntry[]> {
		if (requestData.chatID) {
			if (requestData.messages == null) {
				if (requestData.index == null) {
					return AgoraUtil.readContext(requestData.chatID);
				}
			}
			return AgoraUtil.editContext(requestData.chatID, requestData.index ?? Infinity, requestData.messages || []);
		}
		return null;
	}

	export async function handlePop(requestData: any, response: any): Promise<any> {
		if (requestData.chatID) {
			return AgoraUtil.popMessage(requestData.chatID, requestData.role, requestData.shallow);
		}
		return null;
	}

	export async function handleSend(requestData: any, response: any): Promise<void> {
		if (requestData.chatID) {
			response.writeHead(200, CTTEXT);
			await AgoraUtil.sendMessage(requestData.chatID, requestData.content, requestData.images ?? [], requestData.documents ?? [], response);
			response.end();
		}
	}

	export async function handleHand(requestData: any, response: any): Promise<any> {
		if (requestData.chatID) {
			AgoraUtil.raiseHand(requestData.chatID);
			return { success: true };
		}
		return null;
	}

	export async function handleAbort(requestData: any, response: any): Promise<any> {
		if (requestData.chatID) {
			AgoraUtil.abortChat(requestData.chatID);
			return { success: true };
		}
		return null;
	}

	export async function handleSpeech(requestData: any, response: any): Promise<void> {
		if (requestData.text) {
			await TTSService.synthesize(SpeechUtil.defaultSettings, requestData.text, response);
		} else {
			response.writeHead(400, CTTEXT);
			response.end("text missing");
		}
	}

	// The audio element keeps this response open and speech is written into it.
	export async function handleListen(requestData: any, response: any, request: any): Promise<void> {
		const url = new URL("http://" + request.headers.host + request.url);
		const chatID = url.searchParams.get("chatID");
		if (chatID) {
			SpeechUtil.open(chatID, SpeechUtil.defaultSettings, response);
			const settings = await ParamsUtil.getCombinedSettings(chatID);
			SpeechUtil.configure(chatID, settings.tts);
			if (url.searchParams.get("again")) {
				await replayLastArk(chatID, settings.tts);
			}
			return;
		}
		response.writeHead(400, CTTEXT);
		response.end("chatID missing");
	}

	// Read again speaks the last answer of the chat, which is its last ark message.
	async function replayLastArk(chatID: string, settings: TTSSettings): Promise<void> {
		const context = await ContextUtil.loadActive(chatID) ?? [];
		let message: ContextEntry = null;
		let index = context.length;
		while (index--) {
			const entry = context[index];
			if (entry.role == "ark" && entry.content) {
				message = entry;
				break;
			}
		}
		if (message) {
			SpeechUtil.feed(chatID, message.content, settings);
		}
		SpeechUtil.finish(chatID);
	}

	export async function handleSilence(requestData: any, response: any): Promise<any> {
		if (requestData.chatID) {
			SpeechUtil.abort(requestData.chatID);
			return { success: true };
		}
		return null;
	}

	// support codes for settings UI

	export async function handleDocument(requestData: any, response: any): Promise<any> {
		if (requestData.summarize) {
			response.writeHead(200, CTTEXT);
			return EditDocuments.summarizeDocument(requestData.name, response);
			response.end();
			return;
		}
		if (requestData.create) {
			return AgoraUtil.createDocument();
		}
		if (requestData.upload) {
			return EditDocuments.uploadDocument(requestData.ext, requestData.data);
		}
		if (requestData.rename) {
			return EditDocuments.renameDocument(requestData.oldName, requestData.newName);
		}
		if (requestData.remove) {
			return EditDocuments.removeDocument(requestData.name);
		}
		if (requestData.kind == "entry") {
			if (requestData.entry == null) {
				return EditDocuments.readDocumentEntry(requestData.name);
			}
			return EditDocuments.writeDocumentEntry(requestData.name, requestData.entry);
		}
		if (requestData.content == null) {
			return EditDocuments.readDocumentFile(requestData.name, requestData.ext);
		}
		return AgoraUtil.writeDocumentFile(requestData.name, requestData.ext, requestData.content);
	}

	export async function handleModelList(requestData: any, response: any): Promise<string[]> {
		return AgoraUtil.listModels();
	}
}

let agoraPort = 8091;
for (let i = 0; i < process.argv.length; ++i) {
	if (process.argv[i] == "--port" && i + 1 < process.argv.length) {
		agoraPort = parseInt(process.argv[i + 1]) || agoraPort;
	}
}

AgoraUtil.initialize();
ServerUtil.startServer(
	agoraPort,
	{ route: "/api/arks", handler: AgoraServer.handleArks },
	{ route: "/api/models", handler: AgoraServer.handleModels },
	{ route: "/api/chats", handler: AgoraServer.handleChats },
	{ route: "/api/create", handler: AgoraServer.handleCreate },
	{ route: "/api/copy", handler: AgoraServer.handleCopy },
	{ route: "/api/clear", handler: AgoraServer.handleClear },
	{ route: "/api/delete", handler: AgoraServer.handleDelete },
	{ route: "/api/archive", handler: AgoraServer.handleArchive },

	// support codes for settings UI

	{ route: "/api/content/raw", handler: EditChats.handleRawSettings },
	{ route: "/api/content/context", handler: EditContext.handleContextEntry },
	{ route: "/api/content/prompts", handler: EditArks.handlePrompts },
	{ route: "/api/content/prompt", handler: EditArks.handlePrompt },
	{ route: "/api/content/ark", handler: EditArks.handleArk },
	{ route: "/api/content/documents", handler: EditDocuments.handleDocuments },
	{ route: "/api/content/document", handler: AgoraServer.handleDocument },
	{ route: "/api/content/memories", handler: EditMemory.handleMemories },
	{ route: "/api/content/memory", handler: EditMemory.handleMemory },
	{ route: "/api/content/models", handler: AgoraServer.handleModelList },
	{ route: "/api/content/model", handler: EditModels.handleModel },
	{ route: "/api/content/images", handler: EditImages.handleImages },
	{ route: "/api/content/image", handler: EditImages.handleImage },
	{ route: "/api/content/todos", handler: EditTodos.handleTodos },
	{ route: "/api/content/todo", handler: EditTodos.handleTodo },
	{ route: "/api/content/ideas", handler: EditIdeas.handleIdeas },
	{ route: "/api/content/idea", handler: EditIdeas.handleIdea },
	{ route: "/api/settings", handler: AgoraServer.handleSettings },
	{ route: "/api/context", handler: AgoraServer.handleContext },
	{ route: "/api/transcript", handler: AgoraServer.handleTranscript },
	{ route: "/api/pop", handler: AgoraServer.handlePop },
	{ route: "/api/send", handler: AgoraServer.handleSend },
	{ route: "/api/speech", handler: AgoraServer.handleSpeech },
	{ route: "/api/listen", handler: AgoraServer.handleListen },
	{ route: "/api/silence", handler: AgoraServer.handleSilence },
	{ route: "/api/hand", handler: AgoraServer.handleHand },
	{ route: "/api/abort", handler: AgoraServer.handleAbort },

	{ route: "/ui/images/", dir: SettingsUtil.getLocation("/ThinkTank/Agora/Images/Images/") },

	{ route: "/ui/content/", dir: "./web/content/" },
	{ route: "/ui/", dir: "./web/agora-ui/" }
);