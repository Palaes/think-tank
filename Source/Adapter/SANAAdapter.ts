/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="./ImageGenAdapter.ts" />

interface SANAImageGenParams {
	APITool?: string;
	prompt?: string;
	model?: string;
	width?: number;
	height?: number;
	steps?: number;
	guidanceScale?: number;
	seed?: number;
}

namespace SANAAdapter {
	const defaultScript = "/Volumes/data/Code-Palaes/OTHER/SANA/SANA.py";

	export function convertTo(params: ImageGenParams): SANAImageGenParams {
		return {
			APITool: params.APITool,
			prompt: params.positivePrompt,
			model: params.model || "base",
			width: params.width,
			height: params.height,
			steps: params.steps,
			guidanceScale: params.cfg,
			seed: params.seed
		};
	}

	export function convertFrom(data: SANAImageGenParams): ImageGenParams {
		return {
			APIType: "",
			APIHost: "",
			APITool: data.APITool ?? "",
			positivePrompt: data.prompt ?? "",
			model: data.model,
			width: data.width,
			height: data.height,
			steps: data.steps,
			cfg: data.guidanceScale,
			seed: data.seed,
			batchCount: 1
		};
	}

	export function parse(data: string): SANAImageGenParams {
		try {
			return JSON.parse(data);
		} catch {
			return null;
		}
	}

	export async function generate(data: SANAImageGenParams, outputPath: string, signal: AbortSignal, onProgress?: ProgressHandler): Promise<string[]> {
		if (!data.prompt) {
			throw new Error("SANA prompt is missing");
		}
		if (signal && signal.aborted) {
			throw new Error("Generation aborted");
		}
		const script = resolveScript(data.APITool);
		const python = resolvePython(script);
		const env = createEnv(script);
		const args = [
			script,
			"--prompt", data.prompt,
			"--model", data.model || "base",
			"--width", String(data.width ?? 1024),
			"--height", String(data.height ?? 1024),
			"--steps", String(data.steps ?? 20),
			"--guidance-scale", String(data.guidanceScale ?? 4.5),
			"--seed", String(data.seed ?? 42),
			"--output", outputPath
		];
		if (process.platform == "darwin") {
			args.push("--device", "mps");
		}
		if (onProgress) {
			onProgress(0);
		}
		await spawn(python, args, script, env, signal);
		if (NodeUtil.fs.existsSync(outputPath) == false) {
			throw new Error(`SANA output file not found: ${outputPath}`);
		}
		if (onProgress) {
			onProgress(100);
		}
		const buffer = NodeUtil.readFileSync(outputPath);
		return [ buffer.toString("base64") ];
	}

	function resolveScript(tool: string): string {
		if (tool && tool.endsWith(".py") && NodeUtil.fs.existsSync(tool)) {
			return tool;
		}
		return defaultScript;
	}

	function resolvePython(script: string): string {
		const candidate = NodeUtil.getPath(NodeUtil.path.dirname(script), ".venv", "bin", "python");
		if (NodeUtil.fs.existsSync(candidate)) {
			return candidate;
		}
		return "python3";
	}

	function createEnv(script: string): any {
		const basePath = NodeUtil.path.dirname(script);
		for (const name of [ "hf", ".hf" ]) {
			const hfPath = NodeUtil.getPath(basePath, name);
			if (NodeUtil.fs.existsSync(hfPath)) {
				return { ...process.env, HF_HOME: hfPath };
			}
		}
		return process.env;
	}

	function spawn(command: string, args: string[], script: string, env: any, signal?: AbortSignal): Promise<string> {
		const child = NodeUtil.process.spawn(command, args, { cwd: NodeUtil.path.dirname(script), env });
		return new Promise((resolve, reject) => {
			let stdout = "";
			let stderr = "";
			const abortCallback = () => child.kill();
			if (signal) {
				signal.addEventListener("abort", abortCallback);
			}
			child.stdout.on("data", data => {
				const text = data.toString();
				stdout += text;
				process.stdout.write(text);
			});
			child.stderr.on("data", data => {
				const text = data.toString();
				stderr += text;
				process.stderr.write(text);
			});
			child.on("close", code => {
				if (signal) {
					signal.removeEventListener("abort", abortCallback);
				}
				if (signal && signal.aborted) {
					reject(new Error("Generation aborted"));
				} else if (code) {
					reject(new Error(`SANA failed with code ${code}: ${stderr}`));
				} else {
					resolve(stdout);
				}
			});
			child.on("error", error => {
				if (signal) {
					signal.removeEventListener("abort", abortCallback);
				}
				reject(error);
			});
		});
	}
}
