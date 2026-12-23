/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="./ImageGenAdapter.ts" />
/// <reference path="./ImageSRAdapter.ts" />

interface ReplicateImageGenInput {
	prompt?: string;
	negative_prompt?: string;
	width?: number;
	height?: number;
	seed?: number;
	num_outputs?: number;
	num_inference_steps?: number;
	guidance_scale?: number;
}

interface ReplicateImageGenParams {
	APIHost?: string;
	APIKey?: string;
	model?: string;
	input?: ReplicateImageGenInput;
}

namespace ReplicateAdapter {
	const defaultAPIHost = "https://api.replicate.com";
	const defaultUpscaleModel = "nightmareai/real-esrgan";

	export function convertTo(params: ImageGenParams): ReplicateImageGenParams {
		const input: ReplicateImageGenInput = {
			prompt: params.positivePrompt,
			width: params.width,
			height: params.height,
			seed: params.seed,
			num_outputs: params.batchCount,
			num_inference_steps: params.steps,
			guidance_scale: params.cfg
		};
		if (params.negativePrompt) {
			input.negative_prompt = params.negativePrompt;
		}
		return {
			APIHost: params.APIHost,
			APIKey: params.APIKey,
			model: params.model,
			input
		};
	}

	export function convertFrom(data: ReplicateImageGenParams): ImageGenParams {
		const input = data.input ?? {};
		return {
			APIType: "",
			APIHost: data.APIHost ?? "",
			APIKey: data.APIKey ?? "",
			APITool: "",
			positivePrompt: input.prompt ?? "",
			negativePrompt: input.negative_prompt ?? "",
			width: input.width,
			height: input.height,
			seed: input.seed,
			batchCount: input.num_outputs,
			steps: input.num_inference_steps,
			cfg: input.guidance_scale,
			model: data.model
		};
	}

	export function parse(data: string): ReplicateImageGenParams {
		try {
			return JSON.parse(data);
		} catch {
			return null;
		}
	}

	export async function generate(data: ReplicateImageGenParams, outputPath: string, signal: AbortSignal): Promise<string[]> {
		if (!data.APIKey) {
			throw new Error("Replicate API key is missing");
		}
		const host = data.APIHost || defaultAPIHost;
		const prediction = await createPrediction(host, data.APIKey, data.model, data.input, signal);
		const output = await waitForPrediction(host, data.APIKey, prediction, signal);
		const urls = getOutputUrls(output);
		const images: string[] = [];
		for (const url of urls) {
			const buffer = await downloadImage(url, data.APIKey, signal);
			images.push(buffer.toString("base64"));
		}
		if (images.length == 0) {
			throw new Error("Replicate returned no images");
		}
		await NodeUtil.writeFilePromise(outputPath, Buffer.from(images[0], "base64"));
		return images;
	}

	export async function listModels(params: ImageSRParams): Promise<string[]> {
		return [ defaultUpscaleModel, "jingyunliang/swinir" ];
	}

	export async function upscale(params: ImageSRParams, inputPath: string, outputPath: string, onProgress?: ProgressHandler): Promise<string> {
		if (!params.APIKey) {
			throw new Error("Replicate API key is missing");
		}
		const host = params.APIHost || defaultAPIHost;
		const model = params.model || defaultUpscaleModel;
		const image = NodeUtil.readFileSync(inputPath).toString("base64");
		const input = { image: `data:${getMime(image)};base64,${image}` };
		const prediction = await createPrediction(host, params.APIKey, model, input, null);
		const output = await waitForPrediction(host, params.APIKey, prediction, null);
		const urls = getOutputUrls(output);
		if (urls.length == 0) {
			throw new Error("Replicate returned no images");
		}
		const buffer = await downloadImage(urls[0], params.APIKey, null);
		await NodeUtil.writeFilePromise(outputPath, buffer);
		if (onProgress) {
			onProgress(100);
		}
		return buffer.toString("base64");
	}

	async function createPrediction(host: string, APIKey: string, model: string, input: any, signal: AbortSignal): Promise<any> {
		if (!model) {
			throw new Error("Replicate model is missing");
		}
		const headers = {
			Authorization: `Bearer ${APIKey}`,
			"Content-Type": "application/json",
			Prefer: "wait"
		};
		let url: string;
		let body: any;
		if (model.includes("/") && model.includes(":") == false) {
			url = `${host}/v1/models/${model}/predictions`;
			body = { input };
		} else {
			url = `${host}/v1/predictions`;
			body = { version: model, input };
		}
		const response = await fetch(url, {
			method: "POST",
			headers,
			body: JSON.stringify(body),
			signal
		});
		return await readPredictionResponse(response);
	}

	async function getPrediction(host: string, APIKey: string, predictionID: string, signal: AbortSignal): Promise<any> {
		const response = await fetch(`${host}/v1/predictions/${predictionID}`, {
			headers: {
				Authorization: `Bearer ${APIKey}`
			},
			signal
		});
		return await readPredictionResponse(response);
	}

	async function readPredictionResponse(response: any): Promise<any> {
		if (response.ok == false) {
			const errorText = await response.text();
			console.error(`Replicate API error ${response.status}:`, errorText);
			throw new Error(`Replicate API returned ${response.status}: ${errorText.substring(0, 500)}`);
		}
		return await response.json();
	}

	async function waitForPrediction(host: string, APIKey: string, prediction: any, signal: AbortSignal): Promise<any> {
		let current = prediction;
		try {
			while (current.status == "starting" || current.status == "processing") {
				if (signal && signal.aborted) {
					throw new Error("Generation aborted");
				}
				await delay(1000);
				current = await getPrediction(host, APIKey, current.id, signal);
			}
		} catch (error) {
			if (signal && signal.aborted) {
				try {
					await cancelPrediction(host, APIKey, current.id);
				} catch {
					// the prediction may have finished before the cancel arrived
				}
				throw new Error("Generation aborted");
			}
			throw error;
		}
		if (current.status == "failed") {
			throw new Error(`Replicate prediction failed: ${current.error}`);
		}
		if (current.status == "canceled") {
			throw new Error("Replicate prediction canceled");
		}
		if (current.status != "succeeded") {
			throw new Error(`Replicate prediction ended with status ${current.status}`);
		}
		return current.output;
	}

	async function cancelPrediction(host: string, APIKey: string, predictionID: string): Promise<void> {
		await fetch(`${host}/v1/predictions/${predictionID}/cancel`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${APIKey}`
			}
		});
	}

	async function downloadImage(url: string, APIKey: string, signal: AbortSignal): Promise<any> {
		const response = await fetch(url, {
			headers: {
				Authorization: `Bearer ${APIKey}`
			},
			signal
		});
		if (response.ok == false) {
			const errorText = await response.text();
			throw new Error(`Replicate image download returned ${response.status}: ${errorText.substring(0, 500)}`);
		}
		return Buffer.from(await response.arrayBuffer());
	}

	function getOutputUrls(output: any): string[] {
		if (typeof output == "string") {
			return [ output ];
		}
		const result: string[] = [];
		if (Array.isArray(output)) {
			for (const item of output) {
				if (typeof item == "string") {
					result.push(item);
				}
			}
		} else if (output && typeof output.url == "string") {
			result.push(output.url);
		}
		return result;
	}

	function getMime(data: string): string {
		if (data.startsWith("iVBORw0KGgo")) {
			return "image/png";
		}
		if (data.startsWith("/9j/")) {
			return "image/jpeg";
		}
		if (data.startsWith("R0lGOD")) {
			return "image/gif";
		}
		if (data.startsWith("UklGR")) {
			return "image/webp";
		}
		return "image/png";
	}

	function delay(milliseconds: number): Promise<void> {
		return new Promise(resolve => setTimeout(resolve, milliseconds));
	}
}
