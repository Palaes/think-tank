/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="./ImageSRAdapter.ts" />

namespace ESRGANAdapter {
	export async function listModels(params: ImageSRParams): Promise<string[]> {
		const result: string[] = [];
		try {
			for (const name of NodeUtil.fs.readdirSync(getModelsPath(params))) {
				if (name.endsWith(".param")) {
					result.push(name.substring(0, name.length - ".param".length));
				}
			}
		} catch {
			// The models directory may be missing
		}
		result.sort();
		return result;
	}

	export async function upscale(params: ImageSRParams, inputPath: string, outputPath: string, onProgress?: ProgressHandler): Promise<string> {
		await spawn(params.APITool, [
			"-i", inputPath,
			"-o", outputPath,
			"-m", getModelsPath(params),
			"-n", params.model
		], onProgress);
		const buffer = NodeUtil.fs.readFileSync(outputPath);
		return buffer.toString("base64");
	}

	// The tool reports its progress as percentages on stderr while it works.
	function spawn(tool: string, args: string[], onProgress?: ProgressHandler): Promise<void> {
		const child = NodeUtil.process.spawn(tool, args);
		return new Promise((resolve, reject) => {
			let stderr = "";
			let progressText = "";
			const collectProgress = (text: string) => {
				if (!onProgress) {
					return;
				}
				progressText += text;
				if (progressText.length > 4096) {
					progressText = progressText.slice(-4096);
				}
				const percentage = parseProgress(progressText);
				if (percentage != null) {
					onProgress(percentage);
				}
			};
			child.stdout.on("data", data => {
				const str = data.toString();
				process.stdout.write(str);
				collectProgress(str);
			});
			child.stderr.on("data", data => {
				const str = data.toString();
				stderr += str;
				process.stderr.write(str);
				collectProgress(str);
			});
			child.on("close", code => {
				if (code) {
					reject(new Error(`${tool} failed with code ${code}: ${stderr}`));
				} else {
					resolve();
				}
			});
			child.on("error", error => {
				reject(error);
			});
		});
	}

	function parseProgress(text: string): number {
		let percentage: number = null;
		let match: RegExpExecArray;
		const pattern = /(\d+(?:\.\d+)?)\s*%/g;
		while (match = pattern.exec(text)) {
			percentage = parseFloat(match[1]);
		}
		if (percentage == null) {
			return null;
		}
		return Math.max(0, Math.min(100, percentage));
	}

	// the release archive keeps its models in a nested folder, while a manual
	// install may place the files directly in the configured directory
	function getModelsPath(params: ImageSRParams): string {
		if (params.modelsPath == null) {
			return null;
		}
		if (hasModelFiles(params.modelsPath)) {
			return params.modelsPath;
		}
		const nestedPath = NodeUtil.getPath(params.modelsPath, "models");
		if (hasModelFiles(nestedPath)) {
			return nestedPath;
		}
		return params.modelsPath;
	}

	function hasModelFiles(path: string): boolean {
		try {
			for (const name of NodeUtil.fs.readdirSync(path)) {
				if (name.endsWith(".param")) {
					return true;
				}
			}
		} catch {
			// The models directory may be missing
		}
		return false;
	}
}