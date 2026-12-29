/// <reference path="../../Common/NodeUtil.ts" />
/// <reference path="../../Common/FileUtil.ts" />
/// <reference path="../../Common/SettingsUtil.ts" />
/// <reference path="../../Common/FetchUtil.ts" />

/// <reference path="../../Adapter/ImageGenService.ts" />

/// <reference path="../Server/AgoraStreamer.ts" />
/// <reference path="../Server/ChatUtil.ts" />
/// <reference path="../Server/ContextUtil.ts" />
/// <reference path="../Server/ParamsUtil.ts" />
/// <reference path="../Server/ProcessUtil.ts" />

/// <reference path="../Server/LibraryUtil.ts" />

interface PrismsTaskState {
	ID: number;
	status: string;
	seconds: number;
	percentage: number;
}

namespace ImageGenUtil {
	const drawThingsModels = SettingsUtil.getLocation("/ThinkTank/Prisms/Models/DrawThings");

	const imageGenerateDefaults = {
		model: "z_image_turbo_1.0_q6p.ckpt",
		steps: 5,
		width: 1152,
		height: 768,
		sampler: "UniPC Trailing",
		cfg: 1,
		shift: 3,
		sss: 0.3
	};

	const prismsGenerateDefaults = {
		positivePrompt: "",
		negativePrompt: "",
		model: "z_image_turbo_1.0_q6p.ckpt",
		refinerModel: null,
		refinerStart: 0.5,
		loras: [],
		controls: [],
		sampler: "UniPC Trailing",
		steps: 5,
		CFG: 1,
		shift: 3,
		SSS: 0.3,
		strength: 1,
		fixColors: false,
		fixContrast: false,
		fixRadius: 1,
		width: 1152,
		height: 768,
		hiRes: false,
		hiResWidth: 1152,
		hiResHeight: 768,
		hiResStrength: 0.5,
		tiling: false,
		tilingSize: 768,
		tilingOverlap: 256,
		customSizeEmbed: false,
		originalWidth: 1152,
		originalHeight: 768,
		targetWidth: 1152,
		targetHeight: 768,
		negativeWidth: 1152,
		negativeHeight: 768
	};

	export async function generateAction(params: CombinedParams, entry: ContextEntry, args: string): Promise<ContextEntry> {
		const { values, prompt } = parseGenerateArgs(args);
		if (prompt == "") {
			return reportEntry("image-generate", "prompt missing");
		}
		const model = values.model || imageGenerateDefaults.model;
		const steps = parseInt(values.steps) || imageGenerateDefaults.steps;
		const width = parseInt(values.width) || imageGenerateDefaults.width;
		const height = parseInt(values.height) || imageGenerateDefaults.height;
		const outputPath = NodeUtil.getPath(NodeUtil.os.tmpdir(), `image-generate-${Date.now()}-${Math.floor(Math.random() * 100000)}.png`);
		params.handler.streamInfo("Generating image:");
		let images: string[];
		try {
			images = await ImageGenService.generate({
				...ImageGenService.defaults,
				APITool: "draw-things-cli",
				modelsFolder: drawThingsModels,
				positivePrompt: prompt,
				model,
				steps,
				width,
				height,
				sampler: imageGenerateDefaults.sampler,
				cfg: imageGenerateDefaults.cfg,
				shift: imageGenerateDefaults.shift,
				sss: imageGenerateDefaults.sss,
				strength: 1
			}, outputPath);
		} catch (error) {
			console.warn(error);
			images = [];
		}
		await removeTemporaryImage(outputPath);
		if (images.length == 0) {
			return reportEntry("image-generate", "generation failed");
		}
		return catalogImage(images[0], prompt);
	}

	export async function prismsGenerateAction(params: CombinedParams, entry: ContextEntry, args: string): Promise<ContextEntry> {
		const firstLine = (entry.content ?? "").split("\n")[0].trim();
		if (firstLine.match(/^@prisms-generate(?:[\t ]|$)/) == null) {
			return reportEntry("prisms-generate", "@prisms-generate works only on the first line of a message");
		}
		const parts = (args ?? "").trim().split(/\s+/);
		const project = parts[0];
		if (project == "") {
			return reportEntry("prisms-generate", "project name missing");
		}
		const lines = (entry.content ?? "").split("\n");
		const combinedPrompt = [ parts.slice(1).join(" "), ...lines.slice(1) ].join("\n").trim();
		if (combinedPrompt == "") {
			return reportEntry("prisms-generate", "prompt missing");
		}
		const baseURL = getPrismsBaseURL(params.image);
		try {
			const result = await FetchUtil.fetchData(`${baseURL}/api/generate`, "POST", CTJSON, {
				project,
				taskData: { ...prismsGenerateDefaults },
				combinedPrompt,
				sources: [],
				batchCount: 1
			});
			const entries = result?.entries ?? [];
			if (entries.length == 0) {
				return reportEntry("prisms-generate", "generation not queued");
			}
			const ID = entries[0].ID;
			startPrismsPolling(params.chatID, baseURL, project, ID);
			return reportEntry("prisms-generate", `queued generating ${ID} in ${project}`);
		} catch (error) {
			console.warn(error);
			return reportEntry("prisms-generate", "prisms server unavailable");
		}
	}

	export async function prismsCheckAction(params: CombinedParams, entry: ContextEntry, args: string): Promise<ContextEntry> {
		const parts = (args ?? "").trim().split(/\s+/);
		const project = parts[0];
		const ID = parseInt(parts[1]);
		if (project == "" || isNaN(ID)) {
			return reportEntry("prisms-check", "project name or image id missing");
		}
		const baseURL = getPrismsBaseURL(params.image);
		try {
			const state = await readPrismsState(baseURL, project, ID);
			return reportEntry("prisms-check", formatPrismsState(state));
		} catch (error) {
			console.warn(error);
			return reportEntry("prisms-check", "error");
		}
	}

	function parseGenerateArgs(args: string): { values: Dict<string>, prompt: string } {
		const values: Dict<string> = {};
		let rest = (args ?? "").trim();
		while (true) {
			const match = rest.match(/^\[?([A-Za-z]+)=([^\s\]]+)\]?[\t ]*/);
			if (match == null) {
				break;
			}
			values[match[1]] = match[2];
			rest = rest.slice(match[0].length);
		}
		return { values, prompt: rest.trim() };
	}

	function getPrismsBaseURL(settings: ImageSettings): string {
		const host = settings?.prismsHost || "127.0.0.1";
		const port = Number(settings?.prismsPort) || agoraPort + 1;
		return `http://${host}:${port}`;
	}

	async function readPrismsState(baseURL: string, project: string, ID: number): Promise<PrismsTaskState> {
		const result = await FetchUtil.fetchData(`${baseURL}/api/get-task-states`, "POST", CTJSON, { project, IDs: [ ID ]});
		return result?.[0] ?? null;
	}

	function formatPrismsState(state: PrismsTaskState): string {
		if (state == null) {
			return "error";
		}
		if (state.status == "pending") {
			return "waiting";
		}
		if (state.status == "ongoing") {
			return `${(state.seconds ?? 0).toFixed(0)} seconds – ${(state.percentage ?? 0).toFixed(0)} %`;
		}
		if (state.status == "done") {
			return "done";
		}
		return "error";
	}

	function startPrismsPolling(chatID: string, baseURL: string, project: string, ID: number): void {
		pollPrismsGeneration(chatID, baseURL, project, ID).catch(error => console.warn(error));
	}

	async function pollPrismsGeneration(chatID: string, baseURL: string, project: string, ID: number): Promise<void> {
		while (true) {
			await waitForPoll(1000);
			const state = await readPrismsState(baseURL, project, ID).catch(() => null);
			if (state == null || state.status == "error") {
				await deliverPrismsMessage(chatID, `image ${ID} error in ${project}`);
				return;
			}
			if (state.status == "done") {
				const delivered = await deliverPrismsImage(chatID, baseURL, project, ID);
				if (delivered == false) {
					await deliverPrismsMessage(chatID, `image ${ID} error in ${project}`);
				}
				return;
			}
		}
	}

	async function deliverPrismsImage(chatID: string, baseURL: string, project: string, ID: number): Promise<boolean> {
		let entry: any;
		let data: string;
		try {
			entry = await readPrismsEntry(baseURL, project, ID);
			if (entry == null || entry.imageName == null) {
				return false;
			}
			data = await readPrismsImage(baseURL, project, entry.imageName);
		} catch (error) {
			console.warn(error);
			return false;
		}
		const description = entry.taskData?.prompt ?? "";
		const imageEntry = await catalogImage(data, description);
		const messageEntry: ContextEntry = { type: "message", time: Date.now(), role: "env", name: "prisms-generate", content: `image ${ID} done in ${project}` };
		const lock = await FileUtil.lock(chatID);
		try {
			const handler = new AgoraStreamer(`${chatID}.prisms`, null);
			try {
				const params = await ParamsUtil.getCombinedParams(chatID, handler);
				await ContextUtil.editActive(chatID, Infinity, [ messageEntry, imageEntry ]);
				await ChatUtil.editChatSettings(chatID, { updated: messageEntry.time });
				await ProcessUtil.replyMessage(params);
			} finally {
				AgoraStreamer.end(`${chatID}.prisms`);
			}
		} finally {
			lock.release();
		}
		return true;
	}

	async function deliverPrismsMessage(chatID: string, content: string): Promise<void> {
		const lock = await FileUtil.lock(chatID);
		try {
			const handler = new AgoraStreamer(`${chatID}.prisms`, null);
			try {
				const params = await ParamsUtil.getCombinedParams(chatID, handler);
				await ProcessUtil.sendMessage(params, "env", "prisms-generate", content, [], []);
			} finally {
				AgoraStreamer.end(`${chatID}.prisms`);
			}
		} finally {
			lock.release();
		}
	}

	async function readPrismsEntry(baseURL: string, project: string, ID: number): Promise<any> {
		const history = await FetchUtil.fetchData(`${baseURL}/api/get-history`, "POST", CTJSON, { project });
		for (const entry of history ?? []) {
			if (entry.ID == ID) {
				return entry;
			}
		}
		return null;
	}

	async function readPrismsImage(baseURL: string, project: string, imageName: string): Promise<string> {
		const fileName = (imageName ?? "").split("?")[0];
		const response = await fetch(`${baseURL}/ui/results/${encodeURIComponent(project)}/${encodeURIComponent(fileName)}`);
		if (response.ok == false) {
			throw new Error(`unable to read prisms image ${fileName}`);
		}
		const buffer = Buffer.from(await response.arrayBuffer());
		return buffer.toString("base64");
	}

	async function catalogImage(data: string, description: string): Promise<ContextEntry> {
		const ext = ImageWorkshop.detectExt(data);
		const parts = await LibraryUtil.nextParts(ImageWorkshop.cataloguePath);
		const name = `${parts.year}-${parts.month}-${parts.day}-${parts.padded}`;
		await ImageWorkshop.saveImage(name, ext, data);
		await LibraryUtil.setEntry<ImageCatalogueEntry>(ImageWorkshop.cataloguePath, name, { time: parts.time, ext, title: "", short: description, long: description });
		return { type: "image", time: Date.now(), name: `${name}.original.${ext}`, content: description };
	}

	function waitForPoll(milliseconds: number): Promise<void> {
		return new Promise(resolve => setTimeout(resolve, milliseconds));
	}

	async function removeTemporaryImage(path: string): Promise<void> {
		try {
			await NodeUtil.remove(path, { force: true });
		} catch {
			// the temporary image may already be gone
		}
	}

	function reportEntry(name: string, content: string): ContextEntry {
		return { type: "message", time: Date.now(), role: "env", name, content };
	}
}
