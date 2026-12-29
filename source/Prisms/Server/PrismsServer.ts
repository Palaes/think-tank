/// <reference path="../../Common/NodeUtil.ts" />
/// <reference path="../../Common/FileUtil.ts" />
/// <reference path="../../Common/ServerUtil.ts" />
/// <reference path="../Library/ImageMetadata.ts" />
/// <reference path="../Library/GenMetadata.ts" />
/// <reference path="../Library/PNGCodec.ts" />
/// <reference path="../Library/ColorFix.ts" />
/// <reference path="../../Adapter/ImageGenService.ts" />
/// <reference path="../../Adapter/ImageSRService.ts" />
/// <reference path="../../Adapter/DTHTTPAdapter.ts" />
/// <reference path="../../Parser/STDPreprocessor.ts" />
/// <reference path="../WebUI/GenParam.ts" />
/// <reference path="../WebUI/ParamUtil.ts" />
/// <reference path="../WebUI/Catalogue.ts" />
/// <reference path="../WebUI/SDCommandEngine.ts" />
/// <reference path="./Types.ts" />
/// <reference path="./Constants.ts" />
/// <reference path="./ThumbnailUtil.ts" />

let serverPort = DEFAULT_SERVER_PORT;
let targetPort = DEFAULT_TARGET_PORT;

for (let i = 0; i < process.argv.length; i++) {
	if (process.argv[i] === '--port' && i + 1 < process.argv.length) {
		serverPort = parseInt(process.argv[i + 1]) || DEFAULT_SERVER_PORT;
	}
	if (process.argv[i] === '--target-port' && i + 1 < process.argv.length) {
		targetPort = parseInt(process.argv[i + 1]) || DEFAULT_TARGET_PORT;
	}
}

const serverPath = `./server`;
const webPath = `./web/prisms`;

const defaultsFilePath = `${serverPath}/${DEFAULTS_FILE}`;
const settingsFilePath = `${resultsPath}/${SETTINGS_FILE}`;

const targetBaseURL = `http://127.0.0.1:${targetPort}`;

async function initialize(): Promise<void> {
	await ThumbnailUtil.detectCommand();

	try {
		NodeUtil.fs.mkdirSync(resultsPath, { recursive: true });
	} catch (e) {
		// Directory may already exist
	}

	if (!NodeUtil.fs.existsSync(settingsFilePath)) {
		try {
			const defaults = NodeUtil.fs.readFileSync(defaultsFilePath, ENCODING);
			NodeUtil.fs.writeFileSync(settingsFilePath, defaults, ENCODING);
		} catch (e) {
			console.error('Failed to initialize settings:', e);
		}
	}
}

function getProjectPath(project: string): string {
	const path = `${resultsPath}/${project}`;
	if (!NodeUtil.fs.existsSync(path)) {
		NodeUtil.fs.mkdirSync(path, { recursive: true });
	}
	return path;
}

function getHistoryFilePath(project: string): string {
	return `${getProjectPath(project)}/${HISTORY_FILE}`;
}

function getQueueFilePath(): string {
	return `${resultsPath}/${QUEUE_FILE}`;
}

function getImageFilePath(project: string, ID: number): string {
	return `${getProjectPath(project)}/${formatImageFileName(ID)}`;
}

function formatImageFileName(ID: number): string {
	return `${formatImageIndex(ID, IMAGE_DIGITS)}${IMAGE_SUFFIX}`;
}

// The gallery thumbnail of an image, named after it.
function getThumbnailFileName(fileName: string): string {
	const dot = fileName.lastIndexOf('.');
	if (dot < 0) {
		return `${fileName}${THUMBNAIL_SUFFIX}`;
	}
	return `${fileName.substring(0, dot)}${THUMBNAIL_SUFFIX}`;
}

function getSourceFilePath(sourceImage: string): string {
	return `${resultsPath}/${sourceImage}`;
}

// The name the entry's image actually has on disk, null while it has none.
function getImageFileName(entry: ServerGenData): string {
	if (entry.imageName) {
		return entry.imageName.split('?')[0];
	}
	return null;
}

// Move the image of one catalogue entry into another project.
// The entry's image name decides what is moved, the ID only decides the new name.
function moveImage(source: string, entry: ServerGenData, target: string, targetID: number): boolean {
	const fileName = getImageFileName(entry);
	if (fileName == null) {
		return false;
	}
	return renameImageFile(source, fileName, target, formatImageFileName(targetID));
}

// The thumbnail travels with its image, a missing one is not an error.
function moveThumbnail(source: string, entry: ServerGenData, target: string, targetID: number): boolean {
	const fileName = getImageFileName(entry);
	if (fileName == null) {
		return false;
	}
	return renameImageFile(source, getThumbnailFileName(fileName), target, getThumbnailFileName(formatImageFileName(targetID)));
}

// Rename one image file, false when the source is missing or the target is taken.
function renameImageFile(fromProject: string, fromName: string, toProject: string, toName: string): boolean {
	const sourcePath = `${getProjectPath(fromProject)}/${fromName}`;
	const targetPath = `${getProjectPath(toProject)}/${toName}`;
	if (!NodeUtil.fs.existsSync(sourcePath)) {
		return false;
	}
	if (NodeUtil.fs.existsSync(targetPath)) {
		return false;
	}
	try {
		NodeUtil.fs.renameSync(sourcePath, targetPath);
	} catch (e) {
		return false;
	}
	return NodeUtil.fs.existsSync(targetPath);
}

function formatImageIndex(index: number, digits: number): string {
	let result = index.toString();
	while (result.length < digits) {
		result = '0' + result;
	}
	return result;
}

function formatImageName(ID: number): string {
	return `${formatImageIndex(ID, IMAGE_DIGITS)}${IMAGE_SUFFIX}?${Math.floor(Math.random() * 100000).toString().padStart(5, '0')}`;
}

function readJSONSync(path: string): any {
	try {
		return JSON.parse(NodeUtil.fs.readFileSync(path, ENCODING));
	} catch {
		console.warn(`unable to read ${path}`);
	}
	return null;
}

function writeJSONSync(path: string, data: any): void {
	writeTextSync(path, JSON.stringify(data, null, "\t"));
}

function writeTextSync(path: string, content: string): void {
	try {
		NodeUtil.fs.writeFileSync(path, content, ENCODING);
	} catch {
		console.error(`unable to write ${path}`);
	}
}

async function listUpscalers(): Promise<string[]> {
	return ImageSRService.listModels({
		APIType: "resrgan",
		APIHost: "",
		APITool: ESRGAN_TOOL,
		modelsPath: ESRGAN_MODELS
	});
}

function readHistory(path: string): ServerGenData[] {
	if (NodeUtil.fs.existsSync(path)) {
		return readJSONSync(path) ?? [];
	}
	return [];
}

function loadHistory(project: string): ServerGenData[] {
	return readHistory(getHistoryFilePath(project));
}

// One entry per line, so the history stays readable and diffable.
function writeHistory(path: string, history: ServerGenData[]): void {
	const lines = [ "[" ];
	for (let i = 0; i < history.length; ++i) {
		const line = "\t" + flattenJSON(history[i]);
		if (i < history.length - 1) {
			lines.push(`${line},`);
		} else {
			lines.push(line);
		}
	}
	lines.push("]");
	writeTextSync(path, lines.join("\n"));
}

// Pretty printed JSON folded back onto a single line.
function flattenJSON(value: any): string {
	const lines = JSON.stringify(value, null, "\t").split("\n");
	return lines.map(line => line.trim()).join(" ");
}

function readQueue(): GenJob[] {
	const path = getQueueFilePath();
	if (NodeUtil.fs.existsSync(path)) {
		return readJSONSync(path) ?? [];
	}
	return [];
}

function findProjects(path: string, prefix: string, result: string[]): void {
	let entries = [];
	try {
		entries = NodeUtil.fs.readdirSync(path, { withFileTypes: true });
	} catch (e) {
		return;
	}
	for (const entry of entries) {
		if (entry.isDirectory()) {
			const childPath = `${path}/${entry.name}`;
			const childPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
			if (NodeUtil.fs.existsSync(`${childPath}/${HISTORY_FILE}`)) {
				result.push(childPrefix);
			}
			findProjects(childPath, childPrefix, result);
		}
	}
}

// The smallest index that neither the catalogue nor the project directory is using.
function getNextID(project: string, history: ServerGenData[]): number {
	const used = new Set<number>();
	for (const entry of history) {
		used.add(entry.ID);
	}
	for (const fileName of readFileNames(project)) {
		const index = parseImageIndex(fileName);
		if (index) {
			used.add(index);
		}
	}
	let result = 1;
	while (used.has(result)) {
		++result;
	}
	return result;
}

function readFileNames(project: string): string[] {
	try {
		return NodeUtil.fs.readdirSync(getProjectPath(project));
	} catch (e) {
		return [];
	}
}

// The index a file name carries, 0 when it carries none.
function parseImageIndex(fileName: string): number {
	if (!fileName.endsWith(IMAGE_SUFFIX)) {
		return 0;
	}
	const match = fileName.match(/^(\d+)\./);
	if (match) {
		return parseInt(match[1]);
	}
	return 0;
}

function findGen(history: ServerGenData[], ID: number): ServerGenData {
	for (const item of history) {
		if (item.ID == ID) {
			return item;
		}
	}
	return null;
}

async function updateGen(project: string, ID: number, patch: Partial<ServerGenData>): Promise<void> {
	const path = getHistoryFilePath(project);
	const lock = await FileUtil.lock(path);
	try {
		const history = readHistory(path);
		const entry = findGen(history, ID);
		if (entry) {
			Object.assign(entry, patch);
			writeHistory(path, history);
		}
	} finally {
		lock.release();
	}
}

async function removeGen(project: string, ID: number): Promise<void> {
	const path = getHistoryFilePath(project);
	const lock = await FileUtil.lock(path);
	try {
		const history = readHistory(path);
		writeHistory(path, history.filter(item => item.ID != ID));
	} finally {
		lock.release();
	}
}

async function appendGens(project: string, taskDatas: TaskData[]): Promise<ServerGenData[]> {
	const path = getHistoryFilePath(project);
	const lock = await FileUtil.lock(path);
	try {
		const history = readHistory(path);
		const result: ServerGenData[] = [];
		for (const taskData of taskDatas) {
			const entry: ServerGenData = { ID: getNextID(project, history), status: 'pending', taskData };
			history.push(entry);
			result.push(entry);
		}
		writeHistory(path, history);
		return result;
	} finally {
		lock.release();
	}
}

async function appendJobs(jobs: GenJob[]): Promise<void> {
	const path = getQueueFilePath();
	const lock = await FileUtil.lock(path);
	try {
		const queue = readQueue();
		queue.push(...jobs);
		writeJSONSync(path, queue);
	} finally {
		lock.release();
	}
}

// Drop every queued job the predicate rejects, under the file lock.
async function removeJobs(keep: (job: GenJob) => boolean): Promise<void> {
	const path = getQueueFilePath();
	const lock = await FileUtil.lock(path);
	try {
		writeJSONSync(path, readQueue().filter(keep));
	} finally {
		lock.release();
	}
}

async function removeJobIDs(project: string, IDs: Set<number>): Promise<void> {
	const path = getQueueFilePath();
	const lock = await FileUtil.lock(path);
	try {
		const queue = readQueue();
		const result: GenJob[] = [];
		for (const job of queue) {
			if (job.project != project) {
				result.push(job);
				continue;
			}
			const remaining = getJobIDs(job).filter(id => IDs.has(id) == false);
			if (remaining.length == 0) {
				continue;
			}
			job.IDs = remaining;
			delete job.ID;
			result.push(job);
		}
		writeJSONSync(path, result);
	} finally {
		lock.release();
	}
}

// Repoint queued jobs from a renamed project.
async function renameJobs(from: string, to: string): Promise<void> {
	const path = getQueueFilePath();
	const lock = await FileUtil.lock(path);
	try {
		const queue = readQueue();
		for (const job of queue) {
			if (job.project == from) {
				job.project = to;
			}
		}
		writeJSONSync(path, queue);
	} finally {
		lock.release();
	}
}

function saveImage(project: string, ID: number, base64Data: string): string {
	const buffer = Buffer.from(base64Data, 'base64');
	const path = getImageFilePath(project, ID);
	NodeUtil.fs.writeFileSync(path, buffer);
	return formatImageName(ID);
}

// The scaled copy the gallery shows instead of the full image.
async function saveThumbnail(project: string, fileName: string): Promise<void> {
	const sourcePath = `${getProjectPath(project)}/${fileName}`;
	if (!NodeUtil.fs.existsSync(sourcePath)) {
		return;
	}
	const thumbnailPath = `${getProjectPath(project)}/${getThumbnailFileName(fileName)}`;
	try {
		await ThumbnailUtil.convertImage(sourcePath, thumbnailPath);
	} catch (error) {
		console.warn(`unable to make the thumbnail of ${sourcePath}`, error);
	}
}

// Remove one file of a project, a missing one is not an error.
function removeProjectFile(project: string, fileName: string): void {
	try {
		NodeUtil.fs.rmSync(`${getProjectPath(project)}/${fileName}`);
	} catch (e) {
		// File may not exist
	}
}

function removeImage(project: string, ID: number): void {
	removeProjectFile(project, formatImageFileName(ID));
	removeProjectFile(project, getThumbnailFileName(formatImageFileName(ID)));
}

// Remove the images a catalogue entry refers to, whatever index it sits at.
function removeEntryImage(project: string, entry: ServerGenData): void {
	const fileName = getImageFileName(entry);
	if (fileName == null) {
		return;
	}
	removeProjectFile(project, fileName);
	removeProjectFile(project, getThumbnailFileName(fileName));
}

// Rewrite the generation metadata stored inside the image of an entry.
function writeImageMetadata(project: string, entry: ServerGenData): void {
	const fileName = getImageFileName(entry);
	if (fileName == null) {
		return;
	}
	const path = `${getProjectPath(project)}/${fileName}`;
	try {
		const data = NodeUtil.fs.readFileSync(path);
		const description = GenMetadata.describeImage(entry.taskData);
		const updated = ImageMetadataUtil.write(data, description, GenMetadata.toJSON(entry.taskData));
		if (updated) {
			NodeUtil.fs.writeFileSync(path, updated);
		}
	} catch (e) {
		console.warn(`unable to write the metadata of ${path}`);
	}
}

function readMetadata(base64Data: string): ExtractedImageMetadata {
	try {
		const buffer = Buffer.from(base64Data, 'base64');
		return ImageMetadataUtil.extract(buffer, data => NodeUtil.zlib.inflateSync(data));
	} catch {
		return {};
	}
}

function extractSeedFromImage(base64Data: string): number | null {
	try {
		const metadata = readMetadata(base64Data);
		if (metadata.seed !== undefined) {
			return metadata.seed;
		}
		const buffer = Buffer.from(base64Data, 'base64');
		const str = buffer.toString('binary');
		const match = str.match(/"seed":\s*(\d+)/);
		if (match) {
			return parseInt(match[1]);
		}
	} catch (e) {
		// Ignore extraction errors
	}
	return null;
}


function getProject(requestData: any): string {
	return requestData?.project || 'main';
}

function readSettings(): any {
	try {
		return JSON.parse(NodeUtil.fs.readFileSync(settingsFilePath, ENCODING));
	} catch (e) {
		try {
			return JSON.parse(NodeUtil.fs.readFileSync(defaultsFilePath, ENCODING));
		} catch (e2) {
			return {};
		}
	}
}

// Flatten the settings categories into the lookup map the command engine uses.
function createCatalogue(name: string, categories: any, CatalogueType: any, deepPath = false): any {
	const map: any = { disabled: null };
	if (categories) {
		for (const categoryName in categories) {
			const category = categories[categoryName];
			for (const key in category) {
				const path = deepPath ? `${categoryName}/${key}` : key;
				map[path.replace(/[\s:+]+/g, '-')] = category[key];
			}
		}
	}
	return new CatalogueType(name, map);
}

function createGenerationEngine(): { engine: SDCommandEngine, preprocessor: STDPreprocessor } {
	const settings = readSettings();
	modelCatalogue = createCatalogue('models', settings.models, CKPTCatalogue);
	loraCatalogue = createCatalogue('LoRAs', settings.LoRAs, CKPTCatalogue);
	controlCatalogue = createCatalogue('controls', settings.controls, CKPTCatalogue);
	samplerCatalogue = createCatalogue('samplers', settings.samplers, SimpleCatalogue);
	presetCatalogue = createCatalogue('preset', settings.presets, SimpleCatalogue, true);
	return { engine: new SDCommandEngine(), preprocessor: new STDPreprocessor() };
}

function substituteSource(input: string, source: TaskSource): string {
	const positive = source ? source.positivePrompt : '';
	const negative = source ? source.negativePrompt : '';
	let result = input.split('{@source-prompt}').join(positive);
	result = result.split('{@source-negative}').join(negative);
	return result;
}

function hasPositiveText(block: string): boolean {
	for (const line of block.split(/\n+/)) {
		const text = line.trim();
		if (text == '' || text.startsWith('/') || text.startsWith('-')) {
			continue;
		}
		return true;
	}
	return false;
}

function splitGenerationBlocks(input: string): string[] {
	const result: string[] = [];
	for (const block of input.split(/\n\s*\n/)) {
		if (block.trim() == '') {
			continue;
		}
		if (hasPositiveText(block) || result.length == 0) {
			result.push(block);
		} else {
			result[result.length - 1] += '\n' + block;
		}
	}
	return result;
}

// The first image of a job keeps the command seed. The rest walk a separate
// seed chain, so batch images cannot collide with the /seed sequence.
function batchSeed(head: number, index: number): number {
	if (index == 0) {
		return head;
	}
	let seed = (head ^ 0x9E3779B9) >>> 0;
	for (let i = 1; i < index; ++i) {
		seed = XSRandom.next(seed);
	}
	return seed;
}

function unrollGeneration(result: GenParam[], engine: SDCommandEngine, preprocessor: STDPreprocessor, taskData: GenParam, input: string, commandSeed: number, batchCount: number): number {
	taskData.seed = commandSeed;
	const tasks: GenParam[] = [];
	engine.init(taskData, submitted => {
		const head = submitted.seed;
		for (let index = 0; index < batchCount; ++index) {
			const task = ParamUtil.duplicateSDGen(submitted);
			task.seed = batchSeed(head, index);
			tasks.push(task);
		}
	});
	for (const block of splitGenerationBlocks(input)) {
		preprocessor.handleBlock(block);
	}
	for (const task of tasks) {
		if (task.sourceImage && NodeUtil.fs.existsSync(getSourceFilePath(task.sourceImage)) == false) {
			console.warn(`source image not found, dropping: ${task.sourceImage}`);
			delete task.sourceImage;
		}
		result.push(task);
	}
	return engine.getSeed();
}

// Expand the selection and the dynamic prompt into the catalogue entries the
// queue will run. Every submitted job becomes batchCount entries.
function unrollGenerations(baseData: GenParam, input: string, sources: TaskSource[], batchCount: number): { tasks: GenParam[], seed: number } {
	const result: GenParam[] = [];
	if (sources.length == 0) {
		sources.push(null);
	}
	const { engine, preprocessor } = createGenerationEngine();
	preprocessor.init(XSRandom.next(baseData.seed), block => engine.handleBlock(block));
	let commandSeed = baseData.seed;
	for (const source of sources) {
		const taskData = ParamUtil.duplicateSDGen(baseData);
		if (source) {
			taskData.sourceImage = source.path;
			engine.matchAspect(taskData, source.width > source.height ? 'horizontal' : 'vertical');
		} else {
			taskData.strength = 1;
		}
		commandSeed = unrollGeneration(result, engine, preprocessor, taskData, substituteSource(input, source), commandSeed, batchCount);
	}
	return { tasks: result, seed: commandSeed };
}

// The server stores the flattened Draw Things parameters plus the job type.
function toServerTask(task: GenParam): TaskData {
	const result: TaskData = { ...ParamUtil.toDTHGen(task) };
	result.sourceImage = task.sourceImage;
	result.type = task.type;
	result.upscaleModel = task.upscaleModel;
	result.upscaleScale = task.upscaleScale;
	result.fixColors = task.fixColors;
	result.fixContrast = task.fixContrast;
	result.fixRadius = task.fixRadius;
	return result;
}

// One history entry and one job per image.
async function enqueueTasks(project: string, tasks: TaskData[]): Promise<ServerGenData[]> {
	for (const task of tasks) {
		normalizeControlRange(task);
		task.batch_count = 1;
	}
	const entries = await appendGens(project, tasks);
	const jobs: GenJob[] = [];
	for (let i = 0; i < entries.length; ++i) {
		jobs.push({ project, IDs: [ entries[i].ID ], taskData: tasks[i] });
	}
	if (jobs.length) {
		await appendJobs(jobs);
	}
	return entries;
}

// Control guidance is a fraction of the sampling range.
function normalizeControlRange(taskData: TaskData): void {
	if (!Array.isArray(taskData.controls)) {
		return;
	}
	for (const control of taskData.controls) {
		if (control.guidance_start != null) {
			const start = Number(control.guidance_start);
			if (Number.isFinite(start)) {
				control.guidance_start = Math.max(0, Math.min(1, start));
			}
		}
		if (control.guidance_end != null) {
			const end = Number(control.guidance_end);
			if (Number.isFinite(end)) {
				control.guidance_end = Math.max(0, Math.min(1, end));
			}
		}
	}
}

// Only one queue runner is active at a time, the flag is per server process.
let queueRunning = false;

// Cancellation hooks for in-flight jobs, keyed by project and ID.
const activeAborts = new Map<string, () => void>();

// The latest percentage an in-flight job reported, keyed by project and ID.
const activeProgress = new Map<string, number>();

function jobKey(project: string, ID: number): string {
	return `${project}/${ID}`;
}

function getJobIDs(job: GenJob): number[] {
	if (job.IDs && job.IDs.length) {
		return job.IDs;
	}
	if (job.ID != null) {
		return [ job.ID ];
	}
	return [];
}

function getGenerationSettings(): { mode: string, modelsFolder: string, tool: string, APIKey: string } {
	const result = { mode: 'CLI', modelsFolder: DRAWTHINGS_MODELS, tool: 'draw-things-cli', APIKey: '' };
	try {
		const content = NodeUtil.fs.readFileSync(settingsFilePath, ENCODING);
		const settings = JSON.parse(content);
		result.mode = settings.generationMode || result.mode;
		result.tool = settings.drawThingsTool || result.tool;
		result.APIKey = settings.stabilityAPIKey || result.APIKey;
	} catch (e) {
		// TODO: Handle error.
	}
	return result;
}

function resolveAPIType(mode: string): string {
	if (mode == 'HTTP') {
		return 'dthttp';
	}
	if (mode == 'CLI') {
		return 'dtcli';
	}
	return mode;
}

function getAPIHost(mode: string, targetBaseURL: string): string {
	if (mode == 'HTTP') {
		return targetBaseURL;
	}
	return null;
}

async function upscaleImage(taskData: TaskData, outputPath: string, onProgress?: ProgressHandler): Promise<string> {
	const params: ImageSRParams = {
		APIType: "resrgan",
		APIHost: "",
		APITool: ESRGAN_TOOL,
		modelsPath: ESRGAN_MODELS,
		model: taskData.upscaleModel
	};
	const result = await ImageSRService.upscale(params, getSourceFilePath(taskData.sourceImage), outputPath, onProgress);
	const scale = Math.floor(Number(taskData.upscaleScale));
	if (scale >= 1) {
		const source = await readPixelImage(getSourceFilePath(taskData.sourceImage));
		const width = source.width * scale;
		const height = source.height * scale;
		const resizedPath = `${outputPath}.resize${IMAGE_SUFFIX}`;
		try {
			await ThumbnailUtil.resizeImage(outputPath, resizedPath, width, height);
			if (NodeUtil.fs.existsSync(resizedPath)) {
				NodeUtil.fs.renameSync(resizedPath, outputPath);
				return Buffer.from(NodeUtil.fs.readFileSync(outputPath)).toString("base64");
			}
		} finally {
			if (NodeUtil.fs.existsSync(resizedPath)) {
				try {
					NodeUtil.fs.rmSync(resizedPath);
				} catch (e) {
					// the scaler may have failed before writing anything
				}
			}
		}
	}
	return result;
}

// The PNG reader only understands PNG. Anything else the system can open is
// handed to sips first, which ships with macOS and needs no install.
async function readPixelImage(path: string): Promise<PixelImage> {
	const inflate = (data: Uint8Array) => NodeUtil.zlib.inflateSync(data);
	try {
		return PNGCodec.decode(NodeUtil.fs.readFileSync(path), inflate);
	} catch (error) {
		const convertedPath = NodeUtil.getPath(NodeUtil.os.tmpdir(), `prisms-convert-${Math.floor(Math.random() * 1000000000)}.png`);
		await NodeUtil.executeProcess("sips", [ "-s", "format", "png", path, "--out", convertedPath ], "");
		try {
			if (NodeUtil.fs.existsSync(convertedPath) == false) {
				throw error;
			}
			return PNGCodec.decode(NodeUtil.fs.readFileSync(convertedPath), inflate);
		} finally {
			try {
				NodeUtil.fs.rmSync(convertedPath);
			} catch (e) {
				// sips may have failed before writing anything
			}
		}
	}
}

// Bring the colour and contrast of the reference image onto a finished image.
async function applyColorFix(reference: string, outputPath: string, options: ColorFixOptions): Promise<void> {
	const target = await readPixelImage(outputPath);
	const source = await readPixelImage(getSourceFilePath(reference));
	const fixed = ColorFix.apply(target, source, options);
	NodeUtil.fs.writeFileSync(outputPath, PNGCodec.encode(fixed, data => NodeUtil.zlib.deflateSync(data)));
}

async function finalizeImage(project: string, ID: number, outputPath: string, imageBase64: string, taskData: TaskData, startTime: number): Promise<Partial<ServerGenData>> {
	if (!NodeUtil.fs.existsSync(outputPath)) {
		throw new Error(`Generated image not found at ${outputPath}`);
	}

	const options: ColorFixOptions = {
		color: taskData.fixColors == true,
		contrast: taskData.fixContrast == true,
		radius: taskData.fixRadius ?? 1
	};
	const reference = taskData.type === 'correct' ? taskData.referenceImage : taskData.sourceImage;
	if (reference && ColorFix.needsFix(options)) {
		try {
			await applyColorFix(reference, outputPath, options);
		} catch (error) {
			if (taskData.type === 'correct') {
				throw error;
			}
			console.warn(`unable to fix the colours of ${outputPath}:`, error);
		}
	}

	await saveThumbnail(project, formatImageFileName(ID));

	const genTime = Date.now() - startTime;
	const resultTaskData: TaskData = { ...taskData };
	const extractedSeed = imageBase64 ? extractSeedFromImage(imageBase64) : null;
	if (extractedSeed !== null) {
		resultTaskData.seed = extractedSeed;
	}

	return { ID, imageName: formatImageName(ID), taskData: resultTaskData, genTime };
}

async function generateSpecialImage(project: string, ID: number, taskData: TaskData, signal?: AbortSignal, onProgress?: ProgressHandler): Promise<Partial<ServerGenData>> {
	const startTime = Date.now();
	const outputPath = getImageFilePath(project, ID);
	let imageBase64: string = null;
	if (taskData.type === 'correct') {
		console.log('Correcting colours...');
		NodeUtil.fs.cpSync(getSourceFilePath(taskData.sourceImage), outputPath);
	} else {
		console.log('Upscaling...');
		imageBase64 = await upscaleImage(taskData, outputPath, onProgress);
	}
	return await finalizeImage(project, ID, outputPath, imageBase64, taskData, startTime);
}

async function generateImage(project: string, ID: number, taskData: TaskData, signal?: AbortSignal, onProgress?: ProgressHandler): Promise<Partial<ServerGenData>[]> {
	const startTime = Date.now();
	// The source image may have been deleted while the job waited in the queue
	if (taskData.sourceImage && NodeUtil.fs.existsSync(getSourceFilePath(taskData.sourceImage)) == false) {
		console.warn(`source image not found, dropping: ${taskData.sourceImage}`);
		delete taskData.sourceImage;
	}
	const settings = getGenerationSettings();
	const outputPath = getImageFilePath(project, ID);
	const params: ImageGenParams = {
		...DTHTTPAdapter.convertFrom(taskData),
		APIType: resolveAPIType(settings.mode),
		APIHost: getAPIHost(settings.mode, targetBaseURL),
		APIKey: settings.APIKey,
		APITool: settings.tool,
		modelsFolder: settings.modelsFolder,
		inputMode: taskData.sourceImage ? 'path' : 'raw',
		inputImage: taskData.sourceImage ? getSourceFilePath(taskData.sourceImage) : null,
		batchCount: 1
	};
	console.log(`Generating via ${params.APIType}...`);
	const images = await ImageGenService.generate(params, outputPath, signal, onProgress) ?? [];
	if (images.length == 0 || signal?.aborted) {
		return [];
	}
	await NodeUtil.writeFile(outputPath, Buffer.from(images[0], "base64"));
	return [ await finalizeImage(project, ID, outputPath, images[0], taskData, startTime) ];
}

async function generateImages(project: string, IDs: number[], taskData: TaskData, signal?: AbortSignal, onProgress?: ProgressHandler): Promise<Partial<ServerGenData>[]> {
	if (taskData.type === 'correct' || taskData.type === 'upscale') {
		const result: Partial<ServerGenData>[] = [];
		for (const ID of IDs) {
			result.push(await generateSpecialImage(project, ID, taskData, signal, onProgress));
		}
		return result;
	}
	return await generateImage(project, IDs[0], taskData, signal, onProgress);
}

async function executeJob(job: GenJob): Promise<void> {
	const IDs = getJobIDs(job);
	const label = IDs.join(",");
	console.log(`Starting job ${label} for project ${job.project}`);
	const controller = new AbortController();
	for (const ID of IDs) {
		const key = jobKey(job.project, ID);
		activeAborts.set(key, () => controller.abort());
		activeProgress.set(key, 0);
	}
	for (const ID of IDs) {
		await updateGen(job.project, ID, { status: 'ongoing', startedDate: Date.now() });
	}
	try {
		const patches = await generateImages(job.project, IDs, job.taskData, controller.signal, percentage => {
			for (const ID of IDs) {
				activeProgress.set(jobKey(job.project, ID), percentage);
			}
		});
		if (controller.signal.aborted) {
			for (const ID of IDs) {
				removeImage(job.project, ID);
				await removeGen(job.project, ID);
			}
			return;
		}
		const done = new Set<number>();
		for (const patch of patches) {
			GenMetadata.normalize(patch.taskData);
			const entry: ServerGenData = {
				ID: patch.ID,
				status: 'done',
				imageName: patch.imageName,
				taskData: patch.taskData,
				genTime: patch.genTime
			};
			await updateGen(job.project, patch.ID, entry);
			writeImageMetadata(job.project, entry);
			done.add(patch.ID);
		}
		for (const ID of IDs) {
			if (done.has(ID) == false) {
				await updateGen(job.project, ID, { status: 'error' });
			}
		}
		console.log(`Finished job ${label} for project ${job.project}`);
	} catch (error) {
		if (controller.signal.aborted) {
			for (const ID of IDs) {
				removeImage(job.project, ID);
				await removeGen(job.project, ID);
			}
			console.log(`Aborted job ${label} for project ${job.project}`);
			return;
		}
		console.error(`Job ${label} for project ${job.project} failed:`, error);
		for (const ID of IDs) {
			removeImage(job.project, ID);
		}
		for (const ID of IDs) {
			await updateGen(job.project, ID, { status: 'error' });
		}
	} finally {
		for (const ID of IDs) {
			const key = jobKey(job.project, ID);
			activeAborts.delete(key);
			activeProgress.delete(key);
		}
	}
}

// Drain the queue, guarded so only one runner is active at a time.
async function executeQueue(): Promise<void> {
	if (queueRunning) {
		return;
	}
	queueRunning = true;
	const path = getQueueFilePath();
	try {
		while (true) {
			const lock = await FileUtil.lock(path);
			let job: GenJob = null;
			try {
				const queue = readQueue();
				if (queue.length == 0) {
					// clear the flag while holding the lock, so a concurrent enqueue
					// either lands before this check or wakes a fresh runner
					queueRunning = false;
					return;
				}
				// take the head job off the queue
				job = queue.shift();
				writeJSONSync(path, queue);
			} finally {
				lock.release();
			}
			await executeJob(job);
		}
	} catch (error) {
		queueRunning = false;
		throw error;
	}
}

// Put jobs that were running when the process stopped back into the queue.
async function resumeInterruptedJobs(): Promise<void> {
	const jobs: GenJob[] = [];
	const projects: string[] = [];
	findProjects(resultsPath, "", projects);
	for (const project of projects) {
		const path = getHistoryFilePath(project);
		const lock = await FileUtil.lock(path);
		try {
			const history = readHistory(path);
			let changed = false;
			for (const entry of history) {
				if (entry.status == 'ongoing') {
					entry.status = 'pending';
					delete entry.startedDate;
					jobs.push({ project, IDs: [ entry.ID ], taskData: entry.taskData });
					changed = true;
				}
			}
			if (changed) {
				writeHistory(path, history);
			}
		} finally {
			lock.release();
		}
	}
	const queued = new Set(readQueue().map(job => jobKey(job.project, job.ID)));
	const missing = jobs.filter(job => queued.has(jobKey(job.project, job.ID)) == false);
	if (missing.length) {
		await appendJobs(missing);
	}
}

async function start(): Promise<void> {
	await initialize();
	await resumeInterruptedJobs();
	executeQueue().catch(error => console.error('Queue execution failed:', error));
}

async function handleGenerate(requestData: any, response: any): Promise<any> {
	if (typeof requestData === 'string') {
		try {
			requestData = JSON.parse(requestData);
		} catch (e) {
			throw new Error('Invalid JSON in request body: ' + e);
		}
	}

	if (requestData.taskData) {
		return handleBatchedGenerate(requestData);
	}

	const project = getProject(requestData);

	const cleanRequestData = { ...requestData };
	delete (cleanRequestData as any).project;

	const entries = await enqueueTasks(project, [ cleanRequestData ]);

	executeQueue().catch(error => console.error('Queue execution failed:', error));

	return entries[0];
}

// Unroll the selection, prompt, and batch count into pending catalogue entries.
async function handleBatchedGenerate(requestData: any): Promise<any> {
	const project = getProject(requestData);
	const baseData: GenParam = requestData.taskData || {};
	const input = cleanString(requestData.combinedPrompt ?? baseData.combinedPrompt ?? '');
	delete baseData.combinedPrompt;
	const sources: TaskSource[] = requestData.sources || [];
	const batchCount = Math.max(1, Math.floor(Number(requestData.batchCount) || 1));
	const unrolled = unrollGenerations(baseData, input, sources, batchCount);
	const entries = await enqueueTasks(project, unrolled.tasks.map(toServerTask));
	executeQueue().catch(error => console.error('Queue execution failed:', error));
	return { entries, seed: unrolled.seed };
}

async function handleGetTaskStates(requestData: any, response: any): Promise<TaskState[]> {
	const project = getProject(requestData);
	const IDs: number[] = requestData.IDs || [];
	const history = loadHistory(project);
	const result: TaskState[] = [];
	for (const ID of IDs) {
		const entry = findGen(history, ID);
		if (entry == null) {
			continue;
		}
		const seconds = entry.status == 'ongoing' && entry.startedDate ? Math.floor((Date.now() - entry.startedDate) / 1000) : 0;
		let percentage = Math.round(activeProgress.get(jobKey(project, ID)) ?? 0);
		if (entry.status == 'done') {
			percentage = 100;
		}
		result.push({
			ID,
			status: entry.status,
			seconds,
			percentage,
			imageName: entry.imageName,
			genTime: entry.genTime
		});
	}
	return result;
}

async function handleGetHistory(requestData: any, response: any): Promise<ServerGenData[]> {
	const project = getProject(requestData);
	return loadHistory(project);
}

async function handleGetProjects(requestData: any, response: any): Promise<string[]> {
	const result: string[] = [];
	findProjects(resultsPath, "", result);
	result.sort();
	return result;
}

async function handleCreateProject(requestData: any, response: any): Promise<any> {
	const name = requestData.name;
	const source = requestData.sourceProject || 'main';
	const IDs: number[] = requestData.IDs || [];

	if (!name) {
		throw new Error('name is required');
	}

	const sourcePath = getHistoryFilePath(source);
	const targetPath = getHistoryFilePath(name);
	if (sourcePath == targetPath) {
		return { success: true };
	}

	// Hold both histories while the images move, so a partial run is not visible
	const sourceLock = await FileUtil.lock(sourcePath);
	try {
		const targetLock = await FileUtil.lock(targetPath);
		try {
			const history = readHistory(sourcePath);
			const targetHistory = readHistory(targetPath);
			const kept: ServerGenData[] = [];
			const skipped: number[] = [];
			let movedCount = 0;
			for (const entry of history) {
				if (IDs.includes(entry.ID)) {
					// The entry only leaves the source once its image is in the target
					const newID = getNextID(name, targetHistory);
					if (moveImage(source, entry, name, newID)) {
						moveThumbnail(source, entry, name, newID);
						++movedCount;
						targetHistory.push({
							...entry,
							ID: newID,
							imageName: formatImageName(newID)
						});
						continue;
					}
					skipped.push(entry.ID);
				}
				kept.push(entry);
			}
			if (movedCount) {
				writeHistory(targetPath, targetHistory);
				writeHistory(sourcePath, kept);
			}
			if (skipped.length) {
				console.warn(`unable to move ${skipped.length} image(s) to ${name}:`, skipped);
			}
		} finally {
			targetLock.release();
		}
	} finally {
		sourceLock.release();
	}

	return { success: true };
}

async function handleReindexProject(requestData: any, response: any): Promise<any> {
	const project = getProject(requestData);
	const path = getHistoryFilePath(project);
	const lock = await FileUtil.lock(path);
	try {
		const history = readHistory(path);
		// move every image aside first, so a new index cannot land on a used name
		const images = new Map<ServerGenData, { name: string, temp: string }>();
		for (const entry of history) {
			const name = getImageFileName(entry);
			if (name == null) {
				continue;
			}
			const temp = `${name}.reindex`;
			if (renameImageFile(project, name, project, temp)) {
				renameImageFile(project, getThumbnailFileName(name), project, getThumbnailFileName(temp));
				images.set(entry, { name, temp });
			} else if (!NodeUtil.fs.existsSync(`${getProjectPath(project)}/${name}`)) {
				// the entry points at an image that is not there
				entry.imageName = null;
			}
		}
		for (let i = 0; i < history.length; ++i) {
			const entry = history[i];
			const index = i + 1;
			const image = images.get(entry);
			if (image == null) {
				entry.ID = index;
				continue;
			}
			if (renameImageFile(project, image.temp, project, formatImageFileName(index))) {
				renameImageFile(project, getThumbnailFileName(image.temp), project, getThumbnailFileName(formatImageFileName(index)));
				entry.ID = index;
				entry.imageName = formatImageName(index);
			} else {
				renameImageFile(project, image.temp, project, image.name);
				renameImageFile(project, getThumbnailFileName(image.temp), project, getThumbnailFileName(image.name));
			}
		}
		for (const entry of history) {
			GenMetadata.normalize(entry.taskData);
			writeImageMetadata(project, entry);
			// reindex is where every thumbnail is made again, so the current size holds
			const fileName = getImageFileName(entry);
			if (fileName != null) {
				await saveThumbnail(project, fileName);
			}
		}
		writeHistory(path, history);
	} finally {
		lock.release();
	}

	return { success: true };
}

async function handleAssignParams(requestData: any, response: any): Promise<any> {
	const project = getProject(requestData);
	const IDs: number[] = requestData.IDs || [];
	const taskData: TaskData = requestData.taskData || {};
	const keepPrompts = IDs.length > 1;
	const path = getHistoryFilePath(project);
	const lock = await FileUtil.lock(path);
	try {
		const history = readHistory(path);
		for (const entry of history) {
			if (IDs.includes(entry.ID)) {
				const previous = entry.taskData;
				entry.taskData = { ...taskData };
				if (keepPrompts) {
					entry.taskData.prompt = previous.prompt;
					entry.taskData.negative_prompt = previous.negative_prompt;
					entry.taskData.seed = previous.seed;
				}
				GenMetadata.normalize(entry.taskData);
				writeImageMetadata(project, entry);
			}
		}
		writeHistory(path, history);
	} finally {
		lock.release();
	}

	return { success: true };
}

async function handleRenameProject(requestData: any, response: any): Promise<any> {
	const project = getProject(requestData);
	const name = requestData.name;

	if (!name) {
		throw new Error('name is required');
	}

	const sourcePath = getProjectPath(project);
	const targetPath = `${resultsPath}/${name}`;
	if (sourcePath == targetPath) {
		return { success: true };
	}
	if (NodeUtil.fs.existsSync(targetPath)) {
		throw new Error('a project with that name already exists');
	}

	NodeUtil.fs.renameSync(sourcePath, targetPath);
	await renameJobs(project, name);

	return { success: true };
}

async function handleUpscalers(requestData: any, response: any): Promise<string[]> {
	return listUpscalers();
}

async function handleImportImages(requestData: any, response: any): Promise<any> {
	const project = getProject(requestData);
	const images: any[] = requestData.images || [];
	const path = getHistoryFilePath(project);
	const lock = await FileUtil.lock(path);
	const entries: ServerGenData[] = [];
	try {
		const history = readHistory(path);
		for (const image of images) {
			const base64 = image.data.includes(',') ? image.data.split(',')[1] : image.data;
			const ID = getNextID(project, history);
			const metadata = ImageMetadataUtil.merge(readMetadata(base64), image.metadata || {});
			// the pixels decide the size, the metadata may hold the requested one
			const width = image.width || metadata.width || 512;
			const height = image.height || metadata.height || 512;
			saveImage(project, ID, base64);
			await saveThumbnail(project, formatImageFileName(ID));
			const taskData: TaskData = {
				prompt: metadata.positivePrompt || '',
				negative_prompt: metadata.negativePrompt || '',
				seed: metadata.seed ?? 0,
				width,
				height
			};
			if (metadata.model) {
				taskData.model = metadata.model;
			}
			if (metadata.sampler) {
				taskData.sampler = metadata.sampler;
			}
			if (metadata.steps !== undefined) {
				taskData.steps = metadata.steps;
			}
			if (metadata.guidanceScale !== undefined) {
				taskData.guidance_scale = metadata.guidanceScale;
			}
			if (metadata.shift !== undefined) {
				taskData.shift = metadata.shift;
			}
			if (metadata.strength !== undefined) {
				taskData.strength = metadata.strength;
			}
			if (metadata.seedMode) {
				taskData.seed_mode = metadata.seedMode;
			}
			if (metadata.maskBlur !== undefined) {
				taskData.mask_blur = metadata.maskBlur;
			}
			if (metadata.loras && metadata.loras.length) {
				taskData.loras = metadata.loras.map(toTaskLoRA).filter(Boolean);
			}
			if (metadata.controls && metadata.controls.length) {
				taskData.controls = metadata.controls.map(toTaskControl).filter(Boolean);
			}
			if (metadata.originalWidth != null) {
				taskData.original_width = metadata.originalWidth;
				taskData.original_height = metadata.originalHeight;
			}
			if (metadata.targetWidth != null) {
				taskData.target_width = metadata.targetWidth;
				taskData.target_height = metadata.targetHeight;
			}
			if (metadata.negativeOriginalWidth != null) {
				taskData.negative_original_width = metadata.negativeOriginalWidth;
				taskData.negative_original_height = metadata.negativeOriginalHeight;
			}
			const entry: ServerGenData = {
				ID,
				status: 'done',
				imageName: formatImageName(ID),
				taskData,
				genTime: 0
			};
			GenMetadata.normalize(entry.taskData);
			writeImageMetadata(project, entry);
			history.push(entry);
			entries.push(entry);
		}
		writeHistory(path, history);
	} finally {
		lock.release();
	}
	return { entries };
}

function toTaskLoRA(lora: ExtractedImageLoRA): DTHLoRAParam {
	if (lora.file) {
		return {
			file: lora.file,
			weight: lora.weight ?? 1
		};
	}
	return null;
}

function toTaskControl(control: ExtractedImageControl): DTHControlParam {
	if (control.file) {
		return {
			file: control.file,
			weight: control.weight ?? 1,
			control_importance: control.controlImportance ?? "balanced",
			guidance_start: control.guidanceStart ?? 0,
			guidance_end: control.guidanceEnd ?? 1,
			input_override: control.inputOverride ?? "",
			target_blocks: control.targetBlocks ?? [],
			no_prompt: control.noPrompt ?? false,
			down_sampling_rate: control.downSamplingRate ?? 1,
			global_average_pooling: control.globalAveragePooling ?? false
		};
	}
	return null;
}

async function handleMoveGenPrev(requestData: any, response: any): Promise<any> {
	const project = getProject(requestData);
	const ID = requestData.ID;

	if (typeof ID !== 'number') {
		throw new Error('ID is required');
	}

	const path = getHistoryFilePath(project);
	const lock = await FileUtil.lock(path);
	try {
		const history = readHistory(path);
		for (let i = 1; i < history.length; i++) {
			if (history[i].ID === ID) {
				const temp = history[i];
				history[i] = history[i - 1];
				history[i - 1] = temp;
				writeHistory(path, history);
				break;
			}
		}
	} finally {
		lock.release();
	}

	return { success: true };
}

async function handleMoveGenNext(requestData: any, response: any): Promise<any> {
	const project = getProject(requestData);
	const ID = requestData.ID;

	if (typeof ID !== 'number') {
		throw new Error('ID is required');
	}

	const path = getHistoryFilePath(project);
	const lock = await FileUtil.lock(path);
	try {
		const history = readHistory(path);
		for (let i = 0; i < history.length - 1; i++) {
			if (history[i].ID === ID) {
				const temp = history[i];
				history[i] = history[i + 1];
				history[i + 1] = temp;
				writeHistory(path, history);
				break;
			}
		}
	} finally {
		lock.release();
	}

	return { success: true };
}

// Move every selected entry by the same number of steps. Selections are moved
// in the direction of travel, never cross each other, and stop at the edge.
function moveEntries(history: ServerGenData[], IDs: number[], movement: string, steps: number): void {
	const selected = new Set(IDs);
	if (movement == 'next') {
		// the end of the history is the newest item, the UI's left
		for (let i = history.length - 1; i >= 0; --i) {
			if (selected.has(history[i].ID) == false) {
				continue;
			}
			let index = i;
			let count = 0;
			while (count < steps && index < history.length - 1 && selected.has(history[index + 1].ID) == false) {
				const temp = history[index];
				history[index] = history[index + 1];
				history[index + 1] = temp;
				++index;
				++count;
			}
		}
	} else {
		// the start of the history is the oldest item, the UI's right
		for (let i = 0; i < history.length; ++i) {
			if (selected.has(history[i].ID) == false) {
				continue;
			}
			let index = i;
			let count = 0;
			while (count < steps && index > 0 && selected.has(history[index - 1].ID) == false) {
				const temp = history[index];
				history[index] = history[index - 1];
				history[index - 1] = temp;
				--index;
				++count;
			}
		}
	}
}

async function handleMoveGens(requestData: any, response: any): Promise<any> {
	const project = getProject(requestData);
	const IDs: number[] = requestData.IDs || [];
	const movement = requestData.movement == 'next' ? 'next' : 'prev';
	const steps = requestData.steps || 1;
	const path = getHistoryFilePath(project);
	const lock = await FileUtil.lock(path);
	try {
		const history = readHistory(path);
		moveEntries(history, IDs, movement, steps);
		writeHistory(path, history);
	} finally {
		lock.release();
	}
	return { success: true };
}

async function handleRemoveGen(requestData: any, response: any): Promise<any> {
	const project = getProject(requestData);
	const ID = requestData.ID;

	if (typeof ID !== 'number') {
		throw new Error('ID is required');
	}

	const abort = activeAborts.get(jobKey(project, ID));
	if (abort) {
		abort();
	}

	const entry = findGen(loadHistory(project), ID);
	if (entry) {
		removeEntryImage(project, entry);
	}

	await removeGen(project, ID);
	await removeJobIDs(project, new Set([ ID ]));

	return { success: true };
}

async function handleRemoveGens(requestData: any, response: any): Promise<any> {
	const project = getProject(requestData);
	const IDs: number[] = requestData.IDs || [];
	const selected = new Set(IDs);

	for (const ID of IDs) {
		const abort = activeAborts.get(jobKey(project, ID));
		if (abort) {
			abort();
		}
	}

	const path = getHistoryFilePath(project);
	const lock = await FileUtil.lock(path);
	try {
		const history = readHistory(path);
		for (const entry of history) {
			if (selected.has(entry.ID)) {
				removeEntryImage(project, entry);
			}
		}
		writeHistory(path, history.filter(entry => selected.has(entry.ID) == false));
	} finally {
		lock.release();
	}

	await removeJobIDs(project, selected);

	return { success: true };
}

async function handleClearHistory(requestData: any, response: any): Promise<any> {
	const project = getProject(requestData);
	const history = loadHistory(project);

	for (const item of history) {
		removeEntryImage(project, item);
	}

	try {
		NodeUtil.fs.rmSync(getHistoryFilePath(project));
	} catch (e) {
		// File may not exist
	}

	await removeJobs(job => job.project != project);

	return { success: true };
}

async function handleSettings(requestData: any, response: any): Promise<SettingsData> {
	return readSettings();
}

async function handlePresets(requestData: any, response: any): Promise<any> {
	const lock = await FileUtil.lock(settingsFilePath);
	try {
		const settings = readJSONSync(settingsFilePath) || {};
		const presets = settings.presets || {};
		let changed = false;
		for (const group in requestData) {
			const entries = requestData[group];
			if (presets[group] == null) {
				presets[group] = {};
			}
			for (const name in entries) {
				presets[group][name] = entries[name];
				changed = true;
			}
		}
		if (changed) {
			settings.presets = presets;
			writeJSONSync(settingsFilePath, settings);
		}
		return presets;
	} finally {
		lock.release();
	}
}

start()
	.then(() => ServerUtil.startServer(
		serverPort,
		{ route: "/api/generate", handler: handleGenerate },
		{ route: "/api/get-history", handler: handleGetHistory },
		{ route: "/api/get-task-states", handler: handleGetTaskStates },
		{ route: "/api/get-projects", handler: handleGetProjects },
		{ route: "/api/create-project", handler: handleCreateProject },
		{ route: "/api/reindex-project", handler: handleReindexProject },
		{ route: "/api/rename-project", handler: handleRenameProject },
		{ route: "/api/assign-params", handler: handleAssignParams },
		{ route: "/api/upscalers", handler: handleUpscalers },
		{ route: "/api/import", handler: handleImportImages },
		{ route: "/api/move-gen-prev", handler: handleMoveGenPrev },
		{ route: "/api/move-gen-next", handler: handleMoveGenNext },
		{ route: "/api/move-gens", handler: handleMoveGens },
		{ route: "/api/remove-gen", handler: handleRemoveGen },
		{ route: "/api/remove-gens", handler: handleRemoveGens },
		{ route: "/api/clear-history", handler: handleClearHistory },
		{ route: "/api/settings", handler: handleSettings },
		{ route: "/api/presets", handler: handlePresets },
		{ route: "/ui/results", dir: resultsPath + "/" },
		{ route: "/ui/", dir: `./web/prisms-ui/` }
	))
	.catch(error => console.error('Startup failed:', error));
