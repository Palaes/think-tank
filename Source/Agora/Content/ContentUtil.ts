/// <reference path="../Server/AgoraStreamer.ts" />
/// <reference path="../Server/ParamsUtil.ts" />

namespace ContentUtil {
	export async function summarizeWith<Type>(response: any, task: (params: CombinedParams) => Promise<Type>): Promise<Type> {
		const silentID = `summarize-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
		const streamer = new AgoraStreamer(silentID, response);
		try {
			const params = await ParamsUtil.getGlobalParams(streamer);
			return await task(params);
		} finally {
			AgoraStreamer.end(silentID);
		}
	}
}
