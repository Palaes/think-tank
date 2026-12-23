/// <reference path="../Common/FetchUtil.ts" />
/// <reference path="../Common/TextUtil.ts" />
/// <reference path="./DecisionAdapter.ts" />
/// <reference path="./DecisionFields.ts" />
/// <reference path="./ChatService.ts" />

namespace ChatDecisionAdapter {
	const defaultPrompt = "Answer each field on its own line as name: value.";

	export async function decide(params: DecisionParams, request: DecisionRequest): Promise<Dict<string>> {
		const hasContext = request.context != null && request.context.length > 0;
		const context = hasContext ? [ ...request.context ] : [];
		if (request.prompt) {
			context.unshift({ role: "system", content: request.prompt });
		} else if (hasContext == false) {
			context.unshift({ role: "system", content: createPrompt(request.fields) });
		}
		if (hasContext == false && request.state != null) {
			const content = typeof request.state == "string" ? request.state : JSON.stringify(request.state);
			context.push({ role: "user", content, images: request.images });
		}
		const handler: FetchHandler = {
			...request.handler,
			onChunk: request.handler?.onChunk ?? ((chunk: string) => chunk)
		};
		const response = await ChatService.generate({ ...params, thought: params.thought ?? "hidden" }, context, handler);
		return DecisionFields.parse(TextUtil.normalizeAll(response), request.fields);
	}

	function createPrompt(fields: Dict<DecisionField>): string {
		const part = DecisionFields.createPart(fields);
		if (part == null) {
			return defaultPrompt;
		}
		return `${defaultPrompt}\n\n${part}`;
	}
}
