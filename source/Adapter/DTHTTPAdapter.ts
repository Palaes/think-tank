/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="./ImageGenAdapter.ts" />

namespace DTHTTPAdapter {
	interface DTHTTPLoRA {
		file: string;
		weight: number;
	}

	interface DTHTTPControl {
		file: string;
		weight: number;
		control_importance?: string;
		guidance_start?: number;
		guidance_end?: number;
		input_override?: string;
		target_blocks?: any;
		no_prompt?: boolean;
		down_sampling_rate?: number;
		global_average_pooling?: boolean;
	}

	interface DTHTTPParams {
		APIHost?: string;
		inputMode?: ImageInputMode;
		inputImage?: string;
		prompt?: string;
		negative_prompt?: string;
		seed?: number;
		seed_mode?: string;
		model?: string;
		refiner_model?: string;
		refiner_start?: number;
		loras?: DTHTTPLoRA[];
		controls?: DTHTTPControl[];
		sampler?: string;
		steps?: number;
		guidance_scale?: number;
		shift?: number;
		stochastic_sampling_gamma?: number;
		strength?: number;
		width?: number;
		height?: number;
		hires_fix?: boolean;
		hires_fix_width?: number;
		hires_fix_height?: number;
		hires_fix_strength?: number;
		tiled_decoding?: boolean;
		decoding_tile_width?: number;
		decoding_tile_height?: number;
		decoding_tile_overlap?: number;
		tiled_diffusion?: boolean;
		diffusion_tile_width?: number;
		diffusion_tile_height?: number;
		diffusion_tile_overlap?: number;
		original_width?: number;
		original_height?: number;
		target_width?: number;
		target_height?: number;
		negative_original_width?: number;
		negative_original_height?: number;
		init_images?: string[];
	}

	const txt2imgEndpoint = "/sdapi/v1/txt2img";
	const img2imgEndpoint = "/sdapi/v1/img2img";

	export function convertTo(params: ImageGenParams): DTHTTPParams {
		const result: DTHTTPParams = {
			APIHost: params.APIHost,
			inputMode: params.inputMode,
			inputImage: params.inputImage,
			prompt: params.positivePrompt,
			negative_prompt: params.negativePrompt,
			seed: params.seed,
			seed_mode: params.seedMode,
			model: params.model,
			refiner_model: params.refinerModel,
			refiner_start: params.refinerStart,
			loras: params.loras.map(convertLoRATo),
			controls: params.controls.map(convertControlTo),
			sampler: params.sampler,
			steps: params.steps,
			guidance_scale: params.cfg,
			shift: params.shift,
			stochastic_sampling_gamma: params.sss,
			strength: params.strength,
			hires_fix_strength: params.hiResStrength,
			tiled_decoding: params.tiled,
			decoding_tile_width: 768,
			decoding_tile_height: 768,
			decoding_tile_overlap: 128,
			tiled_diffusion: params.tiled,
			diffusion_tile_width: params.tileSize,
			diffusion_tile_height: params.tileSize,
			diffusion_tile_overlap: params.tileOverlap
		};
		if (params.hiRes) {
			result.hires_fix = true;
			result.width = params.hiResWidth;
			result.height = params.hiResHeight;
			result.hires_fix_width = params.width;
			result.hires_fix_height = params.height;
		} else {
			result.hires_fix = false;
			result.width = params.width;
			result.height = params.height;
			result.hires_fix_width = params.hiResWidth;
			result.hires_fix_height = params.hiResHeight;
		}
		result.original_width = params.originalWidth;
		result.original_height = params.originalHeight;
		result.target_width = params.targetWidth;
		result.target_height = params.targetHeight;
		result.negative_original_width = params.negativeWidth;
		result.negative_original_height = params.negativeHeight;
		return result;
	}

	export function convertFrom(data: DTHTTPParams): ImageGenParams {
		const result: ImageGenParams = {
			APIType: null,
			APIHost: null,
			APIKey: null,
			inputMode: data.inputMode ?? null,
			inputImage: data.inputImage ?? null,
			positivePrompt: data.prompt ?? "",
			negativePrompt: data.negative_prompt ?? "",
			seed: data.seed,
			seedMode: data.seed_mode,
			model: data.model,
			refinerModel: data.refiner_model,
			refinerStart: data.refiner_start,
			loras: data.loras ? data.loras.map(convertLoRAFrom) : [],
			controls: data.controls ? data.controls.map(convertControlFrom) : [],
			sampler: data.sampler,
			steps: data.steps,
			cfg: data.guidance_scale,
			shift: data.shift,
			sss: data.stochastic_sampling_gamma,
			strength: data.strength,
			hiResStrength: data.hires_fix_strength,
			tiled: data.tiled_diffusion ?? false,
			tileSize: data.diffusion_tile_width,
			tileOverlap: data.diffusion_tile_overlap,
			customSizeEmbed: checkSizes(data)
		};
		if (data.hires_fix) {
			result.hiRes = true;
			result.width = Math.min(data.width, data.hires_fix_width);
			result.height = Math.min(data.height, data.hires_fix_height);
			result.hiResWidth = Math.max(data.width, data.hires_fix_width);
			result.hiResHeight = Math.max(data.height, data.hires_fix_height);
		} else {
			result.hiRes = false;
			result.width = data.width;
			result.height = data.height;
			result.hiResWidth = data.hires_fix_width;
			result.hiResHeight = data.hires_fix_height;
		}
		result.originalWidth = data.original_width;
		result.originalHeight = data.original_height;
		result.targetWidth = data.target_width;
		result.targetHeight = data.target_height;
		result.negativeWidth = data.negative_original_width;
		result.negativeHeight = data.negative_original_height;
		return result;
	}

	function checkSizes(data: DTHTTPParams): boolean {
		if (data.original_width) {
			if (data.original_width - data.width) {
				return true;
			}
		}
		if (data.original_height) {
			if (data.original_height - data.height) {
				return true;
			}
		}
		if (data.target_width) {
			if (data.target_width - data.width) {
				return true;
			}
		}
		if (data.target_height) {
			if (data.target_height - data.height) {
				return true;
			}
		}
		if (data.negative_original_width) {
			if (data.negative_original_width - data.width) {
				return true;
			}
		}
		if (data.negative_original_height) {
			if (data.negative_original_height - data.height) {
				return true;
			}
		}
		return false;
	}

	export function parse(data: string): DTHTTPParams {
		try {
			return JSON.parse(data);
		} catch {
			return null;
		}
	}

	export async function generate(data: DTHTTPParams, outputPath: string, onProgress?: StringCallback, signal?: AbortSignal): Promise<string> {
		const config = { ...data };
		delete config.APIHost;
		delete config.inputMode;
		delete config.inputImage;
		let endpoint = txt2imgEndpoint;
		if (data.inputImage) {
			if (data.inputMode == "path") {
				const buffer = await NodeUtil.readFile(data.inputImage);
				config.init_images = [ buffer.toString("base64") ];
			} else {
				config.init_images = [ data.inputImage ];
			}
			endpoint = img2imgEndpoint;
		}
		const body = JSON.stringify(config);
		const response = await forward(data.APIHost, endpoint, body, signal);
		if (response) {
			if (response.images) {
				if (response.images.length) {
					return response.images[0];
				}
			}
		}
		console.warn("Draw Things API returned no images");
		return null;
	}

	async function forward(APIHost: string, endpoint: string, body: string, signal?: AbortSignal): Promise<any> {
		const response = await fetch(`${APIHost}${endpoint}`, { method: "POST", headers: CTJSON, body, signal });
		const text = await response.text();
		try {
			return JSON.parse(text);
		} catch {
			console.warn("unable to parse Draw Things API response");
			return null;
		}
	}

	function convertLoRATo(param: ImageGenLoRA): DTHTTPLoRA {
		return { file: param.file, weight: param.weight };
	}

	function convertLoRAFrom(param: DTHTTPLoRA): ImageGenLoRA {
		return { file: param.file, weight: param.weight };
	}

	function convertControlTo(param: ImageGenControl): DTHTTPControl {
		return {
			file: param.file,
			weight: param.weight,
			guidance_start: param.start ?? 0,
			guidance_end: param.end ?? 1,
			control_importance: "balanced",
			input_override: "",
			no_prompt: false,
			global_average_pooling: false,
			down_sampling_rate: 1,
			target_blocks: []
		};
	}

	function convertControlFrom(param: DTHTTPControl): ImageGenControl {
		return {
			file: param.file,
			weight: param.weight,
			start: param.guidance_start,
			end: param.guidance_end
		};
	}
}
