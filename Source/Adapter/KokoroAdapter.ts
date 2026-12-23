/// <reference path="../Common/NodeUtil.ts" />
/// <reference path="./TTSAdapter.ts" />

namespace KokoroAdapter {
	const defaultScript = "/Volumes/data/Code-Palaes/OTHER/Kokoro/Kokoro.py";
	const defaultVoice = "af_heart";
	const defaultLang = "a";

	export async function synthesize(params: TTSSettings, input: string, format: string, sink: (data: Uint8Array) => void, signal?: AbortSignal): Promise<void> {
		if (signal && signal.aborted) {
			throw new Error("Speech aborted");
		}
		const script = resolveScript(params.APIHost);
		const python = resolvePython(script);
		const env = createEnv(script);
		const directory = NodeUtil.getPath(NodeUtil.os.tmpdir(), `kokoro-${Date.now()}-${Math.floor(Math.random() * 1000000)}`);
		NodeUtil.makeDirSync(directory, { recursive: true });
		try {
			const voice = params.voice || defaultVoice;
			const lang = resolveLang(params.model);
			const args = [ script, "-", "--voice", voice, "--lang", lang, "--out", directory ];
			await spawn(python, args, input, script, env, signal);
			const paths = readChunkPaths(directory);
			if (paths.length == 0) {
				throw new Error("Kokoro returned no audio");
			}
			const buffers = paths.map(path => NodeUtil.readFileSync(path));
			if (format == "wav") {
				sink(combineWav(buffers));
			} else {
				for (const buffer of buffers) {
					const data = findWavData(buffer);
					if (data) {
						sink(buffer.subarray(data.offset, data.offset + data.size));
					}
				}
			}
		} finally {
			try {
				NodeUtil.removeSync(directory, { recursive: true, force: true });
			} catch {
				// the temporary directory may already be gone
			}
		}
	}

	function resolveScript(tool: string): string {
		if (tool && NodeUtil.fs.existsSync(tool)) {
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
		for (const name of [ ".hf", "hf" ]) {
			const hfPath = NodeUtil.getPath(basePath, name);
			if (NodeUtil.fs.existsSync(hfPath)) {
				return { ...process.env, HF_HOME: hfPath };
			}
		}
		return process.env;
	}

	function resolveLang(model: string): string {
		if (model && /^[a-z]$/.test(model)) {
			return model;
		}
		return defaultLang;
	}

	function spawn(command: string, args: string[], input: string, script: string, env: any, signal?: AbortSignal): Promise<string> {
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
					reject(new Error("Speech aborted"));
				} else if (code) {
					reject(new Error(`Kokoro failed with code ${code}: ${stderr}`));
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
			child.stdin.on("error", () => {
				// the process may close stdin before the write finishes
			});
			child.stdin.end(input);
		});
	}

	function readChunkPaths(directory: string): string[] {
		const names = NodeUtil.readDirSync(directory);
		const result = [];
		for (const name of names) {
			if (/^chunk_\d+\.wav$/.test(name)) {
				result.push(name);
			}
		}
		result.sort();
		return result.map(name => NodeUtil.getPath(directory, name));
	}

	function findWavData(buffer: any): { offset: number, size: number } {
		if (buffer.length < 12 || buffer.toString("ascii", 0, 4) != "RIFF") {
			return null;
		}
		let offset = 12;
		while (offset + 8 <= buffer.length) {
			const id = buffer.toString("ascii", offset, offset + 4);
			const size = buffer.readUInt32LE(offset + 4);
			if (id == "data") {
				return { offset: offset + 8, size: Math.min(size, buffer.length - offset - 8) };
			}
			offset += 8 + size + size % 2;
		}
		return null;
	}

	function combineWav(buffers: any[]): any {
		if (buffers.length == 1) {
			return buffers[0];
		}
		const first = buffers[0];
		const info = findWavData(first);
		if (info == null) {
			return first;
		}
		const chunks = [];
		let total = 0;
		for (const buffer of buffers) {
			const data = findWavData(buffer);
			if (data) {
				const chunk = buffer.subarray(data.offset, data.offset + data.size);
				chunks.push(chunk);
				total += chunk.length;
			}
		}
		const header = Buffer.from(first.subarray(0, info.offset));
		header.writeUInt32LE(header.length - 8 + total, 4);
		header.writeUInt32LE(total, info.offset - 4);
		return Buffer.concat([ header, ...chunks ]);
	}
}
