/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="./ImageGenAdapter.ts" />

interface StabilityImageGenParams {
	APIHost?: string;
	APIKey?: string;
	prompt?: string;
	negative_prompt?: string;
	aspect_ratio?: string;
	seed?: number;
	style_preset?: string;
	output_format?: string;
}

interface StabilityAspectRatio {
	name: string;
	width: number;
	height: number;
}

namespace StabilityAdapter {
	const defaultAPIHost = "https://api.stability.ai";
	const generationEndpoint = "/v2beta/stable-image/generate/core";

	const aspectRatios: StabilityAspectRatio[] = [
		{ name: "21:9", width: 1792, height: 768 },
		{ name: "16:9", width: 1536, height: 864 },
		{ name: "3:2", width: 1536, height: 1024 },
		{ name: "5:4", width: 1280, height: 1024 },
		{ name: "1:1", width: 1216, height: 1216 },
		{ name: "4:5", width: 1024, height: 1280 },
		{ name: "2:3", width: 1024, height: 1536 },
		{ name: "9:16", width: 864, height: 1536 },
		{ name: "9:21", width: 768, height: 1792 }
	];

	export function convertTo(params: ImageGenParams): StabilityImageGenParams {
		return {
			APIHost: params.APIHost,
			APIKey: params.APIKey,
			prompt: params.positivePrompt,
			negative_prompt: params.negativePrompt,
			aspect_ratio: getAspectRatio(params.width, params.height),
			seed: params.seed,
			style_preset: params.stylePreset,
			output_format: "png"
		};
	}

	export function convertFrom(data: StabilityImageGenParams): ImageGenParams {
		const result: ImageGenParams = {
			APIType: "",
			APIHost: data.APIHost ?? "",
			APIKey: data.APIKey ?? "",
			APITool: "",
			positivePrompt: data.prompt ?? "",
			negativePrompt: data.negative_prompt ?? "",
			seed: data.seed,
			stylePreset: data.style_preset
		};
		if (data.aspect_ratio) {
			const aspectRatio = findAspectRatio(data.aspect_ratio);
			result.width = aspectRatio.width;
			result.height = aspectRatio.height;
		}
		return result;
	}

	export function parse(data: string): StabilityImageGenParams {
		try {
			return JSON.parse(data);
		} catch {
			return null;
		}
	}

	export async function generate(data: StabilityImageGenParams, outputPath: string, signal: AbortSignal): Promise<string[]> {
		if (!data.APIKey) {
			throw new Error("Stability API key is missing");
		}
		const form = new FormData();
		form.append("prompt", data.prompt ?? "");
		form.append("aspect_ratio", data.aspect_ratio ?? "1:1");
		form.append("output_format", data.output_format ?? "png");
		if (data.negative_prompt) {
			form.append("negative_prompt", data.negative_prompt);
		}
		if (data.seed != null) {
			form.append("seed", String(data.seed));
		}
		if (data.style_preset) {
			form.append("style_preset", data.style_preset);
		}
		const host = data.APIHost || defaultAPIHost;
		const response = await fetch(`${host}${generationEndpoint}`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${data.APIKey}`,
				Accept: "image/*"
			},
			body: form,
			signal
		});
		if (response.ok == false) {
			const errorText = await response.text();
			console.error(`Stability API error ${response.status}:`, errorText);
			throw new Error(`Stability API returned ${response.status}: ${errorText.substring(0, 500)}`);
		}
		const buffer = Buffer.from(await response.arrayBuffer());
		await NodeUtil.writeFilePromise(outputPath, buffer);
		return [ buffer.toString("base64") ];
	}

	function getAspectRatio(width: number, height: number): string {
		if (width && height) {
			const ratio = width / height;
			let closest = aspectRatios[4];
			let closestGap = Math.abs(ratio - closest.width / closest.height);
			for (const aspectRatio of aspectRatios) {
				const gap = Math.abs(ratio - aspectRatio.width / aspectRatio.height);
				if (gap < closestGap) {
					closest = aspectRatio;
					closestGap = gap;
				}
			}
			return closest.name;
		}
		return "1:1";
	}

	function findAspectRatio(name: string): StabilityAspectRatio {
		for (const aspectRatio of aspectRatios) {
			if (aspectRatio.name == name) {
				return aspectRatio;
			}
		}
		return aspectRatios[4];
	}
}
