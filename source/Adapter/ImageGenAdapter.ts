/// <reference path="../Common/Globals.ts" />

interface ImageGenLoRA {
	file: string;
	weight: number;
}

interface ImageGenControl {
	file: string;
	weight: number;
	start: number;
	end: number;
}

type ImageInputMode = "raw" | "path";

interface ImageGenParams {
	APIType: string;
	APIHost: string;
	APIKey: string;
	inputMode?: ImageInputMode;
	inputImage?: string;
	modelsFolder?: string;
	positivePrompt?: string;
	negativePrompt?: string;
	seed?: number;
	seedMode?: string;
	model?: string;
	refinerModel?: string;
	refinerStart?: number;
	loras?: ImageGenLoRA[];
	controls?: ImageGenControl[];
	sampler?: string;
	steps?: number;
	cfg?: number;
	shift?: number;
	sss?: number;
	strength?: number;
	width?: number;
	height?: number;
	hiRes?: boolean;
	hiResWidth?: number;
	hiResHeight?: number;
	hiResStrength?: number;
	tiled?: boolean;
	tileSize?: number;
	tileOverlap?: number;
	customSizeEmbed?: boolean;
	originalWidth?: number;
	originalHeight?: number;
	targetWidth?: number;
	targetHeight?: number;
	negativeWidth?: number;
	negativeHeight?: number;
}

// TODO: Improve this.
interface ImageGenAdapter {
	convertTo(params: ImageGenParams): any;
	convertFrom(data: any): ImageGenParams;
	parse(data: string): any;
	generate(data: any, outputPath: string, onProgress?: StringCallback, signal?: AbortSignal): Promise<string>;
}
