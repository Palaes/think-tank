/// <reference path="../../Common/Globals.ts" />
/// <reference path="../../Common/NodeUtil.ts" />
/// <reference path="../../Common/FileUtil.ts" />

/// <reference path="../../Library/SettingsUtil.ts" />
/// <reference path="../Workshop/IdeaWorkshop.ts" />

/// <reference path="ArkUtil.ts" />
/// <reference path="ContextUtil.ts" />
/// <reference path="MemoryUtil.ts" />
/// <reference path="SemanticMatchUtil.ts" />

interface MemorySelection {
	shorts: MemoryEntry[];
	expanded: MemoryEntry[];
}

namespace TopicMatchUtil {
	const wordsPath = SettingsUtil.getLocation("/ThinkTank/Agora/Words");
	const skipWordsPath = NodeUtil.getPath(wordsPath, "skip-words.txt");
	const synonymsEnPath = NodeUtil.getPath(wordsPath, "synonyms-en.txt");
	const synonymsHuPath = NodeUtil.getPath(wordsPath, "synonyms-hu.txt");
	const synonymsPath = NodeUtil.getPath(wordsPath, "synonyms-content.txt");
	const commonWordsPath = NodeUtil.getPath(wordsPath, "common-words.txt");
	const associationsPath = NodeUtil.getPath(wordsPath, "associations.txt");

	const parameters = SemanticMatchUtil.defaultParameters;
	const referenceEntries = 8;
	const useExcerpts = false;
	const useDescriptions = true;

	let cachedData: SemanticMatchUtil.Data = null;

	interface MemoryScoreProfile {
		wAge: number;
		eAge: number;
		oAge: number;
		cAge: number;
		oWeight: number;
		cWeight: number;
		eTopic: number;
		oTopic: number;
		cTopic: number;
		eRand: number;
		oRand: number;
		cRand: number;
	}

	export interface SummaryScore {
		name: string;
		score: number;
	}

	const defaultScoreProfile: MemoryScoreProfile = {
		wAge: 8,
		eAge: 2,
		oAge: 0.3,
		cAge: 0.6,
		oWeight: 0.2,
		cWeight: 0.6,
		eTopic: 0.2,
		oTopic: 0.2,
		cTopic: 0.6,
		eRand: 5,
		oRand: 0.4,
		cRand: 0.2
	};

	// recency and weight only, the other two stay neutral
	export const timeProfile: MemoryScoreProfile = {
		wAge: 8,
		eAge: 2,
		oAge: 0.3,
		cAge: 0.6,
		oWeight: 0.2,
		cWeight: 0.6,
		eTopic: 0.2,
		oTopic: 0.5,
		cTopic: 0,
		eRand: 5,
		oRand: 0.5,
		cRand: 0
	};

	// topic leads, with faint age, weight and random
	export const topicProfile: MemoryScoreProfile = {
		wAge: 8,
		eAge: 2,
		oAge: 0.4,
		cAge: 0.2,
		oWeight: 0.4,
		cWeight: 0.2,
		eTopic: 0.2,
		oTopic: 0.2,
		cTopic: 0.6,
		eRand: 1,
		oRand: 0.4,
		cRand: 0.2
	};

	// Loads the word data, rebuilding every generated part that is missing.
	export async function getData(): Promise<SemanticMatchUtil.Data> {
		if (cachedData) {
			if (await outputsExist()) {
				return cachedData;
			}
		}
		const lock = await FileUtil.lock(wordsPath);
		try {
			if (cachedData) {
				if (await outputsExist()) {
					return cachedData;
				}
			}
			await NodeUtil.makeDir(wordsPath, { recursive: true });
			const needSynonyms = await FileUtil.exists(synonymsPath) == false;
			const needCommon = needSynonyms || await FileUtil.exists(commonWordsPath) == false;
			const needAssociations = parameters.useAssociations && (needCommon || await FileUtil.exists(associationsPath) == false);
			let source = null;
			if (needSynonyms || needCommon || needAssociations) {
				source = await collectSource();
			}
			if (needSynonyms) {
				buildSynonymContent(source);
			}
			const data = SemanticMatchUtil.loadInitial(skipWordsPath, synonymsPath, parameters);
			if (needCommon) {
				SemanticMatchUtil.updateCommonWords(data, source);
				SemanticMatchUtil.saveCommonWords(data, commonWordsPath);
			} else {
				SemanticMatchUtil.loadCommonWords(data, commonWordsPath);
			}
			if (parameters.useAssociations) {
				if (needAssociations) {
					SemanticMatchUtil.updateAssociations(data, source);
					SemanticMatchUtil.saveAssociations(data, associationsPath);
				} else {
					SemanticMatchUtil.loadAssociations(data, associationsPath);
				}
			}
			cachedData = data;
			return data;
		} finally {
			lock.release();
		}
	}

	// One call over the whole content; replaces all generated files.
	export async function rebuildAll(): Promise<void> {
		const lock = await FileUtil.lock(wordsPath);
		try {
			await NodeUtil.makeDir(wordsPath, { recursive: true });
			const source = await collectSource();
			buildSynonymContent(source);
			const data = SemanticMatchUtil.loadInitial(skipWordsPath, synonymsPath, parameters);
			SemanticMatchUtil.updateCommonWords(data, source);
			SemanticMatchUtil.saveCommonWords(data, commonWordsPath);
			if (parameters.useAssociations) {
				SemanticMatchUtil.updateAssociations(data, source);
				SemanticMatchUtil.saveAssociations(data, associationsPath);
			}
			cachedData = data;
		} finally {
			lock.release();
		}
	}

	export async function onWakeUp(params: any): Promise<void> {
		await rebuildAll();
	}

	// The generated files that are in use must exist for the cached data to stay valid.
	async function outputsExist(): Promise<boolean> {
		if (await FileUtil.exists(synonymsPath) == false) {
			return false;
		}
		if (await FileUtil.exists(commonWordsPath) == false) {
			return false;
		}
		if (parameters.useAssociations) {
			if (await FileUtil.exists(associationsPath) == false) {
				return false;
			}
		}
		return true;
	}

	// How much text2 is related to text1, symmetric, in 0..1.
	export function scorePair(data: SemanticMatchUtil.Data, text1: string, text2: string): number {
		return SemanticMatchUtil.similarity(data, SemanticMatchUtil.measure(data, text1), SemanticMatchUtil.measure(data, text2));
	}

	// Ranks the given texts against the reference; higher is better.
	export function rankSummaries(data: SemanticMatchUtil.Data, text: string, items: { name: string, text: string }[]): SummaryScore[] {
		const measurement = SemanticMatchUtil.measure(data, text);
		const result = [];
		for (const item of items) {
			result.push({ name: item.name, score: SemanticMatchUtil.similarity(data, measurement, SemanticMatchUtil.measure(data, item.text)) });
		}
		result.sort((a, b) => b.score - a.score);
		return result;
	}

	export function scoreMemories(data: SemanticMatchUtil.Data, reference: string, entries: MemoryEntry[], now: number = Date.now(), profile: MemoryScoreProfile = defaultScoreProfile): number[] {
		let minWeight = Infinity;
		let maxWeight = -Infinity;
		for (const entry of entries) {
			const weight = entry.weight ?? 5;
			if (weight < minWeight) {
				minWeight = weight;
			}
			if (weight > maxWeight) {
				maxWeight = weight;
			}
		}
		const referenceMeasurement = SemanticMatchUtil.measure(data, reference);
		const result = [];
		for (const entry of entries) {
			result.push(scoreMemory(data, entry, referenceMeasurement, minWeight, maxWeight, now, profile));
		}
		return result;
	}

	// The newest memories by end time, the longs first.
	export function selectRecent(entries: MemoryEntry[], longCount: number, shortCount: number): MemorySelection {
		const ranked = [ ...entries ].sort((a, b) => b.end - a.end);
		const longCap = Math.max(0, longCount);
		const expanded = ranked.slice(0, longCap);
		const shorts = ranked.slice(longCap, longCap + Math.max(0, shortCount));
		expanded.sort((a, b) => a.end - b.end);
		shorts.sort((a, b) => a.end - b.end);
		return { shorts, expanded };
	}

	// Each component maps around neutral 0.5, so a zero coefficient drops it.
	export function selectByProfile(data: SemanticMatchUtil.Data, activeContext: ContextEntry[], entries: MemoryEntry[], profile: MemoryScoreProfile, longCount: number, shortCount: number, longMinScore: number, shortMinScore: number, now: number = Date.now()): MemorySelection {
		const referenceMeasurement = SemanticMatchUtil.measure(data, contextReference(activeContext));
		const scores = [];
		for (const entry of entries) {
			scores.push(scoreEntry(data, entry, referenceMeasurement, profile, now));
		}
		return pickByScores(entries, scores, longCount, shortCount, longMinScore, shortMinScore);
	}

	function pickByScores(entries: MemoryEntry[], scores: number[], longCount: number, shortCount: number, longMinScore: number, shortMinScore: number): MemorySelection {
		const longOrder = [];
		for (let i = 0; i < entries.length; ++i) {
			if (scores[i] >= longMinScore) {
				longOrder.push(i);
			}
		}
		longOrder.sort((a, b) => scores[b] - scores[a]);
		const longPicks = longOrder.slice(0, Math.max(0, longCount));
		const expanded = longPicks.map((index) => entries[index]);
		const used = new Set(longPicks);
		const shortOrder = [];
		for (let i = 0; i < entries.length; ++i) {
			if (used.has(i) == false && scores[i] >= shortMinScore) {
				shortOrder.push(i);
			}
		}
		shortOrder.sort((a, b) => scores[b] - scores[a]);
		const shorts = shortOrder.slice(0, Math.max(0, shortCount)).map((index) => entries[index]);
		expanded.sort((a, b) => a.end - b.end);
		shorts.sort((a, b) => a.end - b.end);
		return { shorts, expanded };
	}

	function scoreEntry(data: SemanticMatchUtil.Data, entry: MemoryEntry, referenceMeasurement: SemanticMatchUtil.Measurement, profile: MemoryScoreProfile, now: number): number {
		const days = Math.max(0, now - entry.end) / 86400000;
		const age = 1 / (1 + Math.pow(days / profile.wAge, profile.eAge));
		const weight = Math.min(1, Math.max(0, (entry.weight ?? 5) / 9));
		const ageScore = profile.oAge + profile.cAge * age;
		const weightScore = profile.oWeight + profile.cWeight * weight;
		const topicScore = profile.cTopic ? profile.oTopic + profile.cTopic * Math.pow(similarityOf(data, referenceMeasurement, entry.short ?? ""), profile.eTopic) : profile.oTopic;
		const randScore = profile.cRand ? profile.oRand + profile.cRand * Math.pow(Math.random(), profile.eRand) : profile.oRand;
		return pmix(pmix(ageScore, weightScore), pmix(randScore, topicScore));
	}

	function pmix(a: number, b: number): number {
		return 2 * a * b / (1 + (1 - 2 * a) * (1 - 2 * b));
	}

	// Splits the ranked memories into the ones to show in full and the ones
	// to show as a single line. Each group takes everything at or above its
	// threshold, then tops up to its minimum and stops at its maximum. The
	// shorts are counted from the entries the expanded ones left behind, and
	// both groups keep the caller's order, so the prompt reads shorts first.
	export function selectMemories(data: SemanticMatchUtil.Data, reference: string, entries: MemoryEntry[], time: number, expandedThreshold: number, expandedMin: number, expandedMax: number, shortThreshold: number, shortMin: number, shortMax: number): MemorySelection {
		const scores = scoreMemories(data, reference, entries, time);
		const ranked = [];
		for (let i = 0; i < entries.length; ++i) {
			ranked.push({ index: i, entry: entries[i], score: scores[i] });
		}
		ranked.sort((a, b) => b.score - a.score);
		const used = new Set<number>();
		const expandedItems = takeRanked(ranked, expandedThreshold, expandedMin, expandedMax, used);
		const shortItems = takeRanked(ranked, shortThreshold, shortMin, shortMax, used);
		expandedItems.sort((a, b) => a.index - b.index);
		shortItems.sort((a, b) => a.index - b.index);
		const expanded = [];
		for (const item of expandedItems) {
			expanded.push(item.entry);
		}
		const shorts = [];
		for (const item of shortItems) {
			shorts.push(item.entry);
		}
		return { shorts, expanded };
	}

	// Selects the memories to load for the given context, matched against its
	// last few entries. The maximum counts come from the memory settings.
	export function selectMemoriesFor(data: SemanticMatchUtil.Data, activeContext: ContextEntry[], memories: MemoryEntry[], shortMax: number = 300, longMax: number = 30): MemorySelection {
		return selectMemories(data, contextReference(activeContext), memories, Date.now(), 0.9, 10, longMax, 0.5, 100, shortMax);
	}

	// The last few entries of the context as plain text, the reference for topic matching.
	function contextReference(activeContext: ContextEntry[]): string {
		const parts = [];
		const first = Math.max(0, activeContext.length - referenceEntries);
		for (let i = first; i < activeContext.length; ++i) {
			parts.push(ContextUtil.entryToText(activeContext[i], ContextUtil.minimalTemplate));
		}
		return parts.join("\n");
	}

	// Each factor is a penalty: smaller penalty means a higher final score.
	function scoreMemory(data: SemanticMatchUtil.Data, entry: MemoryEntry, referenceMeasurement: SemanticMatchUtil.Measurement, minWeight: number, maxWeight: number, now: number, profile: MemoryScoreProfile): number {
		const noisePenalty = 1 - profile.cRand * Math.pow(Math.random(), profile.eRand);
		const weightPenalty = 1 - profile.cWeight * normalizeWeight(entry.weight ?? 5, minWeight, maxWeight);
		const agePenalty = 1 - profile.cAge * scoreAge(entry, now, profile);
		const topicPenalty = 1 - profile.cTopic * Math.pow(similarityOf(data, referenceMeasurement, entry.short ?? ""), profile.eTopic);
		return 1 - noisePenalty * weightPenalty * agePenalty * topicPenalty;
	}

	function similarityOf(data: SemanticMatchUtil.Data, referenceMeasurement: SemanticMatchUtil.Measurement, text: string): number {
		return SemanticMatchUtil.similarity(data, referenceMeasurement, SemanticMatchUtil.measure(data, text));
	}

	function scoreAge(entry: MemoryEntry, now: number, profile: MemoryScoreProfile): number {
		const days = Math.max(0, now - entry.end) / 86400000;
		return 1 / (1 + Math.pow(days / profile.wAge, profile.eAge));
	}

	function normalizeWeight(weight: number, minWeight: number, maxWeight: number): number {
		if (maxWeight == minWeight) {
			return 0;
		}
		return (weight - minWeight) / (maxWeight - minWeight);
	}

	// Takes the best unused entries in score order: All above the
	// threshold, topped up to the minimum and stopped at the maximum.
	function takeRanked(ranked: { index: number, entry: MemoryEntry, score: number }[], threshold: number, minCount: number, maxCount: number, used: Set<number>): { index: number, entry: MemoryEntry, score: number }[] {
		const result = [];
		const cap = Math.max(0, Math.floor(maxCount));
		const floor = Math.min(Math.max(0, Math.floor(minCount)), cap);
		for (const item of ranked) {
			if (result.length >= cap) {
				break;
			}
			if (used.has(item.index)) {
				continue;
			}
			if (item.score >= threshold) {
				result.push(item);
				used.add(item.index);
			}
		}
		for (const item of ranked) {
			if (result.length >= floor) {
				break;
			}
			if (used.has(item.index)) {
				continue;
			}
			result.push(item);
			used.add(item.index);
		}
		return result;
	}

	// The corpus for the generated word data: Idea summaries,
	// optional descriptions and excerpts, then every Ark memory.
	async function collectSource(): Promise<string> {
		const parts = [];
		for (const name of await IdeaWorkshop.listIdeaNames()) {
			const summary = await IdeaWorkshop.readSummary(name);
			if (summary) {
				parts.push(summary);
			}
			if (useDescriptions) {
				const description = await IdeaWorkshop.readDescriptionFile(name);
				if (description) {
					parts.push(description);
				}
			}
			if (useExcerpts) {
				const entries = await IdeaWorkshop.readEntries(name);
				for (const key of Object.keys(entries)) {
					const content = await IdeaWorkshop.readIdeaEntry(name, key);
					if (content) {
						parts.push(content);
					}
				}
			}
		}
		for (const arkName of await ArkUtil.getArkNames()) {
			const memories = [];
			for (const name of await MemoryUtil.listMemories(arkName)) {
				const entry = await MemoryUtil.readCatalogueEntry(arkName, name);
				if (entry?.short) {
					memories.push(entry.short);
				}
				const content = await MemoryUtil.readMemoryFile(arkName, name);
				if (content) {
					memories.push(content);
				}
			}
			parts.push(memories.join("\n"));
		}
		return parts.join("\n\n---\n\n");
	}

	// Merges the per-language synonym groups, keeping the observed content only.
	function buildSynonymContent(source: string): void {
		const enText = readTextSync(synonymsEnPath);
		const huText = readTextSync(synonymsHuPath);
		if (enText == null && huText == null) {
			console.warn(`topic words: synonyms-en.txt and synonyms-hu.txt are missing in ${wordsPath}`);
		}
		const skipText = readTextSync(skipWordsPath) ?? "";
		const content = SemanticMatchUtil.buildSynonymContent(skipText, enText ?? "", huText ?? "", source, parameters);
		writeTextSync(synonymsPath, content);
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
