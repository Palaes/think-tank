/// <reference path="../Common/StreamUtil.ts" />

/// <reference path="TTSAdapter.ts" />
/// <reference path="OllamaAdapter.ts" />
/// <reference path="MistralAdapter.ts" />
/// <reference path="DIAdapter.ts" />
/// <reference path="KokoroAdapter.ts" />
/// <reference path="SpeechText.ts" />

namespace TTSService {
	const adapters: Dict<TTSAdapter> = {
		"default": OllamaAdapter,
		"ollama": OllamaAdapter,
		"mistral": MistralAdapter,
		"di": DIAdapter,
		"deepinfra": DIAdapter,
		"kokoro": KokoroAdapter
	};

	export const defaultSettings: TTSSettings = {
		enabled: true,
		APIType: "ollama",
		APIHost: "http://localhost:11434/v1/audio/speech",
		APIKey: "ollama",
		model: "phonon:40m-en",
		voice: "Zoey"
	};

	export async function synthesize(params: TTSSettings, input: string, response: any): Promise<void> {
		input = SpeechText.normalize(input);
		if (input == "") {
			response.writeHead(204, CTTEXT);
			response.end();
			return;
		}
		const adapter = adapters[params.APIType] ?? adapters["default"];
		if (adapter.synthesize) {
			const chunks: Uint8Array[] = [];
			await adapter.synthesize(params, input, "wav", (data: Uint8Array) => {
				chunks.push(data);
			});
			response.writeHead(200, { "Content-Type": "audio/wav" });
			for (const chunk of chunks) {
				response.write(chunk);
			}
			response.end();
			return;
		}
		const result = await requestSpeech(params, input, "wav");
		if (result.ok == false) {
			const message = await result.text();
			response.writeHead(result.status, CTTEXT);
			response.end(message);
			return;
		}
		response.writeHead(200, { "Content-Type": "audio/wav" });
		await streamSpeech(params, "wav", result, (data: Uint8Array) => {
			response.write(data);
		});
		response.end();
	}

	export async function synthesizePCM(params: TTSSettings, input: string, sink: (data: Uint8Array) => void, signal?: AbortSignal): Promise<void> {
		input = SpeechText.normalize(input);
		if (input == "") {
			return;
		}
		const adapter = adapters[params.APIType] ?? adapters["default"];
		if (adapter.synthesize) {
			await adapter.synthesize(params, input, "pcm", sink, signal);
			return;
		}
		const result = await requestSpeech(params, input, "pcm", signal);
		if (result.ok == false) {
			throw new Error(await result.text());
		}
		await streamSpeech(params, "pcm", result, sink);
	}

	async function streamSpeech(params: TTSSettings, format: string, result: any, sink: (data: Uint8Array) => void): Promise<void> {
		const adapter = adapters[params.APIType] ?? adapters["default"];
		if (adapter.processSpeechResponse) {
			await adapter.processSpeechResponse(params, format, result, sink);
			return;
		}
		if (result.body) {
			for await (const chunk of StreamUtil.asIterable<Uint8Array>(result.body)) {
				sink(chunk);
			}
		}
	}

	function requestSpeech(params: TTSSettings, input: string, format: string, signal?: AbortSignal): Promise<any> {
		const adapter = adapters[params.APIType] ?? adapters["default"];
		if (adapter.createSpeechRequestBody == null) {
			throw new Error(`${params.APIType} TTS adapter has no request builder`);
		}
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
