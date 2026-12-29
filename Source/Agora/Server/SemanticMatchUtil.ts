/// <reference path="../../Common/Globals.ts" />
/// <reference path="../../Common/NodeUtil.ts" />
/// <reference path="../../Common/FileUtil.ts" />

namespace SemanticMatchUtil {
	export interface Parameters {
		minWordLength: number;
		maxWordLength: number;
		synonymLimit: number;
		commonPercentile: number;
		occuranceLimit: number;
		associationFrom: number;
		associationTo: number;
		associationEdge: number;
		associationLimit: number;
		associationFloor: number;
		associationSmoothing: number;
		associationWeight: number;
		useAssociations: boolean;
		useSynonyms: boolean;
		sublinear: boolean;
	}

	export interface Data {
		skipWords: Dict<boolean>;
		synonyms: Dict<string>;
		commonWords: Dict<number>;
		associations: Dict<Dict<number>>;
		parameters: Parameters;
	}

	export interface Measurement {
		markerWords: Dict<number>;
	}

	export const defaultParameters: Parameters = {
		minWordLength: 2,
		maxWordLength: 16,
		synonymLimit: 8,
		commonPercentile: 0.2,
		occuranceLimit: 1,
		associationFrom: 2,
		associationTo: 32,
		associationEdge: 0.2,
		associationSmoothing: 16,
		associationFloor: 0.2,
		associationLimit: 8,
		associationWeight: 0.2,
		useAssociations: false,
		useSynonyms: true,
		sublinear: true
	};

	export function loadInitial(skipWordsPath: string, synonymsPath: string, parameters: Parameters): Data {
		const data: Data = {
			skipWords: parseSkipWords(readTextSync(skipWordsPath) ?? ""),
			synonyms: dict(),
			associations: dict(),
			commonWords: dict(),
			parameters
		};
		if (parameters.useSynonyms) {
			data.synonyms = parseSynonyms(readTextSync(synonymsPath) ?? "");
		}
		return data;
	}

	export interface WordStats {
		common: number;
		total: number;
	}

	export function updateCommonWords(data: Data, source: string): WordStats {
		const counts: Dict<number> = dict();
		for (const word of toCanonicals(data, source)) {
			counts[word] = (counts[word] ?? 0) + 1;
		}
		const ranked = [];
		let total = 0;
		for (const word in counts) {
			const count = counts[word];
			if (count < data.parameters.occuranceLimit) {
				continue;
			}
			ranked.push({ word, count });
			total += count;
		}
		ranked.sort((a, b) => (b.count - a.count) || (a.word < b.word ? -1 : 1));
		const commonTarget = total * data.parameters.commonPercentile;
		const common: Dict<number> = dict();
		let covered = 0;
		for (const entry of ranked) {
			if (covered >= commonTarget) {
				break;
			}
			common[entry.word] = entry.count;
			covered += entry.count;
		}
		data.commonWords = common;
		return { total, common: Object.keys(common).length };
	}

	export function saveCommonWords(data: Data, commonWordsPath: string): void {
		writeTextSync(commonWordsPath, formatCommonWords(data.commonWords));
	}

	export function loadCommonWords(data: Data, commonWordsPath: string): void {
		data.commonWords = parseCommonWords(readTextSync(commonWordsPath) ?? "");
	}

	export function updateAssociations(data: Data, source: string): void {
		const options = data.parameters;
		const words = toCanonicals(data, source);
		const counts: Dict<number> = dict();
		for (const word of words) {
			counts[word] = (counts[word] ?? 0) + 1;
		}
		const rareWords: Dict<boolean> = dict();
		for (const word in counts) {
			if (counts[word] >= options.occuranceLimit && has(data.commonWords, word) == false) {
				rareWords[word] = true;
			}
		}

		const sums: Dict<Dict<number>> = dict();
		for (let p = 0; p < words.length; ++p) {
			const word = words[p];
			if (has(rareWords, word) == false) {
				continue;
			}
			const best: Dict<number> = dict();
			const first = Math.max(0, p - options.associationTo);
			const last = Math.min(p + options.associationTo, words.length - 1);
			for (let q = first; q <= last; ++q) {
				const distance = Math.abs(q - p);
				if (distance < options.associationFrom || distance > options.associationTo) {
					continue;
				}
				const other = words[q];
				if (other == word) {
					continue;
				}
				if (has(rareWords, other) == false) {
					continue;
				}
				const weight = proximity(distance, options);
				if (weight <= 0) {
					continue;
				}
				if (best[other] == null || weight > best[other]) {
					best[other] = weight;
				}
			}
			if (sums[word] == null) {
				sums[word] = dict();
			}
			for (const other in best) {
				sums[word][other] = (sums[word][other] ?? 0) + best[other];
			}
		}

		const edges: Dict<Dict<number>> = dict();
		const seen: Dict<boolean> = dict();
		for (const a in sums) {
			for (const b in sums[a]) {
				const key = a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`;
				if (has(seen, key)) {
					continue;
				}
				seen[key] = true;
				const sa = sums[a][b] ?? 0;
				const sb = sums[b] == null ? 0 : (sums[b][a] ?? 0);
				const weight = (sa + sb) / (counts[a] + counts[b] + options.associationSmoothing);
				if (weight <= 0) {
					continue;
				}
				if (edges[a] == null) {
					edges[a] = dict();
				}
				if (edges[b] == null) {
					edges[b] = dict();
				}
				edges[a][b] = weight;
				edges[b][a] = weight;
			}
		}

		data.associations = pruneAssociations(edges, options);
	}

	export function saveAssociations(data: Data, associationsPath: string): void {
		writeTextSync(associationsPath, formatAssociations(data.associations));
	}

	export function loadAssociations(data: Data, associationsPath: string): void {
		data.associations = parseAssociations(readTextSync(associationsPath) ?? "");
	}

	export function measure(data: Data, source: string): Measurement {
		const markerWords = dict<number>();
		for (const word of toCanonicals(data, source)) {
			if (has(data.commonWords, word)) {
				continue;
			}
			markerWords[word] = (markerWords[word] ?? 0) + 1;
		}
		for (const word in markerWords) {
			if (markerWords[word] < data.parameters.occuranceLimit) {
				delete markerWords[word];
			}
		}
		if (data.parameters.useAssociations) {
			expandAssociations(markerWords, data.associations, data.commonWords, data.parameters.associationWeight);
		}
		return { markerWords };
	}

	export function similarity(data: Data, one: Measurement, two: Measurement): number {
		const options = data.parameters;
		return cosine(vector(one, options), vector(two, options));
	}

	function dict<Type>(): Dict<Type> {
		return Object.create(null);
	}

	function has(dict: Dict<any>, key: string): boolean {
		return Object.prototype.hasOwnProperty.call(dict, key);
	}

	function normalize(value: string): string {
		return (value ?? "").toLowerCase().normalize("NFD").replace(/\p{M}+/gu, "").replace(/'/g, "");
	}

	function toWords(text: string): string[] {
		return normalize(stripBase64(text)).match(/[\p{L}\p{N}]+/gu) ?? [];
	}

	function stripBase64(text: string): string {
		const value = (text ?? "").replace(/[A-Za-z0-9+/]{60,}={0,2}/g, " ");
		const lines = value.split("\n");
		const kept = [];
		for (const line of lines) {
			const trimmed = line.trim();
			if (trimmed.length >= 60 && /\s/.test(trimmed) == false && /^[A-Za-z0-9+/=]+$/.test(trimmed)) {
				continue;
			}
			kept.push(line);
		}
		return kept.join("\n");
	}

	export function observedCounts(skipWords: Dict<boolean>, text: string, minLength: number, maxLength: number): Dict<number> {
		const result: Dict<number> = dict();
		for (const word of toWords(text)) {
			if (usableWord(word, minLength, maxLength) == false) {
				continue;
			}
			if (has(skipWords, word)) {
				continue;
			}
			result[word] = (result[word] ?? 0) + 1;
		}
		return result;
	}

	export function buildSynonymContent(skipText: string, enText: string, huText: string, source: string, parameters: Parameters): string {
		const skipWords = parseSkipWords(skipText);
		const observed = observedCounts(skipWords, source, parameters.minWordLength, parameters.maxWordLength);
		const groups = [
			...parseSynonymGroups(enText),
			...parseSynonymGroups(huText)
		];
		const lines = filterSynonymGroups(groups, observed, parameters.synonymLimit);
		return `${lines.join("\n")}\n`;
	}

	function parseSynonymGroups(text: string): string[][] {
		const result = [];
		for (const raw of (text ?? "").split("\n")) {
			const line = raw.trim();
			if (line == "") {
				continue;
			}
			const index = line.indexOf(":");
			if (index < 0) {
				continue;
			}
			const main = line.slice(0, index).trim();
			const members = line.slice(index + 1).trim().split(/\s+/).filter((item) => item != "");
			result.push([ main, ...members ]);
		}
		return result;
	}

	function filterSynonymGroups(groups: string[][], observed: Dict<number>, keepCount: number): string[] {
		const relevant = [];
		for (const lemmas of groups) {
			let count = 0;
			for (const lemma of lemmas) {
				count += observed[lemma] ?? 0;
			}
			if (count >= keepCount) {
				relevant.push(lemmas);
			}
		}
		relevant.sort(compareSynonymGroups);

		const claimed: Dict<boolean> = Object.create(null);
		const usedCanonicals: Dict<boolean> = Object.create(null);
		const lines = [];
		for (const group of relevant) {
			const canonical = group[0];
			if (has(usedCanonicals, canonical) || has(claimed, canonical)) {
				continue;
			}
			const members = [];
			for (let i = 1; i < group.length; ++i) {
				const lemma = group[i];
				if (lemma == canonical || has(claimed, lemma)) {
					continue;
				}
				members.push(lemma);
			}
			usedCanonicals[canonical] = true;
			claimed[canonical] = true;
			for (const member of members) {
				claimed[member] = true;
			}
			if (members.length == 0) {
				continue;
			}
			members.sort();
			lines.push(`${canonical}: ${members.join(" ")}`);
		}
		return lines.sort();
	}

	function compareSynonymGroups(a: string[], b: string[]): number {
		return (a[0].length - b[0].length) || (a[0] < b[0] ? -1 : 1) || (a.join(" ") < b.join(" ") ? -1 : 1);
	}

	function usableWord(word: string, minLength: number, maxLength: number): boolean {
		if (word.length < minLength) {
			return false;
		}
		if (word.length > maxLength) {
			return false;
		}
		return /\p{L}/u.test(word);
	}

	function toCanonicals(data: Data, text: string): string[] {
		const result = [];
		for (const word of toWords(text)) {
			if (usableWord(word, data.parameters.minWordLength, data.parameters.maxWordLength) == false) {
				continue;
			}
			if (has(data.skipWords, word)) {
				continue;
			}
			result.push(data.synonyms[word] ?? word);
		}
		return result;
	}

	// bell centered at the geometric middle, level at both ends, rescaled so the ends reach 0
	function proximity(distance: number, options: Parameters): number {
		if (distance < options.associationFrom || distance > options.associationTo) {
			return 0;
		}
		const mid = Math.sqrt(options.associationFrom * options.associationTo);
		const z = Math.log(distance / mid) / endpointSigma(options);
		const bell = Math.exp(-0.5 * z * z);
		const level = options.associationEdge;
		return (bell - level) / (1 - level);
	}

	// solved so the bell equals associationEdgeLevel at both ends of the window
	function endpointSigma(options: Parameters): number {
		const ratio = options.associationTo / options.associationFrom;
		return 0.5 * Math.log(ratio) / Math.sqrt(2 * Math.log(1 / options.associationEdge));
	}

	// Keeps each word's own strongest neighbours, at most associationPerWord
	// above the floor. The weights are symmetric, the lists are per word.
	function pruneAssociations(edges: Dict<Dict<number>>, options: Parameters): Dict<Dict<number>> {
		const result: Dict<Dict<number>> = dict();
		for (const left in edges) {
			const ranked = [];
			for (const right in edges[left]) {
				if (right == left) {
					continue;
				}
				const weight = edges[left][right];
				if (weight < options.associationFloor) {
					continue;
				}
				ranked.push({ word: right, weight });
			}
			ranked.sort((a, b) => b.weight - a.weight);
			const neighbours: Dict<number> = dict();
			let used = 0;
			for (const item of ranked) {
				if (used >= options.associationLimit) {
					break;
				}
				neighbours[item.word] = item.weight;
				++used;
			}
			if (used > 0) {
				result[left] = neighbours;
			}
		}
		return result;
	}

	function expandAssociations(markerWords: Dict<number>, associations: Dict<Dict<number>>, commonWords: Dict<number>, factor: number): void {
		const additions: Dict<number> = dict();
		for (const word in markerWords) {
			const neighbours = associations[word];
			if (neighbours == null) {
				continue;
			}
			const count = markerWords[word];
			for (const neighbour in neighbours) {
				if (has(commonWords, neighbour)) {
					continue;
				}
				additions[neighbour] = (additions[neighbour] ?? 0) + count * neighbours[neighbour];
			}
		}
		for (const word in additions) {
			markerWords[word] = (markerWords[word] ?? 0) + factor * additions[word];
		}
	}

	function vector(measurement: Measurement, options: Parameters): Dict<number> {
		const result: Dict<number> = dict();
		for (const word in measurement.markerWords) {
			result[word] = termWeight(measurement.markerWords[word], options.sublinear);
		}
		return result;
	}

	function termWeight(count: number, sublinear: boolean): number {
		return sublinear ? 1 + Math.log(count) : count;
	}

	function cosine(a: Dict<number>, b: Dict<number>): number {
		let dot = 0;
		let sizeA = 0;
		let sizeB = 0;
		for (const word in a) {
			const va = a[word];
			sizeA += va * va;
			if (has(b, word)) {
				dot += va * b[word];
			}
		}
		for (const word in b) {
			const vb = b[word];
			sizeB += vb * vb;
		}
		if (sizeA == 0 || sizeB == 0) {
			return 0;
		}
		return dot / Math.sqrt(sizeA * sizeB);
	}

	function cleanLines(text: string): string[] {
		const result = [];
		for (const raw of (text ?? "").split("\n")) {
			const line = raw.trim();
			if (line) {
				result.push(line);
			}
		}
		return result;
	}

	export function parseSkipWords(text: string): Dict<boolean> {
		const result: Dict<boolean> = dict();
		for (const line of cleanLines(text)) {
			for (const word of line.split(/\s+/)) {
				result[word] = true;
			}
		}
		return result;
	}

	function parseSynonyms(text: string): Dict<string> {
		const result: Dict<string> = dict();
		for (const line of cleanLines(text)) {
			const match = line.match(/^([^:]+):(.*)$/);
			if (match == null) {
				continue;
			}
			const main = match[1].trim();
			if (has(result, main) == false) {
				result[main] = main;
			}
			for (const member of match[2].trim().split(/\s+/)) {
				if (member == "" || has(result, member)) {
					continue;
				}
				result[member] = main;
			}
		}
		return result;
	}

	function parseCommonWords(text: string): Dict<number> {
		const result: Dict<number> = dict();
		for (const line of cleanLines(text)) {
			const match = line.match(/^([^:]+):(.*)$/);
			if (match == null) {
				continue;
			}
			const count = Number(match[2].trim());
			if (isNaN(count)) {
				continue;
			}
			result[match[1].trim()] = count;
		}
		return result;
	}

	function formatCommonWords(commonWords: Dict<number>): string {
		const lines = [];
		for (const word in commonWords) {
			lines.push(`${word}: ${commonWords[word]}`);
		}
		lines.sort();
		return `${lines.join("\n")}\n`;
	}

	function parseWords(text: string): Dict<boolean> {
		const result: Dict<boolean> = dict();
		for (const line of cleanLines(text)) {
			result[line] = true;
		}
		return result;
	}

	function formatWords(words: Dict<boolean>): string {
		const lines = [];
		for (const word in words) {
			lines.push(word);
		}
		lines.sort();
		return `${lines.join("\n")}\n`;
	}

	function parseAssociations(text: string): Dict<Dict<number>> {
		const result: Dict<Dict<number>> = dict();
		for (const line of cleanLines(text)) {
			const match = line.match(/^([^:]+):(.*)$/);
			if (match == null) {
				continue;
			}
			const left = match[1].trim();
			const parts = match[2].trim().split(/\s+/);
			const neighbours: Dict<number> = dict();
			for (let i = 0; i + 1 < parts.length; i += 2) {
				const weight = parseFloat(parts[i + 1]);
				if (isNaN(weight)) {
					continue;
				}
				neighbours[parts[i]] = weight;
			}
			result[left] = neighbours;
		}
		return result;
	}

	function formatAssociations(associations: Dict<Dict<number>>): string {
		const lines = [];
		for (const left in associations) {
			const ranked = [];
			for (const right in associations[left]) {
				ranked.push({ word: right, weight: associations[left][right] });
			}
			ranked.sort((a, b) => b.weight - a.weight);
			const parts = [ `${left}:` ];
			for (const item of ranked) {
				parts.push(item.word, String(round(item.weight)));
			}
			lines.push(parts.join(" "));
		}
		lines.sort();
		return `${lines.join("\n")}\n`;
	}

	function round(value: number): number {
		return Math.round(value * 10000) / 10000;
	}

	function readTextSync(path: string): string {
		try {
			return NodeUtil.fs.readFileSync(path, ENCODING);
		} catch {
			console.warn(`unable to read ${path}`);
		}
		return null;
	}

	function writeTextSync(path: string, content: string): void {
		try {
			NodeUtil.fs.writeFileSync(path, content, ENCODING);
		} catch {
			console.error(`unable to write ${path}`);
		}
	}
}
