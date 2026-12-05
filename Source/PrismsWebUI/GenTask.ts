/// <reference path="Movement.ts" />
/// <reference path="GenParam.ts" />
/// <reference path="UIUtil.ts" />
/// <reference path="SDConnector.ts" />
/// <reference path="SDControl.ts" />

namespace TaskUtil {
	const touchDevice = window.matchMedia("(hover: none)").matches;
	const longPressDelay = 500;
	const swipeThreshold = 50;
	// Keep only the decoded full images needed around the preview position.
	const preloadLimit = 8;
	const preloadedImages = new Map<string, HTMLImageElement>();
	const genDataByWrapper = new WeakMap<HTMLElement, GenData>();
	let suppressPreviewClick = false;

	function addFlexStyle(element: HTMLElement, taskData: GenParam): void {
		const width = taskData.width || 512;
		const height = taskData.height || 512;
		let minWidth = Math.max(150, 150 * width / height);
		let maxWidth = Math.min(800, 500 * width / height);
		let initialWidth = Math.max(250, 250 * width / height, Math.sqrt(80000 * width / height));
		initialWidth = Math.max(minWidth, Math.min(maxWidth, initialWidth));
		maxWidth = Math.max(initialWidth, 800 * width / height);
		element.style.width = `${initialWidth}px`;
		element.style.maxWidth = `${maxWidth}px`;
		element.style.minHeight = `135px`;
		element.style.aspectRatio = `${width} / ${height}`;
		element.style.flexGrow = `${initialWidth}`;
		element.style.flexShrink = `${initialWidth}`;
	}

	function addHeader(container: HTMLElement, parent: HTMLElement, genData: GenData, moveCallback: any, removeCallback: any): void {
		const taskData = genData.taskData;
		const header = document.createElement("div");
		header.classList.add("itemHeader");
		parent.appendChild(header);

		UIUtil.addCopyPromptIcon(header, taskData, event => {
			SDControl.applyParameters({
				positivePrompt: taskData.positivePrompt,
				negativePrompt: taskData.negativePrompt
			});
			event.stopPropagation();
		});

		UIUtil.addCopySeedIcon(header, taskData, event => {
			SDControl.applyParameters({
				seed: taskData.seed
			});
			event.stopPropagation();
		});

		UIUtil.addApplyResolutionIcon(header, taskData, event => {
			SDControl.applyParameters({
				width: taskData.width,
				height: taskData.height,
				hiRes: taskData.hiRes,
				hiResWidth: taskData.hiResWidth,
				hiResHeight: taskData.hiResHeight,
				hiResStrength: taskData.hiResStrength,
				tiling: taskData.tiling,
				tilingSize: taskData.tilingSize,
				tilingOverlap: taskData.tilingOverlap,
				customSizeEmbed: taskData.customSizeEmbed,
				originalWidth: taskData.originalWidth,
				originalHeight: taskData.originalHeight,
				targetWidth: taskData.targetWidth,
				targetHeight: taskData.targetHeight,
				negativeWidth: taskData.negativeWidth,
				negativeHeight: taskData.negativeHeight
			});
			event.stopPropagation();
		});

		UIUtil.addCopyParamIcon(header, taskData, event => {
			SDControl.applyParameters({
				...taskData,
				combinedPrompt: undefined,
				positivePrompt: undefined,
				negativePrompt: undefined,
				batchCount: undefined,
				seed: undefined,
				// the resolution has its own icon
				width: undefined,
				height: undefined,
				hiRes: undefined,
				hiResWidth: undefined,
				hiResHeight: undefined,
				hiResStrength: undefined,
				tiling: undefined,
				tilingSize: undefined,
				tilingOverlap: undefined,
				customSizeEmbed: undefined,
				originalWidth: undefined,
				originalHeight: undefined,
				targetWidth: undefined,
				targetHeight: undefined,
				negativeWidth: undefined,
				negativeHeight: undefined
			});
			event.stopPropagation();
		});

		UIUtil.addIconSpacer(header);

		if (moveCallback) {
			UIUtil.addNextIcon(header, event => {
				const prev = parent.previousElementSibling;
				if (prev) {
					if (prev.classList.contains("imageWrapper")) {
						moveCallback(Movement.NEXT);
						container.insertBefore(parent, prev);
					} else if (prev.classList.contains("error")) {
						container.insertBefore(parent, prev);
					}
				}
				event.stopPropagation();
			});

			UIUtil.addPrevIcon(header, event => {
				const next = parent.nextElementSibling;
				if (next) {
					if (next.classList.contains("imageWrapper")) {
						moveCallback(Movement.PREV);
						container.insertBefore(next, parent);
					} else if (next.classList.contains("error")) {
						container.insertBefore(next, parent);
					}
				}
				event.stopPropagation();
			});
		}

		if (removeCallback) {
			UIUtil.addRemoveIcon(header, event => {
				removeCallback();
				event.stopPropagation();
			});
		}
	}

	function createGenericWrapper(container: HTMLElement, genData: GenData, moveCallback: any, removeCallback: any): HTMLElement {
		const result = document.createElement("div");
		addFlexStyle(result, genData.taskData);
		addHeader(container, result, genData, moveCallback, removeCallback);
		return result;
	}

	function addClickHandler(target: HTMLElement, taskData: GenParam): void {
		target.addEventListener("click", event => {
			SDControl.applyParameters(taskData);
			event.stopPropagation();
		});
	}

	// Pick the wrapper for a catalogue entry by its status.
	export function createWrapper(container: HTMLElement, genData: GenData): HTMLElement {
		switch (genData.status) {
			case "pending":
				return createWaitingWrapper(container, genData);
			case "ongoing":
				return createRunningWrapper(container, genData);
			case "error":
				return createErrorWrapper(container, genData);
		}
		return createImageWrapper(container, genData);
	}

	export function createWaitingWrapper(container: HTMLElement, genData: GenData): HTMLElement {
		const result = createGenericWrapper(container, genData, null, () => SDControl.removeTask(genData.ID));
		result.classList.add("itemWrapper");

		const content = document.createElement("div");
		content.classList.add("itemContent");
		content.textContent = UIUtil.waitingText(genData.taskData);
		addClickHandler(content, genData.taskData);
		result.appendChild(content);

		return result;
	}

	export function createRunningWrapper(container: HTMLElement, genData: GenData): HTMLElement {
		const result = createGenericWrapper(container, genData, null, () => SDControl.removeTask(genData.ID));
		result.classList.add("itemWrapper");
		result.classList.add("running");

		const content = document.createElement("div");
		content.classList.add("itemContent");
		addClickHandler(content, genData.taskData);
		result.appendChild(content);

		content.innerText = UIUtil.runningText(progressOf(genData).seconds, progressOf(genData).percentage, genData.taskData);

		return result;
	}

	export function updateRunningWrapper(wrapper: HTMLElement, genData: GenData): void {
		const content = wrapper.querySelector(".itemContent") as HTMLElement;
		if (content) {
			content.innerText = UIUtil.runningText(progressOf(genData).seconds, progressOf(genData).percentage, genData.taskData);
		}
	}

	export function createErrorWrapper(container: HTMLElement, genData: GenData): HTMLElement {
		const result = createGenericWrapper(container, genData, null, () => SDControl.removeTask(genData.ID));
		result.classList.add("itemWrapper");
		result.classList.add("error");

		const content = document.createElement("div");
		content.classList.add("itemContent");
		content.textContent = UIUtil.errorText(genData.taskData);
		addClickHandler(content, genData.taskData);
		result.appendChild(content);

		return result;
	}

	export function createImageWrapper(container: HTMLElement, genData: GenData): HTMLElement {
		const result = createGenericWrapper(container, genData, (movement: Movement) => SDConnector.moveGen(genData.ID, movement), () => SDControl.removeTask(genData.ID));
		result.classList.add("imageWrapper");
		genDataByWrapper.set(result, genData);

		const image = document.createElement("img");
		const fullSource = SDConnector.imageURL(genData.imageName);
		const thumbnailSource = SDConnector.thumbnailURL(genData.imageName);
		image.setAttribute("data-full", fullSource);
		image.setAttribute("data-thumbnail", thumbnailSource);
		// without a thumbnail the gallery falls back to the full image
		image.addEventListener("error", () => {
			image.setAttribute("data-thumbnail", fullSource);
			image.src = fullSource;
		}, { once: true });
		image.src = thumbnailSource;
		result.appendChild(image);

		let longPressHandle: any = null;
		let longPressTriggered = false;

		const cancelLongPress = () => {
			if (longPressHandle != null) {
				clearTimeout(longPressHandle);
				longPressHandle = null;
			}
		};

		const startLongPress = () => {
			if (result.classList.contains("FullScreen")) {
				return;
			}
			cancelLongPress();
			longPressTriggered = false;
			longPressHandle = setTimeout(() => {
				longPressHandle = null;
				longPressTriggered = true;
				toggleFullScreen(result);
			}, longPressDelay);
		};

		if (touchDevice) {
			image.addEventListener("touchstart", event => startLongPress(), { passive: true });
			image.addEventListener("touchmove", event => cancelLongPress(), { passive: true });
			image.addEventListener("touchend", event => cancelLongPress());
			image.addEventListener("touchcancel", event => cancelLongPress());
		}

		let swipeStartX = 0;
		let swipeStartY = 0;
		let swiping = false;
		let swipeTriggered = false;

		if (touchDevice) {
			image.addEventListener("touchstart", event => {
				swipeTriggered = false;
				swiping = false;
				if (!result.classList.contains("FullScreen")) {
					return;
				}
				if (window.visualViewport && window.visualViewport.scale > 1.05) {
					return;
				}
				if (event.touches.length != 1) {
					return;
				}
				swipeStartX = event.touches[0].clientX;
				swipeStartY = event.touches[0].clientY;
				swiping = true;
			}, { passive: true });

			image.addEventListener("touchmove", event => {
				if (swiping && event.touches.length != 1) {
					swiping = false;
				}
			}, { passive: true });

			image.addEventListener("touchend", event => {
				if (!swiping) {
					return;
				}
				swiping = false;
				const touch = event.changedTouches[0];
				const dx = touch.clientX - swipeStartX;
				const dy = touch.clientY - swipeStartY;
				if (Math.abs(dx) < swipeThreshold || Math.abs(dx) < Math.abs(dy)) {
					return;
				}
				event.preventDefault();
				swipeTriggered = true;
				suppressPreviewClick = true;
				setTimeout(() => suppressPreviewClick = false, 300);
				navigatePreview(result, dx < 0);
			});

			image.addEventListener("touchcancel", event => {
				swiping = false;
			});
		}

		const content = document.createElement("div");
		content.classList.add("itemContent");
		content.textContent = UIUtil.imageText(genData.genTime / 1000, genData.taskData);
		addClickHandler(content, genData.taskData);
		result.firstChild.appendChild(content);

		result.addEventListener("click", event => {
			event.stopPropagation();
			if (longPressTriggered) {
				longPressTriggered = false;
				return;
			}
			if (swipeTriggered) {
				swipeTriggered = false;
				suppressPreviewClick = false;
				return;
			}
			if (suppressPreviewClick) {
				suppressPreviewClick = false;
				return;
			}
			// the curtain closes on any click of itself
			if (result.classList.contains("FullScreen")) {
				toggleFullScreen(result);
				return;
			}
			if (touchDevice) {
				const selected = SDControl.toggleSelection(genData);
				result.classList.toggle("selected", selected);
				return;
			}
			if (event.shiftKey) {
				SDControl.selectRange(genData);
				return;
			}
			if (event.ctrlKey || event.metaKey) {
				const selected = SDControl.toggleSelection(genData);
				result.classList.toggle("selected", selected);
				return;
			}
			if (event.altKey) {
				toggleFullScreen(result);
				return;
			}
			const selected = SDControl.selectExclusive(genData);
			result.classList.toggle("selected", selected);
		});

		document.addEventListener("keydown", event => {
			if (result.classList.contains("FullScreen")) {
				if (event.key == "ArrowLeft") {
					navigatePreview(result, false);
					event.stopImmediatePropagation();
					event.preventDefault();
				} else if (event.key == "ArrowRight") {
					navigatePreview(result, true);
					event.stopImmediatePropagation();
					event.preventDefault();
				}
			}
		});

		return result;
	}

	function toggleFullScreen(result: HTMLElement): void {
		const full = result.classList.contains("FullScreen") == false;
		UIUtil.setFullScreen(result, full);
		if (full) {
			preloadPreviewNeighbors(result);
		} else {
			preloadedImages.clear();
		}
	}

	interface PreviewSequence {
		wrappers: HTMLElement[];
		singleSelected: boolean;
	}

	function previewSequence(result: HTMLElement): PreviewSequence {
		const all: HTMLElement[] = [];
		const selected: HTMLElement[] = [];
		const container = result.parentNode as HTMLElement;
		if (container) {
			for (const child of container.children) {
				if (child.classList.contains("imageWrapper")) {
					all.push(child as HTMLElement);
					if (child.classList.contains("selected")) {
						selected.push(child as HTMLElement);
					}
				}
			}
		}
		return { wrappers: selected.length > 1 ? selected : all, singleSelected: selected.length == 1 };
	}

	function navigatePreview(result: HTMLElement, forward: boolean): void {
		const { wrappers, singleSelected } = previewSequence(result);
		const index = wrappers.indexOf(result);
		if (index < 0) {
			return;
		}
		const targetIndex = forward ? index + 1 : index - 1;
		if (targetIndex < 0 || targetIndex >= wrappers.length) {
			return;
		}
		const target = wrappers[targetIndex];
		showPreview(result, target);
		if (singleSelected) {
			const genData = genDataByWrapper.get(target);
			if (genData) {
				SDControl.selectOnly(genData);
			}
		}
	}

	function showPreview(current: HTMLElement, target: HTMLElement): void {
		UIUtil.setFullScreen(current, false);
		UIUtil.setFullScreen(target, true);
		preloadPreviewNeighbors(target);
	}

	function preloadPreviewNeighbors(result: HTMLElement): void {
		const { wrappers } = previewSequence(result);
		const index = wrappers.indexOf(result);
		if (index < 0) {
			return;
		}
		preloadWrapperImage(result);
		const prev = wrappers[index - 1];
		if (prev) {
			preloadWrapperImage(prev);
		}
		const next = wrappers[index + 1];
		if (next) {
			preloadWrapperImage(next);
		}
	}

	function preloadWrapperImage(wrapper: HTMLElement): void {
		const image = wrapper.querySelector("img");
		if (image == null) {
			return;
		}
		const source = image.getAttribute("data-full");
		if (source == null) {
			return;
		}
		const existing = preloadedImages.get(source);
		if (existing) {
			preloadedImages.delete(source);
			preloadedImages.set(source, existing);
			return;
		}
		const preload = new Image();
		preload.src = source;
		preloadedImages.set(source, preload);
		while (preloadedImages.size > preloadLimit) {
			for (const key of preloadedImages.keys()) {
				preloadedImages.delete(key);
				break;
			}
		}
	}

	function progressOf(genData: GenData): TaskProgress {
		return genData.progress || { seconds: 0, percentage: 0 };
	}
}

// A view of one catalogue entry, rebuilt in place when its status changes.
class GenTask {
	public readonly ID: number;
	public status: JobStatus;
	public wrapper: HTMLElement;

	private container: HTMLElement;

	public constructor(container: HTMLElement, genData: GenData) {
		this.container = container;
		this.ID = genData.ID;
		this.status = null;
		this.wrapper = null;
		this.update(genData);
	}

	public update(genData: GenData): void {
		if (genData.status === this.status) {
			if (genData.status == "ongoing") {
				TaskUtil.updateRunningWrapper(this.wrapper, genData);
			}
			return;
		}
		this.refresh(genData);
	}

	public refresh(genData: GenData): void {
		const next = TaskUtil.createWrapper(this.container, genData);
		if (this.wrapper) {
			this.container.replaceChild(next, this.wrapper);
		}
		this.wrapper = next;
		this.status = genData.status;
	}
}
