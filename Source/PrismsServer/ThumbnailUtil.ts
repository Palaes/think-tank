/// <reference path="../Common/NodeUtil.ts" />

// The scaled copy the gallery shows, taken from the image workshop detection:
// whichever of the known scalers the machine carries is used, nothing is stored
// and nothing is asked from the user.

namespace ThumbnailUtil {
	export const size = 768;

	let command: string = null;

	export async function detectCommand(): Promise<void> {
		if (await NodeUtil.executeProcess("sips", "", "--help")) {
			command = `sips -Z ${size} -s format jpeg {{input}} --out {{output}}`;
		} else if (await NodeUtil.executeProcess("ffmpeg", "", "-version")) {
			command = `ffmpeg -y -i {{input}} -vf scale=${size}:${size}:force_original_aspect_ratio=decrease {{output}}`;
		} else if (await NodeUtil.executeProcess("magick", "", "-version")) {
			command = `magick {{input}} -resize ${size}x${size} {{output}}`;
		}
	}

	export async function convertImage(inputPath: string, outputPath: string): Promise<void> {
		if (command == null) {
			return;
		}
		const args = [];
		for (const part of command.split(" ")) {
			args.push(part
				.replace("{{input}}", inputPath)
				.replace("{{output}}", outputPath));
		}
		await NodeUtil.executeProcess(args[0], "", ...args.slice(1));
	}
}
