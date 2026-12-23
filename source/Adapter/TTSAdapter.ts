interface TTSSettings {
	enabled: boolean;
	APIType: string;
	APIHost: string;
	APIKey: string;
	model: string;
	voice: string;
}

interface TTSAdapter {
	createSpeechRequestBody?(params: TTSSettings, input: string, format: string): any;
	processSpeechResponse?(params: TTSSettings, format: string, response: any, sink: (data: Uint8Array) => void): Promise<void>;
	synthesize?(params: TTSSettings, input: string, format: string, sink: (data: Uint8Array) => void, signal?: AbortSignal): Promise<void>;
}
