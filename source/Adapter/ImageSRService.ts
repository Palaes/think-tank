/// <reference path="../Common/Globals.ts" />

/// <reference path="./ImageSRAdapter.ts" />
/// <reference path="./ESRGANAdapter.ts" />
/// <reference path="./ReplicateAdapter.ts" />

namespace ImageSRService {
	const adapters: Dict<ImageSRAdapter> = {
		"default": ESRGANAdapter,
		"resrgan": ESRGANAdapter,
		"local": ESRGANAdapter,
		"replicate": ReplicateAdapter
	};

	export const defaults: ImageSRParams = {
		APIType: "default",
		APIHost: "realesrgan-ncnn-vulkan",
		APIKey: null,
		modelsFolder: null,
		model: null
	};

	export function normalize(params: ImageSRParams): ImageSRParams {
		return { ...defaults, ...params };
	}

	export async function listModels(params: ImageSRParams): Promise<string[]> {
		const normalized = normalize(params);
		const adapter = adapters[normalized.APIType] ?? adapters["default"];
		return adapter.listModels(normalized);
	}

	export async function upscale(params: ImageSRParams, inputPath: string, outputPath: string, onProgress?: StringCallback, signal?: AbortSignal): Promise<string> {
		const normalized = normalize(params);
		const adapter = adapters[normalized.APIType] ?? adapters["default"];
		return adapter.upscale(normalized, inputPath, outputPath, onProgress, signal);
	}
}
