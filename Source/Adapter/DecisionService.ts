/// <reference path="../Common/FetchUtil.ts" />
/// <reference path="./DecisionAdapter.ts" />
/// <reference path="./OllamaAdapter.ts" />
/// <reference path="./ChatDecisionAdapter.ts" />

namespace DecisionService {
	const adapters: Dict<DecisionAdapter> = {
		"ollama": OllamaAdapter
	};

	const fallback: DecisionAdapter = ChatDecisionAdapter;

	export async function decide(params: DecisionParams, request: DecisionRequest): Promise<Dict<string>> {
		if (params.decision) {
			const adapter = adapters[params.APIType];
			if (adapter) {
				return adapter.decide(params, request);
			}
		}
		return fallback.decide(params, request);
	}
}
