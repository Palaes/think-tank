/// <reference path="./StreamUtil.ts" />

declare const require: any;
declare const process: any;
declare const Buffer: any;

namespace NodeUtil {
	export const os = require("os");

	export const path = require("path");

	export function getPath(...segments: string[]) {
		return path.join(...segments);
	}

	export const fs = require("fs");

	export async function access(path: string) {
		return fs.promises.access(path);
	}

	export async function readDir(path: string) {
		return fs.promises.readdir(path);
	}

	export async function makeDir(path: string, options?: any) {
		return fs.promises.mkdir(path, { recursive: true, ...options });
	}

	export async function readFile(path: string, encoding?: string) {
		return fs.promises.readFile(path, encoding);
	}

	// TODO: Is this the right place to ensure enclosing folder?
	export async function writeFile(destination: string, content: any, encoding?: string) {
		const dir = path.dirname(destination);
		await fs.promises.mkdir(dir, { recursive: true });
		return fs.promises.writeFile(destination, content, encoding);
	}

	// TODO: Is this the right place to ensure enclosing folder?
	export async function appendFile(destination: string, content: string, encoding?: string) {
		const dir = path.dirname(destination);
		await fs.promises.mkdir(dir, { recursive: true });
		return fs.promises.appendFile(destination, content, encoding);
	}

	export async function copy(source: string, destination: string, options?: any) {
		const dir = path.dirname(destination);
		await fs.promises.mkdir(dir, { recursive: true });
		return fs.promises.cp(source, destination, { force: false, errorOnExist: true, recursive: true, ...options });
	}

	export async function rename(source: string, destination: string) {
		const dir = path.dirname(destination);
		await fs.promises.mkdir(dir, { recursive: true });
		return fs.promises.rename(source, destination);
	}

	export async function remove(path: string, options?: any) {
		return fs.promises.rm(path, { recursive: true, ...options });
	}

	export const http = require("http");

	export const zlib = require("zlib");

	export const process = require("child_process");

	export async function executeProcess(command: string, args: string[], input: string): Promise<string> {
		const child = NodeUtil.process.spawn(command, args);
		let result = "";
		child.stdout.on("data", data => {
			result += data.toString();
		});
		child.stderr.on("data", data => {
			console.warn(data.toString());
		});
		child.stdin.on("error", error => {
			// may close before write finishes
		});
		return new Promise<string>(resolve => {
			child.on("close", code => {
				if (code) {
					console.warn(`${command} ended with code ${code}`);
					resolve(null);
				} else {
					resolve(result);
				}
			});
			child.on("error", error => {
				console.warn(error);
				resolve(null);
			});
			child.stdin.end(input);
		});
	}

	export async function streamProcess(command: string, args: string[], input: string, outCallback?: StringCallback, errCallback?: StringCallback, signal?: AbortSignal): Promise<number> {
		const child = NodeUtil.process.spawn(command, args);
		const abortCallback = event => {
			child.kill();
		};
		if (signal) {
			signal.addEventListener("abort", abortCallback);
		}
		child.stdin.on("error", error => {
			// may close before write finishes
		});
		const closed = new Promise<number>(resolve => {
			child.on("close", code => {
				resolve(code);
			});
			child.on("error", error => {
				console.warn(error);
				resolve(null);
			});
		});
		try {
			child.stdin.end(input);
			if (outCallback) {
				for await (const line of StreamUtil.byLine(child.stdout)) {
					outCallback(line);
				}
			}
			if (errCallback) {
				for await (const line of StreamUtil.byLine(child.stderr)) {
					errCallback(line);
				}
			}
			return await closed;
		} finally {
			if (signal) {
				signal.removeEventListener("abort", abortCallback);
			}
		}
	}
}