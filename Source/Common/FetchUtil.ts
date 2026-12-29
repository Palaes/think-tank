/// <reference path="./StreamUtil.ts" />

namespace FetchUtil {
	export interface Handler {
		controller?: AbortController;
		checkAbort?: () => boolean;
		onChunk?: (chunk: string) => string;
		onError?: (error: Error) => string;
	};

	export function checkAbort(handler: Handler): void {
		if (handler.controller) {
			if (handler.checkAbort) {
				if (handler.checkAbort()) {
					handler.controller.abort();
				}
			}
		}
	}

	export async function fetchText(url: string, method: string, headers: any, body: any): Promise<string> {
		const request: RequestInit = { method };
		if (headers) {
			request.headers = headers;
		}
		if (typeof body == "string") {
			request.body = body;
		} else if (body) {
			request.body = JSON.stringify(body);
		}
		const response = await fetch(url, request);
		if (response.body) {
			return StreamUtil.decode(StreamUtil.asIterable(response.body));
		}
		return "";
	}

	export async function fetchData(url: string, method: string, headers: any, body: any): Promise<any> {
		return JSON.parse(await fetchText(url, method, headers, body));
	}

	export async function fetchByChunk(url: string, method: string, headers: any, body: any, handler: Handler): Promise<string> {
		const request: RequestInit = { method };
		if (handler.controller) {
			request.signal = handler.controller.signal;
		}
		if (headers) {
			request.headers = headers;
		}
		if (typeof body == "string") {
			request.body = body;
		} else if (body) {
			request.body = JSON.stringify(body);
		}
		const response = await fetch(url, request);
		if (response.body) {
			const iterable = StreamUtil.byChunk(StreamUtil.asIterable(response.body));
			return StreamUtil.process(iterable, handler);
		}
		return "";
	}

	export async function fetchByLine(url: string, method: string, headers: any, body: any, handler: Handler): Promise<string> {
		const request: RequestInit = { method };
		if (handler.controller) {
			request.signal = handler.controller.signal;
		}
		if (headers) {
			request.headers = headers;
		}
		if (typeof body == "string") {
			request.body = body;
		} else if (body) {
			request.body = JSON.stringify(body);
		}
		const response = await fetch(url, request);
		if (response.body) {
			const iterable = StreamUtil.trimChunks(StreamUtil.byLine(StreamUtil.asIterable(response.body)));
			return StreamUtil.process(iterable, handler);
		}
		return "";
	}
}