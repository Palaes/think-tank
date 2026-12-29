/// <reference path="../../Common/NodeUtil.ts" />

// Images that need another size are handed to the first known scaler the
// machine carries, nothing is stored and nothing is asked from the user.

namespace ThumbnailUtil {
	export const size = 768;

	let command: string = null;
	let resizeCommand: string = null;

	export async function detectCommand(): Promise<void> {
		if (await NodeUtil.executeProcess("sips", [ "--help" ], "")) {
			command = `sips -Z ${size} -s format jpeg {{input}} --out {{output}}`;
			resizeCommand = `sips -z {{height}} {{width}} {{input}} --out {{output}}`;
		} else if (await NodeUtil.executeProcess("ffmpeg", [ "-version" ], "")) {
			command = `ffmpeg -y -i {{input}} -vf scale=${size}:${size}:force_original_aspect_ratio=decrease {{output}}`;
			resizeCommand = `ffmpeg -y -i {{input}} -vf scale={{width}}:{{height}} {{output}}`;
		} else if (await NodeUtil.executeProcess("magick", [ "-version" ], "")) {
			command = `magick {{input}} -resize ${size}x${size} {{output}}`;
			resizeCommand = `magick {{input}} -resize {{width}}x{{height}}! {{output}}`;
		}
	}

	export async function convertImage(inputPath: string, outputPath: string): Promise<void> {
		if (command == null) {
			return;
		}
		await runCommand(command, inputPath, outputPath, null, null);
	}

	export async function resizeImage(inputPath: string, outputPath: string, width: number, height: number): Promise<void> {
		if (resizeCommand == null) {
			return;
		}
		await runCommand(resizeCommand, inputPath, outputPath, width, height);
	}

	function runCommand(template: string, inputPath: string, outputPath: string, width: number, height: number): Promise<string> {
		const args = [];
		for (const part of template.split(" ")) {
			let arg = part
				.replace("{{input}}", inputPath)
				.replace("{{output}}", outputPath);
			if (width != null) {
				arg = arg.replace("{{width}}", `${width}`);
			}
			if (height != null) {
				arg = arg.replace("{{height}}", `${height}`);
			}
			args.push(arg);
		}
		return NodeUtil.executeProcess(args[0], args.slice(1), "");
	}
}
