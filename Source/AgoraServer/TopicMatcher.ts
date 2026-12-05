/// <reference path="../Common/Globals.ts" />

/// <reference path="ContextUtil.ts" />
/// <reference path="MemoryUtil.ts" />

interface MemorySelection {
	shorts: MemoryEntry[];
	expanded: MemoryEntry[];
}

// Lexical topic alignment without a corpus: cosine over sublinear term counts.
// The scores are symmetric, in 0..1, and ignore function words.
namespace TopicMatcher {
	const stopWordList = [
		"about", "after", "again", "against", "all", "almost", "along", "already", "also",
		"although", "always", "among", "an", "and", "another", "any", "anything", "are",
		"around", "as", "at", "be", "became", "because", "become", "been", "before",
		"being", "below", "between", "both", "but", "by", "can", "cannot", "could",
		"did", "do", "does", "doing", "done", "down", "during", "each", "either", "else",
		"enough", "even", "ever", "every", "for", "from", "further", "get", "got", "had",
		"has", "have", "having", "he", "her", "here", "him", "his", "how", "however",
		"i", "if", "in", "into", "is", "it", "its", "itself", "just", "least", "like",
		"likely", "may", "maybe", "me", "might", "more", "most", "must", "my", "never",
		"no", "not", "now", "of", "off", "on", "once", "only", "or", "other", "our",
		"out", "over", "own", "perhaps", "quite", "rather", "really", "same", "shall", "she",
		"should", "since", "so", "some", "something", "still", "such", "than", "that", "the",
		"their", "them", "then", "there", "these", "they", "this", "those", "though",
		"through", "thus", "to", "too", "toward", "under", "until", "up", "upon", "us",
		"very", "was", "we", "well", "were", "what", "when", "where", "whether", "which",
		"while", "who", "why", "will", "with", "within", "without", "would", "you", "your"
	];

	const stopWords: Dict<boolean> = {};
	for (const word of stopWordList) {
		stopWords[word] = true;
	}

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

	const referenceEntries = 8;

	// How much text2 is related to text1, symmetric, in 0..1.
	export function scorePair(text1: string, text2: string): number {
		return scoreTerms(toTerms(text1), toTerms(text2));
	}

	// Scores the entries with the given profile; higher is better and the
	// noise is drawn fresh on every call.
	export function scoreMemories(reference: string, entries: MemoryEntry[], now: number = Date.now(), profile: MemoryScoreProfile = defaultScoreProfile): number[] {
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
		const result = [];
		for (const entry of entries) {
			result.push(scoreMemory(entry, reference, minWeight, maxWeight, now, profile));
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

	// Each component maps around neutral 0.5, so a zero coefficient drops it.
	export function selectByProfile(activeContext: ContextEntry[], entries: MemoryEntry[], profile: MemoryScoreProfile, longCount: number, shortCount: number, longMinScore: number, shortMinScore: number, now: number = Date.now()): MemorySelection {
		const reference = contextReference(activeContext);
		const scores = [];
		for (const entry of entries) {
			scores.push(scoreEntry(entry, reference, profile, now));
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

	function scoreEntry(entry: MemoryEntry, reference: string, profile: MemoryScoreProfile, now: number): number {
		const days = Math.max(0, now - entry.end) / 86400000;
		const age = 1 / (1 + Math.pow(days / profile.wAge, profile.eAge));
		const weight = Math.min(1, Math.max(0, (entry.weight ?? 5) / 9));
		const ageScore = profile.oAge + profile.cAge * age;
		const weightScore = profile.oWeight + profile.cWeight * weight;
		const topicScore = profile.cTopic ? profile.oTopic + profile.cTopic * Math.pow(scorePair(reference, entry.short ?? ""), profile.eTopic) : profile.oTopic;
		const randScore = profile.cRand ? profile.oRand + profile.cRand * Math.pow(Math.random(), profile.eRand) : profile.oRand;
		return pmix(pmix(ageScore, weightScore), pmix(randScore, topicScore));
	}

	function pmix(a: number, b: number): number {
		return 2 * a * b / (1 + (1 - 2 * a) * (1 - 2 * b));
	}

	// Splits the ranked memories into the ones to show in full and the ones to
	// show as a single line. Each group takes everything at or above its
	// threshold, then tops up to its minimum and stops at its maximum. The
	// shorts are counted from the entries the expanded ones left behind, and
	// both groups keep the caller's order, so the prompt reads shorts first.
	export function selectMemories(reference: string, entries: MemoryEntry[], time: number, expandedThreshold: number, expandedMin: number, expandedMax: number, shortThreshold: number, shortMin: number, shortMax: number): MemorySelection {
		const scores = scoreMemories(reference, entries, time);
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
	export function selectMemoriesFor(activeContext: ContextEntry[], memories: MemoryEntry[], shortMax: number = 300, longMax: number = 30): MemorySelection {
		return selectMemories(contextReference(activeContext), memories, Date.now(), 0.9, 10, longMax, 0.5, 100, shortMax);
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

	// Lowercase word counts without the function words and the shortest tokens.
	function toTerms(text: string): Dict<number> {
		const result: Dict<number> = {};
		const words = (text ?? "").toLowerCase().match(/[a-z0-9']+/g) ?? [];
		for (const word of words) {
			if (word.length < 3) {
				continue;
			}
			if (stopWords[word]) {
				continue;
			}
			result[word] = (result[word] ?? 0) + 1;
		}
		return result;
	}

	// Each factor is a penalty: smaller penalty means a higher final score.
	function scoreMemory(entry: MemoryEntry, reference: string, minWeight: number, maxWeight: number, now: number, profile: MemoryScoreProfile): number {
		const noisePenalty = 1 - profile.cRand * Math.pow(Math.random(), profile.eRand);
		const weightPenalty = 1 - profile.cWeight * normalizeWeight(entry.weight ?? 5, minWeight, maxWeight);
		const agePenalty = 1 - profile.cAge * scoreAge(entry, now, profile);
		const topicPenalty = 1 - profile.cTopic * Math.pow(scorePair(reference, entry.short ?? ""), profile.eTopic);
		return 1 - noisePenalty * weightPenalty * agePenalty * topicPenalty;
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

	// Takes the best unused entries in score order: all above the threshold,
	// topped up to the minimum and stopped at the maximum.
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

	// Cosine of the sublinear term counts, so repeated words grow slowly.
	function scoreTerms(left: Dict<number>, right: Dict<number>): number {
		let dot = 0;
		let leftSize = 0;
		let rightSize = 0;
		for (const term in left) {
			const weight = 1 + Math.log(left[term]);
			leftSize += weight * weight;
			if (term in right) {
				dot += weight * (1 + Math.log(right[term]));
			}
		}
		for (const term in right) {
			const weight = 1 + Math.log(right[term]);
			rightSize += weight * weight;
		}
		if (leftSize == 0 || rightSize == 0) {
			return 0;
		}
		return dot / Math.sqrt(leftSize * rightSize);
	}
}
