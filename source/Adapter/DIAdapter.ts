/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="./ChatAdapter.ts" />
/// <reference path="./TTSAdapter.ts" />
/// <reference path="./ImageGenAdapter.ts" />

interface DIImageGenParams {
	APIHost?: string;
	APIKey?: string;
	prompt?: string;
	model?: string;
	size?: string;
	n?: number;
	response_format?: string;
}

namespace DIAdapter {
	const defaultAPIHost = "https://api.deepinfra.com/v1/openai";
	const generationEndpoint = "/images/generations";

	const thinkModeMap = {
		"false": "none",
		"true": "high",
		"low": "low",
		"medium": "medium",
		"high": "high",
		"max": "max"
	};

	export function createChatRequestBody(params: ChatParams, context: ChatMessage[]): any {
		return {
			messages: context.map(convertMessage),
			model: params.model,
			temperature: params.temp,
			top_p: params.topP,
			max_tokens: params.numPredict,
			reasoning_effort: thinkModeMap[String(params.think)],
			stream: true
		};
	}

	export function processChatResponseLine(params: ChatParams, line: string): { thinking: string, content: string } {
		if (line.startsWith("data:")) {
			line = line.slice(5).trim();
			if (line == "[DONE]") {
				return { thinking: "", content: "" };
			}
			const data = JSON.parse(line);
			if (data.error) {
				throw new Error(`DeepInfra API error: ${data.error.message}`);
			}
			if (data.choices == null || data.choices.length == 0) {
				return { thinking: "", content: "" };
			}
			const selection = data.choices[0];
			const payload = selection.message ?? selection.delta;
			if (payload) {
				const extracted = extractContent(payload.content);
				return {
					thinking: payload.reasoning_content ?? payload.reasoning ?? extracted.thinking,
					content: extracted.content
				};
			}
		}
		return { thinking: "", content: "" };
	}

	export function createSpeechRequestBody(params: TTSParams, input: string, format: string): any {
		return {
			model: params.model,
			input,
			voice: params.voice,
			response_format: format
		};
	}

	export const processSpeechResponse = TTSUtil.processSpeechResponse;

	export function synthesize(params: TTSParams, input: string, format: string, sink: ByteCallback, signal?: AbortSignal): Promise<void> {
		return TTSUtil.synthesize(DIAdapter, params, input, format, sink, signal);
	}

	export function convertTo(params: ImageGenParams): DIImageGenParams {
		return {
			APIHost: params.APIHost,
			APIKey: params.APIKey,
			prompt: params.positivePrompt,
			model: params.model,
			size: `${params.width ?? 1024}x${params.height ?? 1024}`,
			n: 1,
			response_format: "b64_json"
		};
	}

	export function convertFrom(data: DIImageGenParams): ImageGenParams {
		const result: ImageGenParams = {
			APIType: "",
			APIHost: data.APIHost ?? "",
			APIKey: data.APIKey ?? "",
			positivePrompt: data.prompt ?? "",
			model: data.model
		};
		if (data.size) {
			const parts = data.size.split("x");
			const width = parseInt(parts[0]);
			const height = parseInt(parts[1]);
			if (width > 0 && height > 0) {
				result.width = width;
				result.height = height;
			}
		}
		return result;
	}

	export function parse(data: string): DIImageGenParams {
		try {
			return JSON.parse(data);
		} catch {
			return null;
		}
	}

	export async function generate(data: DIImageGenParams, outputPath: string, onProgress?: StringCallback, signal?: AbortSignal): Promise<string> {
		if (!data.APIKey) {
			throw new Error("DeepInfra API key is missing");
		}
		const body: any = {
			prompt: data.prompt ?? "",
			size: data.size ?? "1024x1024",
			n: data.n ?? 1,
			response_format: data.response_format ?? "b64_json"
		};
		if (data.model) {
			body.model = data.model;
		}
		const host = data.APIHost || defaultAPIHost;
		const response = await fetch(`${host}${generationEndpoint}`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${data.APIKey}`,
				"Content-Type": "application/json"
			},
			body: JSON.stringify(body),
			signal
		});
		if (response.ok == false) {
			const errorText = await response.text();
			console.error(`DeepInfra API error ${response.status}:`, errorText);
			throw new Error(`DeepInfra API returned ${response.status}: ${errorText.substring(0, 500)}`);
		}
		const result = await response.json();
		const images: string[] = [];
		for (const item of result.data ?? []) {
			if (item.b64_json) {
				images.push(item.b64_json);
			}
		}
		if (images.length == 0) {
			throw new Error("DeepInfra returned no images");
		}
		await NodeUtil.writeFile(outputPath, Buffer.from(images[0], "base64"));
		return images[0];
	}

	function extractContent(value: any): { thinking: string, content: string } {
		let thinking = "";
		let content = "";
		if (typeof value == "string") {
			content = value;
		} else if (Array.isArray(value)) {
			for (const part of value) {
				if (part.type == "text") {
					content += part.text ?? "";
				} else if (part.type == "thinking") {
					for (const chunk of part.thinking ?? []) {
						if (chunk.text) {
							thinking += chunk.text;
						}
					}
				}
			}
		}
		return { thinking, content };
	}

	function convertMessage(message: ChatMessage): any {
		if (message.images == null || message.images.length == 0) {
			return { role: message.role, content: message.content };
		}
		const parts = [];
		if (message.content) {
			parts.push({ type: "text", text: message.content });
		}
		for (const image of message.images) {
			parts.push({ type: "image_url", image_url: { url: `data:${getMime(image)};base64,${image}` }});
		}
		return { role: message.role, content: parts };
	}

	function getMime(data: string): string {
		if (data.startsWith("iVBORw0KGgo")) {
			return "image/png";
		}
		if (data.startsWith("/9j/")) {
			return "image/jpeg";
		}
		if (data.startsWith("R0lGOD")) {
			return "image/gif";
		}
		if (data.startsWith("UklGR")) {
			return "image/webp";
		}
		return "image/png";
	}
}
