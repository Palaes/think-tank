/// <reference path="../Common/FetchUtil.ts" />
/// <reference path="ChatAdapter.ts" />
/// <reference path="WebAdapter.ts" />
/// <reference path="TTSAdapter.ts" />
/// <reference path="DecisionAdapter.ts" />
/// <reference path="DecisionFields.ts" />

namespace OllamaAdapter {
	export function createChatRequestBody(params: ChatParams, context: ChatMessage[]): any {
		return {
			messages: context,
			model: params.model,
			think: params.think,
			stream: true,
			params: {
				temperature: params.temp,
				top_p: params.topP,
				top_k: params.topK,
				num_keep: params.numKeep,
				num_predict: params.numPredict
			}
		};
	}

	export function processChatResponseLine(params: ChatParams, line: string): { thinking: string, content: string } {
		const data = JSON.parse(line);
		if (data.message) {
			return { thinking: data.message.thinking ?? "", content: data.message.content ?? data.message.response ?? "" };
		}
		return { thinking: "", content: "" };
	}

	export function createSearchRequestBody(params: WebSearchParams, query: string): any {
		return { query, max_results: params.maxCount };
	}

	export function processSearchResponseData(params: WebSearchParams, data: any): { url: string, title: string, content: string }[] {
		return data.results;
	}

	export function createFetchRequestBody(params: WebFetchParams, url: string): any {
		return { url };
	}

	export function processFetchResponseData(params: WebFetchParams, data: any): { title: string, links: string[], content: string } {
		return data;
	}

	export function createSpeechRequestBody(params: TTSParams, input: string, format: string): any {
		return {
			input,
			model: params.model,
			voice: params.voice,
			response_format: format
		};
	}

	export const processSpeechResponse = TTSUtil.processSpeechResponse;

	export function synthesize(params: TTSParams, input: string, format: string, sink: ByteCallback, signal?: AbortSignal): Promise<void> {
		return TTSUtil.synthesize(OllamaAdapter, params, input, format, sink, signal);
	}

	export function createDecisionRequestBody(params: DecisionParams, request: DecisionRequest): any {
		const questions = {};
		for (const key in request.fields) {
			const field = request.fields[key];
			const name = field.name ?? key;
			const question: any = {
				type: DecisionFields.resolveType(field),
				instructions: field.description
			};
			if (field.criteria) {
				question.criteria = field.criteria;
			}
			questions[name] = question;
		}
		const body: any = {
			model: params.model,
			state: request.state,
			questions
		};
		if (request.images && request.images.length) {
			body.images = request.images;
		}
		return body;
	}

	export function processDecisionResponse(params: DecisionParams, data: any, fields: Dict<DecisionField>): Dict<string> {
		const result = {};
		for (const key in fields) {
			const field = fields[key];
			const answer = data.answers?.[field.name ?? key];
			if (answer == null) {
				result[key] = field.value ?? null;
			} else if (answer.choice != null) {
				result[key] = answer.choice;
			} else if (answer.noul != null) {
				result[key] = answer.noul >= 0.5 ? "true" : "false";
			} else if (answer.score != null) {
				result[key] = String(answer.score);
			} else {
				result[key] = field.value ?? null;
			}
		}
		return result;
	}

	export async function decide(params: DecisionParams, request: DecisionRequest): Promise<Dict<string>> {
		const input = createDecisionRequestBody(params, request);
		const headers = { Authorization: `Bearer ${params.APIKey}`, ...CTJSON };
		const init: RequestInit = {
			method: "POST",
			headers,
			body: JSON.stringify(input)
		};
		if (request.handler && request.handler.controller) {
			init.signal = request.handler.controller.signal;
		}
		const response = await fetch(params.APIHost, init);
		if (response.ok == false) {
			const errorText = await response.text();
			throw new Error(`Ollama API returned ${response.status}: ${errorText.substring(0, 500)}`);
		}
		const data = await response.json();
		return processDecisionResponse(params, data, request.fields);
	}
}