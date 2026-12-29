/// <reference path="../Common/Globals.ts" />

interface ImageSRParams {
	APIType: string;
	APIHost: string;
	APIKey?: string;
	modelsFolder: string;
	model?: string;
}

interface ImageSRAdapter {
	listModels(params: ImageSRParams): Promise<string[]>;
	upscale(params: ImageSRParams, inputPath: string, outputPath: string, onProgress?: StringCallback, signal?: AbortSignal): Promise<string>;
}
