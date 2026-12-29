/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="./ImageSRAdapter.ts" />

namespace ESRGANAdapter {
	export async function listModels(params: ImageSRParams): Promise<string[]> {
		const result: string[] = [];
		try {
			for (const name of await NodeUtil.readDir(params.modelsFolder)) {
				if (name.endsWith(".param")) {
					result.push(name.slice(0, -6));
				}
			}
		} catch {
			console.warn("ESRGAN models directory missing");
		}
		result.sort();
		return result;
	}

	export async function upscale(params: ImageSRParams, inputPath: string, outputPath: string, onProgress?: StringCallback, signal?: AbortSignal): Promise<string> {
		const args = [
			"-i", inputPath,
			"-o", outputPath,
			"-m", params.modelsFolder,
			"-n", params.model
		];
		return spawn(params.APIHost, args, outputPath, onProgress, signal);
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
			console.warn(`realesrgan-ncnn-vulkan failed with code ${code}`);
		}
		try {
			const data = await NodeUtil.readFile(outputPath);
			return data.toString("base64");
		} catch (error) {
			// TODO: Unify error logging.
			console.warn(`error reading realesrgan-ncnn-vulkan output`);
			console.warn(error);
			return null;
		}
	}

	function parseProgress(text: string): string {
		const match = text.match(/(\d+)(?:\.\d+)?\s?%/);
		if (match) {
			return `${match[1]} %`;
		}
		return null;
	}
}
