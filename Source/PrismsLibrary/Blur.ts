// The low frequency of a plane, as the detail transfer needs it.
// Three box passes stand in for a gaussian, which keeps the cost the same at
// any radius, the difference only shows in the smoothness of the result.
namespace Blur {
	// The radius whose box passes have the variance of the given sigma.
	export function boxRadius(sigma: number): number {
		return Math.max(0, Math.round((Math.sqrt(1 + 4 * sigma * sigma) - 1) / 2));
	}

	export function gaussian(plane: Float32Array, width: number, height: number, sigma: number): Float32Array {
		const radius = boxRadius(sigma);
		if (radius == 0) {
			return plane;
		}
		let result = plane;
		for (let pass = 0; pass < 3; ++pass) {
			result = boxPass(result, width, height, radius, true);
			result = boxPass(result, width, height, radius, false);
		}
		return result;
	}

	// One line of the box runs over a running sum, so the width of the box
	// does not change the number of operations. Beyond the edges the line
	// repeats its border value.
	function boxPass(plane: Float32Array, width: number, height: number, radius: number, horizontal: boolean): Float32Array {
		const result = new Float32Array(plane.length);
		const length = horizontal ? width : height;
		const lines = horizontal ? height : width;
		const size = radius * 2 + 1;
		for (let line = 0; line < lines; ++line) {
			let sum = 0;
			for (let offset = -radius; offset <= radius; ++offset) {
				sum += plane[index(line, offset, width, length, horizontal)];
			}
			for (let position = 0; position < length; ++position) {
				result[index(line, position, width, length, horizontal)] = sum / size;
				sum += plane[index(line, position + radius + 1, width, length, horizontal)];
				sum -= plane[index(line, position - radius, width, length, horizontal)];
			}
		}
		return result;
	}

	function index(line: number, position: number, width: number, length: number, horizontal: boolean): number {
		let clamped = position;
		if (clamped < 0) {
			clamped = 0;
		} else if (clamped >= length) {
			clamped = length - 1;
		}
		if (horizontal) {
			return line * width + clamped;
		}
		return clamped * width + line;
	}
}
