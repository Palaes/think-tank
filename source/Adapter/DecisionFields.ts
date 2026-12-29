/// <reference path="../Common/ParseUtil.ts" />
/// <reference path="./DecisionAdapter.ts" />

namespace DecisionFields {
	export function createPart(fields: Dict<DecisionField>): string {
		const lines = [];
		for (const key in fields) {
			const field = fields[key];
			if (field.name) {
				lines.push(`${field.name}: [${field.description}]`);
			} else {
				lines.push(`[${field.description}]`);
			}
		}
		if (lines.length) {
			return lines.join("\n");
		}
		return null;
	}

	export function parse(response: string, fields: Dict<DecisionField>): Dict<string> {
		const values = {};
		for (const key in fields) {
			const field = fields[key];
			if (field.name) {
				values[field.name] = field.value;
			}
		}
		const remainder = ParseUtil.parseLineFields(response, values);
		const result = {};
		for (const key in fields) {
			const field = fields[key];
			if (field.name) {
				result[key] = values[field.name];
			} else {
				result[key] = remainder;
			}
		}
		return result;
	}

	export function resolveType(field: DecisionField): DecisionQuestionType {
		if (field.type) {
			return field.type;
		}
		if (Array.isArray(field.criteria)) {
			return "score";
		}
		if (field.criteria) {
			return "choice";
		}
		return "noul";
	}
}
