/// <reference path="../Common/Globals.ts" />

/// <reference path="./ImageGenAdapter.ts" />
/// <reference path="./DTHTTPAdapter.ts" />
/// <reference path="./DTCLIAdapter.ts" />
/// <reference path="./StabilityAdapter.ts" />
/// <reference path="./DIAdapter.ts" />
/// <reference path="./ReplicateAdapter.ts" />

namespace ImageGenService {
	const adapters: Dict<ImageGenAdapter> = {
		"default": DTCLIAdapter,
		"cli": DTCLIAdapter,
		"http": DTHTTPAdapter,
		"dtcli": DTCLIAdapter,
		"dthttp": DTHTTPAdapter,
		"stability": StabilityAdapter,
		"replicate": ReplicateAdapter,
		"deepinfra": DIAdapter
	};

	export const defaults: ImageGenParams = {
		APIType: "default",
		APIHost: "draw-things-cli",
		APIKey: null,
		modelsFolder: null,
		inputMode: "path",
		inputImage: null,
		positivePrompt: "",
		negativePrompt: "",
		seed: 0,
		seedMode: "Scale Alike",
		refinerStart: 0.5,
		loras: [],
		controls: [],
		sampler: "DPM++ 2M Karras",
		steps: 20,
		cfg: 5,
		shift: 1,
		sss: 0.3,
		strength: 1,
		width: 768,
		height: 512,
		hiRes: false,
		hiResWidth: 1152,
		hiResHeight: 768,
		hiResStrength: 0.5,
		tiled: false,
		tileSize: 768,
		tileOverlap: 128,
		customSizeEmbed: false,
		originalWidth: 768,
		originalHeight: 512,
		targetWidth: 768,
		targetHeight: 512,
		negativeWidth: 768,
		negativeHeight: 512
	};

	// only before generating not reading back
	export function normalize(params: ImageGenParams): ImageGenParams {
		const result: ImageGenParams = { ...defaults, ...params };
		result.loras = [];
		if (params.loras) {
			for (const lora of params.loras) {
				if (lora.file) {
					result.loras.push({ ...lora });
				}
			}
		}
		result.controls = [];
		if (params.controls) {
			for (const control of params.controls) {
				if (control.file) {
					result.controls.push({ ...control });
				}
			}
		}
		result.hiResWidth = params.hiResWidth ?? result.width;
		result.hiResHeight = params.hiResHeight ?? result.height;
		if (result.hiRes) {
			const width = Math.min(result.width, result.hiResWidth);
			const height = Math.min(result.height, result.hiResHeight);
			result.hiResWidth = Math.max(result.width, result.hiResWidth);
			result.hiResHeight = Math.max(result.height, result.hiResHeight);
			result.width = width;
			result.height = height;
		}
		if (result.customSizeEmbed) {
			result.originalWidth = params.originalWidth ?? result.width;
			result.originalHeight = params.originalHeight ?? result.height;
			result.targetWidth = params.targetWidth ?? result.width;
			result.targetHeight = params.targetHeight ?? result.height;
			result.negativeWidth = params.negativeWidth ?? result.width;
			result.negativeHeight = params.negativeHeight ?? result.height;
		} else {
			result.originalWidth = result.width;
			result.originalHeight = result.height;
			result.targetWidth = result.width;
			result.targetHeight = result.height;
			result.negativeWidth = result.width;
			result.negativeHeight = result.height;
		}
		return result;
	}

	export async function generate(params: ImageGenParams, outputPath: string, onProgress?: StringCallback, signal?: AbortSignal): Promise<string> {
		const adapter = adapters[params.APIType] ?? adapters["default"];
		const converted = adapter.convertTo(normalize(params));
		return adapter.generate(converted, outputPath, onProgress, signal);
	}

	export function parse(APIType: string, data: string): ImageGenParams {
		const adapter = adapters[APIType] ?? adapters["default"];
		return adapter.convertFrom(adapter.parse(data));
	}
}
