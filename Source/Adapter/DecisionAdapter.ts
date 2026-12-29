/// <reference path="../Common/FetchUtil.ts" />
/// <reference path="./ChatAdapter.ts" />

type DecisionQuestionType = "noul" | "choice" | "score";

interface DecisionField {
	name?: string;
	value?: string;
	description: string;
	type?: DecisionQuestionType;
	criteria?: Dict<string> | string[];
}

interface DecisionParams extends ChatParams {
	decision?: boolean;
}

interface DecisionRequest {
	state: string | any;
	images?: string[];
	fields: Dict<DecisionField>;
	prompt?: string;
	context?: ChatMessage[];
	handler?: FetchUtil.Handler;
}

interface DecisionAdapter {
	decide(params: DecisionParams, request: DecisionRequest): Promise<Dict<string>>;
}
