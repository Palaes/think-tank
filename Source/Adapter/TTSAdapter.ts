/// <reference path="../Common/Globals.ts" />
/// <reference path="../Common/StreamUtil.ts" />

interface TTSParams {
	APIType: string;
	APIHost: string;
	APIKey: string;
	model: string;
	voice: string;
}

interface TTSAdapter {
	createSpeechRequestBody(params: TTSParams, input: string, format: string): any;
	processSpeechResponse(params: TTSParams, format: string, response: any, sink: ByteCallback): Promise<void>;
	synthesize(params: TTSParams, input: string, format: string, sink: ByteCallback, signal?: AbortSignal): Promise<void>;
}

namespace TTSUtil {
	export function createSpeechRequestBody(params: TTSParams, input: string, format: string): any {
		throw new Error(`${params.APIType} TTS adapter has no request builder`);
	}

	export async function processSpeechResponse(params: TTSParams, format: string, response: any, sink: ByteCallback): Promise<void> {
		if (response.body) {
			for await (const chunk of StreamUtil.asIterable<Uint8Array>(response.body)) {
				sink(chunk);
			}
		}
	}

	export async function synthesize(adapter: TTSAdapter, params: TTSParams, input: string, format: string, sink: ByteCallback, signal?: AbortSignal): Promise<void> {
		const response = await requestSpeech(adapter, params, input, format, signal);
		if (response.ok == false) {
			const error: any = new Error(await response.text());
			error.status = response.status;
			throw error;
		}
		await adapter.processSpeechResponse(params, format, response, sink);
	}

	function requestSpeech(adapter: TTSAdapter, params: TTSParams, input: string, format: string, signal?: AbortSignal): Promise<any> {
		const headers = { Authorization: `Bearer ${params.APIKey}`, ...CTJSON };
		const request: RequestInit = {
			method: "POST",
			headers,
			body: JSON.stringify(adapter.createSpeechRequestBody(params, input, format))
		};
		if (signal) {
			request.signal = signal;
		}
		return fetch(params.APIHost, request);
	}
}
