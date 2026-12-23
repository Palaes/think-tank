/// <reference path="../../Common/Globals.ts" />
/// <reference path="../Server/ChatUtil.ts" />
/// <reference path="EditArks.ts" />

namespace EditChats {
	export async function handleRawSettings(requestData: any, response: any): Promise<any> {
		if (requestData.chatID) {
			return readRawChatSettings(requestData.chatID);
		}
		if (requestData.arkName) {
			return EditArks.readRawArkSettings(requestData.arkName);
		}
		return readRawGlobalSettings();
	}

	export async function readRawGlobalSettings(): Promise<GlobalSettings> {
		return ChatUtil.readRawGlobalSettings();
	}

	export async function readRawChatSettings(chatID: string): Promise<ChatSettings> {
		return ChatUtil.readRawChatSettings(chatID);
	}
}
