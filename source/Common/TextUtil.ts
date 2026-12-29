namespace TextUtil {
	export async function * trimChunks(stream: AsyncIterable<string>): AsyncIterable<string> {
		for await (let chunk of stream) {
			chunk = chunk.trim();
			if (chunk) {
				yield chunk;
			}
		}
	}

	export async function * cleanChunks(stream: AsyncIterable<string>): AsyncIterable<string> {
		for await (let chunk of stream) {
			yield normalizeTypography(chunk);
		}
	};

	export function shortifyLineNicely(value: string, sizeLimit: number): string {
		if (value.length > sizeLimit) {
			return value
				.substring(0, sizeLimit)
				.split(/\s+/)
				.slice(0, -1)
				.join(" ")
				.concat("...");
		}
		return value
			.split(/\s+/)
			.join(" ");
	}

	export function shortifyTextNicely(value: string, countLimit: number, sizeLimit: number): string {
		const lines = value
			.split(/\n/)
			.map(line => line.trim())
			.filter(Boolean);
		if (lines.length > countLimit) {
			lines.splice(countLimit - 1, lines.length - countLimit, "...");
		}
		return lines
			.map(line => shortifyLineNicely(line, sizeLimit))
			.filter(Boolean)
			.join("\n");
	}

	export function normalizeLineEndings(input: string): string {
		return input.replace(/\r\n?/g, "\n");
	}

	export function normalizeBlankLines(input: string): string {
		return input
			.replace(/[ \t]+\n/g, "\n")
			.replace(/\n\n\n+/g, "\n\n")
			.trim();
	}

	export function normalizeTypography(input: string): string {
		return input
			.replace(/[‘’‚‛‹›]/g, "'")
			.replace(/[“”„‟«»]/g, '"')
			.replace(/…/g, "...")
			.replace(/—/g, "–")
			.replace(/‑/g, "-");
	}

	export function normalizeAll(input: string): string {
		return input
			.replace(/\r\n?/g, "\n")
			.replace(/[ \t]+\n/g, "\n")
			.replace(/\n\n\n+/g, "\n\n")
			.replace(/[‘’‚‛‹›]/g, "'")
			.replace(/[“”„‟«»]/g, '"')
			.replace(/…/g, "...")
			.replace(/—/g, "–")
			.replace(/‑/g, "-")
			.trim();
	}
}