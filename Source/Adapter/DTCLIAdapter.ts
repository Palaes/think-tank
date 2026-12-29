/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="./ImageGenAdapter.ts" />

namespace DTCLIAdapter {
	interface DTCLILoRA {
		file: string;
		weight: number;
	}

	interface DTCLIControl {
		file: string;
		weight: number;
		controlImportance: string;
		guidanceStart: number;
		guidanceEnd: number;
		noPrompt: boolean;
		downSamplingRate: number;
		globalAveragePooling: boolean;
		inputOverride: string;
		targetBlocks: any;
	}

	interface DTCLIParams {
		APIHost?: string;
		inputMode?: ImageInputMode;
		inputImage?: string;
		modelsFolder?: string;
		prompt?: string;
		negativePrompt?: string;
		seed?: number;
		seedMode?: number;
		model?: string;
		refinerModel?: string;
		refinerStart?: number;
		loras?: DTCLILoRA[];
		controls?: DTCLIControl[];
		sampler?: number;
		steps?: number;
		guidanceScale?: number;
		shift?: number;
		stochasticSamplingGamma?: number;
		strength?: number;
		width?: number;
		height?: number;
		hiresFix?: boolean;
		hiresFixWidth?: number;
		hiresFixHeight?: number;
		hiresFixStrength?: number;
		tiledDecoding?: boolean;
		decodingTileWidth?: number;
		decodingTileHeight?: number;
		decodingTileOverlap?: number;
		tiledDiffusion?: boolean;
		diffusionTileWidth?: number;
		diffusionTileHeight?: number;
		diffusionTileOverlap?: number;
		originalImageWidth?: number;
		originalImageHeight?: number;
		targetImageWidth?: number;
		targetImageHeight?: number;
		negativeOriginalImageWidth?: number;
		negativeOriginalImageHeight?: number;
	}

	const samplerNames = [
		"DPM++ 2M Karras",
		"Euler a",
		"DDIM",
		"UniPC",
		"DPM++ SDE Karras",
		"PLMS",
		"LCM",
		"Euler A Substep",
		"DPM++ SDE Substep",
		"TCD",
		"Euler A Trailing",
		"DPM++ SDE Trailing",
		"DPM++ 2M AYS",
		"Euler A AYS",
		"DPM++ SDE AYS",
		"DPM++ 2M Trailing",
		"DDIM Trailing",
		"UniPC Trailing",
		"UniPC AYS",
		"TCD Trailing"
	];

	const seedModeNames = [
		"Legacy",
		"Torch",
		"Scale Alike"
	];

	export function convertTo(params: ImageGenParams): DTCLIParams {
		const result: DTCLIParams = {
			APIHost: params.APIHost,
			inputMode: params.inputMode,
			inputImage: params.inputImage,
			modelsFolder: params.modelsFolder,
			prompt: params.positivePrompt,
			negativePrompt: params.negativePrompt,
			seed: params.seed,
			seedMode: seedModeNames.indexOf(params.seedMode),
			model: params.model,
			refinerModel: params.refinerModel,
			refinerStart: params.refinerStart,
			loras: params.loras.filter(lora => lora.file).map(convertLoRATo),
			controls: params.controls.filter(control => control.file).map(convertControlTo),
			sampler: samplerNames.indexOf(params.sampler),
			steps: params.steps,
			guidanceScale: params.cfg,
			shift: params.shift,
			stochasticSamplingGamma: params.sss,
			strength: params.strength,
			hiresFixStrength: params.hiResStrength,
			tiledDecoding: params.tiled,
			decodingTileWidth: 768,
			decodingTileHeight: 768,
			decodingTileOverlap: 128,
			tiledDiffusion: params.tiled,
			diffusionTileWidth: params.tileSize,
			diffusionTileHeight: params.tileSize,
			diffusionTileOverlap: params.tileOverlap
		};
		if (params.hiRes) {
			result.hiresFix = true;
			result.width = params.hiResWidth;
			result.height = params.hiResHeight;
			result.hiresFixWidth = params.width;
			result.hiresFixHeight = params.height;
		} else {
			result.hiresFix = false;
			result.width = params.width;
			result.height = params.height;
			result.hiresFixWidth = params.hiResWidth;
			result.hiresFixHeight = params.hiResHeight;
		}
		result.originalImageWidth = params.originalWidth;
		result.originalImageHeight = params.originalHeight;
		result.targetImageWidth = params.targetWidth;
		result.targetImageHeight = params.targetHeight;
		result.negativeOriginalImageWidth = params.negativeWidth;
		result.negativeOriginalImageHeight = params.negativeHeight;
		return result;
	}

	export function convertFrom(data: DTCLIParams): ImageGenParams {
		const result: ImageGenParams = {
			APIType: null,
			APIHost: null,
			APIKey: null,
			inputMode: data.inputMode ?? null,
			inputImage: data.inputImage ?? null,
			modelsFolder: data.modelsFolder ?? null,
			positivePrompt: data.prompt ?? "",
			negativePrompt: data.negativePrompt ?? "",
			seed: data.seed,
			seedMode: seedModeNames[data.seedMode],
			model: data.model,
			refinerModel: data.refinerModel,
			refinerStart: data.refinerStart,
			loras: (data.loras ?? []).filter(lora => lora.file).map(convertLoRAFrom),
			controls: (data.controls ?? []).filter(control => control.file).map(convertControlFrom),
			sampler: samplerNames[data.sampler],
			steps: data.steps,
			cfg: data.guidanceScale,
			shift: data.shift,
			sss: data.stochasticSamplingGamma,
			strength: data.strength,
			hiResStrength: data.hiresFixStrength,
			tiled: data.tiledDiffusion ?? false,
			tileSize: data.diffusionTileWidth,
			tileOverlap: data.diffusionTileOverlap,
			customSizeEmbed: checkSizes(data),
			originalWidth: data.originalImageWidth,
			originalHeight: data.originalImageHeight,
			targetWidth: data.targetImageWidth,
			targetHeight: data.targetImageHeight,
			negativeWidth: data.negativeOriginalImageWidth,
			negativeHeight: data.negativeOriginalImageHeight
		};
		if (data.hiresFix) {
			result.hiRes = true;
			result.width = Math.min(data.width, data.hiresFixWidth);
			result.height = Math.min(data.height, data.hiresFixHeight);
			result.hiResWidth = Math.max(data.width, data.hiresFixWidth);
			result.hiResHeight = Math.max(data.height, data.hiresFixHeight);
		} else {
			result.hiRes = false;
			result.width = data.width;
			result.height = data.height;
			result.hiResWidth = data.hiresFixWidth;
			result.hiResHeight = data.hiresFixHeight;
		}
		return result;
	}

	function checkSizes(data: DTCLIParams): boolean {
		if (data.originalImageWidth) {
			if (data.originalImageWidth - data.width) {
				return true;
			}
		}
		if (data.originalImageHeight) {
			if (data.originalImageHeight - data.height) {
				return true;
			}
		}
		if (data.targetImageWidth) {
			if (data.targetImageWidth - data.width) {
				return true;
			}
		}
		if (data.targetImageHeight) {
			if (data.targetImageHeight - data.height) {
				return true;
			}
		}
		if (data.negativeOriginalImageWidth) {
			if (data.negativeOriginalImageWidth - data.width) {
				return true;
			}
		}
		if (data.negativeOriginalImageHeight) {
			if (data.negativeOriginalImageHeight - data.height) {
				return true;
			}
		}
		return false;
	}

	export function parse(data: string): DTCLIParams {
		try {
			return JSON.parse(data);
		} catch {
			return null;
		}
	}

	export async function generate(data: DTCLIParams, outputPath: string, onProgress?: StringCallback, signal?: AbortSignal): Promise<string> {
		const tool = data.APIHost ?? "draw-things-cli";
		const config = { ...data };
		delete config.APIHost;
		delete config.inputMode;
		delete config.inputImage;
		delete config.modelsFolder;
		delete config.prompt;
		delete config.negativePrompt;

		const args = [
			"generate",
			"--config-json", JSON.stringify(config),
			"--models-dir", data.modelsFolder ?? "",
			"--model", data.model ?? "",
			"--prompt", data.prompt ?? "",
			"--output", outputPath
		];

		if (data.negativePrompt) {
			args.push("--negative-prompt", data.negativePrompt);
		}

		if (data.inputImage) {
			if (data.inputMode == "raw") {
				await NodeUtil.writeFile(`${outputPath}.input.png`, Buffer.from(data.inputImage, "base64"));
				args.push("--image", `${outputPath}.input.png`);
			} else {
				args.push("--image", data.inputImage);
			}
		}

		try {
			return await spawn(tool, args, outputPath, onProgress, signal);
		} finally {
			if (data.inputImage && data.inputMode == "raw") {
				try {
					await NodeUtil.remove(`${outputPath}.input.png`);
				} catch {
					console.warn(`input image removed while generating`);
				}
			}
		}
	}

	async function spawn(tool: string, args: string[], outputPath: string, onProgress?: StringCallback, signal?: AbortSignal): Promise<string> {
		const outCallback = (text: string) => {
			if (onProgress) {
				const percentage = parseProgress(text);
				if (percentage) {
					onProgress(percentage);
				}
			}
		};
		const code = await NodeUtil.streamProcess(tool, args, "", outCallback, outCallback, signal);
		if (code) {
			console.warn(`draw-things-cli failed with code ${code}`);
		}
		try {
			const data = await NodeUtil.readFile(outputPath);
			return data.toString("base64");
		} catch (error) {
			// TODO: Unify error logging.
			console.warn(`error reading draw-things-cli output`);
			console.warn(error);
			return null;
		}
	}

	function parseProgress(text: string): string {
		let match = text.match(/(\d+(?:\.\d+)?)\s?%/);
		if (match) {
			return `${Math.floor(parseFloat(match[1]))} %`;
		}
		match = text.match(/(\d+)\s?\/\s?(\d+)/);
		if (match) {
			return `${match[1]} / ${match[2]}`;
		}
		match = text.match(/(\d+)\s?steps/);
		if (match) {
			return `${match[1]} steps`;
		}
		return null;
	}

	function convertLoRATo(param: ImageGenLoRA): DTCLILoRA {
		return {
			file: param.file,
			weight: param.weight
		};
	}

	function convertLoRAFrom(param: DTCLILoRA): ImageGenLoRA {
		return {
			file: param.file,
			weight: param.weight
		};
	}

	function convertControlTo(param: ImageGenControl): DTCLIControl {
		return {
			file: param.file,
			weight: param.weight,
			guidanceStart: param.start ?? 0,
			guidanceEnd: param.end ?? 1,
			controlImportance: "balanced",
			inputOverride: "",
			noPrompt: false,
			globalAveragePooling: false,
			downSamplingRate: 1,
			targetBlocks: []
		};
	}

	function convertControlFrom(param: DTCLIControl): ImageGenControl {
		return {
			file: param.file,
			weight: param.weight,
			start: param.guidanceStart,
			end: param.guidanceEnd
		};
	}
}
