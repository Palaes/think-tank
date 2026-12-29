/// <reference path="../Common/Globals.ts" />

/// <reference path="TTSAdapter.ts" />
/// <reference path="OllamaAdapter.ts" />
/// <reference path="MistralAdapter.ts" />
/// <reference path="DIAdapter.ts" />
/// <reference path="SpeechText.ts" />

namespace TTSService {
	const adapters: Dict<TTSAdapter> = {
		"default": OllamaAdapter,
		"ollama": OllamaAdapter,
		"mistral": MistralAdapter,
		"deepinfra": DIAdapter
	};

	export async function synthesize(params: TTSParams, input: string, response: any): Promise<void> {
		input = SpeechText.normalize(input);
		if (input == "") {
			response.writeHead(204, CTTEXT);
			response.end();
			return;
		}
		const adapter = adapters[params.APIType] ?? adapters["default"];
		let started = false;
		try {
			await adapter.synthesize(params, input, "wav", (data: Uint8Array) => {
				if (started == false) {
					response.writeHead(200, { "Content-Type": "audio/wav" });
					started = true;
				}
				response.write(data);
			});
			if (started == false) {
				response.writeHead(200, { "Content-Type": "audio/wav" });
			}
			response.end();
		} catch (error) {
			if (started) {
				response.end();
				return;
			}
			response.writeHead(error.status ?? 500, CTTEXT);
			response.end(error.message ?? String(error));
		}
	}

	export async function synthesizePCM(params: TTSParams, input: string, sink: ByteCallback, signal?: AbortSignal): Promise<void> {
		input = SpeechText.normalize(input);
		if (input == "") {
			return;
		}
		const adapter = adapters[params.APIType] ?? adapters["default"];
		await adapter.synthesize(params, input, "pcm", sink, signal);
	}
}
