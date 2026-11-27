/// <reference path="PixelImage.ts" />
/// <reference path="Blur.ts" />

interface ColorFixOptions {
	color: boolean;
	contrast: boolean;
	sigma?: number;
	radius?: number;
}

// The procedure of the detail transfer page, reduced to the part that brings
// colour and contrast back.
//
// The page stacks three layers: the generated image, the same image with a
// high pass set to subtract, and the source with a high pass set to linear
// dodge, all under colour controls. Writing it out in one channel,
//
//   layer A = ctrl(p, +b)            colour controls, brightness b
//   layer B = ctrl(p, -b)            colour controls, brightness -b
//   layer C = ctrl(s, -b)
//   result  = ctrl(A - highPass(B) + highPass(C), -2b)     with highPass(x) = x - blur(x)
//
// the brightness b cancels, the subtract and the dodge cancel the contrast
// halving, and what is left is one line:
//
//   result = s + blur(p) - blur(s)
//
// checked against the published Radius 3 image, mean error 0.0013.
//
// Keeping the generated detail instead of the source detail turns that into
// the correction the generated image needs:
//
//   result = p + blur(s) - blur(p)
//
// Fix Contrast carries the blurred brightness of the source over, Fix Colour
// carries the blurred hue and saturation over, and the detail of the
// generated image stays untouched in both cases. The two parts add up to the
// full transfer, and each on its own leaves the other untouched.
//
// The blur and the shift stay in gamma encoded values, the same space the
// page works in. Averaging in linear light would rate a detailed area brighter
// than a smooth one with the same average, and the shift would darken the
// whole image by a fraction of a level.
namespace ColorFix {
	// Rec. 709 weights, on the gamma encoded values.
	const weightRed = 0.2126;
	const weightGreen = 0.7152;
	const weightBlue = 0.0722;

	// The radius of what counts as colour and contrast rather than detail,
	// a 48th of the shorter side so the look holds across sizes. The control
	// multiplies that fraction: 1 is a 48th, 2 a 24th, 0.1 a 480th.
	export function defaultSigma(width: number, height: number, radius = 1): number {
		return Math.max(2, Math.round(Math.min(width, height) / 48 * radius));
	}

	export function needsFix(options: ColorFixOptions): boolean {
		return options.color || options.contrast;
	}

	// Both images are split into a blurred low frequency and the detail above
	// it, and only the low frequency of the source is kept. The shift itself is
	// smooth, so it is worked out on a smaller grid and read back smoothly.
	export function apply(target: PixelImage, source: PixelImage, options: ColorFixOptions): PixelImage {
		const result: PixelImage = { width: target.width, height: target.height, pixels: new Uint8Array(target.pixels.length) };
		if (needsFix(options) == false) {
			result.pixels.set(target.pixels);
			return result;
		}
		const sigma = options.sigma ?? defaultSigma(target.width, target.height, options.radius);
		const step = Math.max(1, Math.floor(sigma / 8));
		const smallWidth = Math.ceil(target.width / step);
		const smallHeight = Math.ceil(target.height / step);
		const smallCount = smallWidth * smallHeight;
		const smallTarget = resample(target, smallWidth, smallHeight);
		const smallSource = resample(source, smallWidth, smallHeight);
		const lowTarget: Float32Array[] = [];
		const lowSource: Float32Array[] = [];
		for (let channel = 0; channel < 3; ++channel) {
			lowTarget.push(Blur.gaussian(readChannel(smallTarget, channel, smallCount), smallWidth, smallHeight, sigma / step));
			lowSource.push(Blur.gaussian(readChannel(smallSource, channel, smallCount), smallWidth, smallHeight, sigma / step));
		}
		const shift: Float32Array[] = [ new Float32Array(smallCount), new Float32Array(smallCount), new Float32Array(smallCount) ];
		if (options.color && options.contrast) {
			for (let channel = 0; channel < 3; ++channel) {
				for (let i = 0; i < smallCount; ++i) {
					shift[channel][i] = lowSource[channel][i] - lowTarget[channel][i];
				}
			}
		} else if (options.color) {
			// the luminance part is left out, so the brightness stays the one
			// of the generated image while its colour follows the source
			for (let i = 0; i < smallCount; ++i) {
				const sourceLuma = luminance(lowSource, i);
				const targetLuma = luminance(lowTarget, i);
				shift[0][i] = (lowSource[0][i] - sourceLuma) - (lowTarget[0][i] - targetLuma);
				shift[1][i] = (lowSource[1][i] - sourceLuma) - (lowTarget[1][i] - targetLuma);
				shift[2][i] = (lowSource[2][i] - sourceLuma) - (lowTarget[2][i] - targetLuma);
			}
		} else {
			// one shift for all three channels, so the colour stays the one of
			// the generated image while its brightness follows the source
			for (let i = 0; i < smallCount; ++i) {
				const offset = luminance(lowSource, i) - luminance(lowTarget, i);
				shift[0][i] = offset;
				shift[1][i] = offset;
				shift[2][i] = offset;
			}
		}
		for (let y = 0; y < target.height; ++y) {
			for (let x = 0; x < target.width; ++x) {
				const position = (y * target.width + x) * 4;
				for (let channel = 0; channel < 3; ++channel) {
					const value = target.pixels[position + channel] / 255 + sampleShift(shift[channel], smallWidth, smallHeight, target.width, target.height, x, y);
					result.pixels[position + channel] = toByte(value);
				}
				result.pixels[position + 3] = target.pixels[position + 3];
			}
		}
		return result;
	}

	function luminance(low: Float32Array[], i: number): number {
		return weightRed * low[0][i] + weightGreen * low[1][i] + weightBlue * low[2][i];
	}

	function sampleShift(plane: Float32Array, width: number, height: number, targetWidth: number, targetHeight: number, x: number, y: number): number {
		const sourceX = samplePosition(x, targetWidth, width);
		const sourceY = samplePosition(y, targetHeight, height);
		const left = Math.floor(sourceX);
		const top = Math.floor(sourceY);
		const right = Math.min(left + 1, width - 1);
		const bottom = Math.min(top + 1, height - 1);
		const weightX = sourceX - left;
		const weightY = sourceY - top;
		const upper = plane[top * width + left] + (plane[top * width + right] - plane[top * width + left]) * weightX;
		const lower = plane[bottom * width + left] + (plane[bottom * width + right] - plane[bottom * width + left]) * weightX;
		return upper + (lower - upper) * weightY;
	}

	// The plane arrives as it will be written, so no colour space conversion
	// sits between the two images that are compared.
	function readChannel(image: PixelImage, channel: number, count: number): Float32Array {
		const result = new Float32Array(count);
		for (let i = 0; i < count; ++i) {
			result[i] = image.pixels[i * 4 + channel] / 255;
		}
		return result;
	}

	function toByte(value: number): number {
		if (value <= 0) {
			return 0;
		}
		if (value >= 1) {
			return 255;
		}
		return Math.round(value * 255);
	}

	// The source is brought to the size of the generated image first, so both
	// low frequencies describe the same grid. Only smooth content is compared,
	// so the plain bilinear weights are enough.
	function resample(image: PixelImage, width: number, height: number): PixelImage {
		if (image.width == width && image.height == height) {
			return image;
		}
		const result: PixelImage = { width, height, pixels: new Uint8Array(width * height * 4) };
		for (let y = 0; y < height; ++y) {
			const sourceY = samplePosition(y, height, image.height);
			const top = Math.floor(sourceY);
			const bottom = Math.min(top + 1, image.height - 1);
			const weightY = sourceY - top;
			for (let x = 0; x < width; ++x) {
				const sourceX = samplePosition(x, width, image.width);
				const left = Math.floor(sourceX);
				const right = Math.min(left + 1, image.width - 1);
				const weightX = sourceX - left;
				const position = (y * width + x) * 4;
				for (let channel = 0; channel < 4; ++channel) {
					const a = image.pixels[(top * image.width + left) * 4 + channel];
					const b = image.pixels[(top * image.width + right) * 4 + channel];
					const c = image.pixels[(bottom * image.width + left) * 4 + channel];
					const d = image.pixels[(bottom * image.width + right) * 4 + channel];
					const upper = a + (b - a) * weightX;
					const lower = c + (d - c) * weightX;
					result.pixels[position + channel] = Math.round(upper + (lower - upper) * weightY);
				}
			}
		}
		return result;
	}

	// Pixel centers map onto pixel centers, so that both sizes share one frame.
	function samplePosition(position: number, size: number, sourceSize: number): number {
		const result = ((position + 0.5) * sourceSize) / size - 0.5;
		if (result < 0) {
			return 0;
		}
		if (result > sourceSize - 1) {
			return sourceSize - 1;
		}
		return result;
	}
}
