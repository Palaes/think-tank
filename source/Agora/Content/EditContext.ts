/// <reference path="../../Common/FileUtil.ts" />
/// <reference path="../Server/ContextUtil.ts" />
/// <reference path="../Server/ChatUtil.ts" />
/// <reference path="../Server/ParamsUtil.ts" />
/// <reference path="../Server/ProcessUtil.ts" />
/// <reference path="../Server/AgoraStreamer.ts" />

namespace EditContext {
	export async function handleContextEntry(requestData: any, response: any): Promise<ContextEntry[]> {
		return setContextEntry(requestData.chatID, requestData.index, requestData.entry);
	}

	export async function setContextEntry(chatID: string, index: number, entry: ContextEntry): Promise<ContextEntry[]> {
		AgoraStreamer.abort(chatID);
		const lock = await FileUtil.lock(chatID);
		try {
			const params = entry == null ? null : await ParamsUtil.getCombinedParams(chatID, null);
			const context = await ChatUtil.setContextEntry(chatID, index, entry);
			if (params) {
				await ProcessUtil.update(params);
			}
			return context;
		} finally {
			lock.release();
		}
	}
}
