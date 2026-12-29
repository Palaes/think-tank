/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="ChatAdapter.ts" />
/// <reference path="TTSAdapter.ts" />

namespace MistralAdapter {
	const defaultExpressiveness = 1.0;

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
				throw new Error(`Mistral API error: ${data.error.message}`);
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
			input: "[pause][pace=steady][emotion=calm]" + input,
			voice_id: params.voice,
			response_format: format,
			expressiveness: defaultExpressiveness
		};
	}

	export async function processSpeechResponse(params: TTSParams, format: string, response: any, sink: ByteCallback): Promise<void> {
		const data = await response.json();
		if (data.audio_data == null) {
			throw new Error("Mistral speech response has no audio_data");
		}
		const audio = Buffer.from(data.audio_data, "base64");
		if (format == "pcm") {
			sink(float32ToInt16(audio));
		} else {
			sink(audio);
		}
	}

	export function synthesize(params: TTSParams, input: string, format: string, sink: ByteCallback, signal?: AbortSignal): Promise<void> {
		return TTSUtil.synthesize(MistralAdapter, params, input, format, sink, signal);
	}

	function float32ToInt16(buffer: any): Uint8Array {
		const count = Math.floor(buffer.length / 4);
		const result = Buffer.alloc(count * 2);
		for (let index = 0; index < count; ++index) {
			const value = Math.max(-1, Math.min(1, buffer.readFloatLE(index * 4)));
			result.writeInt16LE(Math.round(value < 0 ? value * 32768 : value * 32767), index * 2);
		}
		return result;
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
