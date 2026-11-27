/// <reference path="PixelImage.ts" />

type ImageInflater = (data: Uint8Array) => Uint8Array;
type ImageDeflater = (data: Uint8Array) => Uint8Array;

// The smallest PNG reader and writer that still carries an 8 bit image.
// Compression is handed in from outside, so the browser can use it too.
// Text chunks are dropped, the colour fix runs before the metadata is written.
namespace PNGCodec {
	const signature = [ 137, 80, 78, 71, 13, 10, 26, 10 ];

	export function decode(data: Uint8Array, inflate: ImageInflater): PixelImage {
		checkSignature(data);
		const header = readHeader(data);
		if (header.bitDepth != 8) {
			throw new Error(`unsupported PNG bit depth ${header.bitDepth}`);
		}
		if (header.interlace != 0) {
			throw new Error("interlaced PNG is not supported");
		}
		const channels = channelCount(header.colorType);
		const compressed = readPixels(data, header);
		const raw = inflate(compressed);
		const stride = header.width * channels;
		const pixels = new Uint8Array(header.width * header.height * 4);
		let previous = new Uint8Array(stride);
		let current = new Uint8Array(stride);
		let position = 0;
		for (let y = 0; y < header.height; ++y) {
			if (position + 1 + stride > raw.length) {
				throw new Error("truncated PNG data");
			}
			const filter = raw[position];
			position += 1;
			current.set(raw.subarray(position, position + stride));
			position += stride;
			applyFilter(current, previous, filter, channels);
			writeRow(pixels, current, y, header.width, header.colorType, channels);
			const swap = previous;
			previous = current;
			current = swap;
		}
		return { width: header.width, height: header.height, pixels };
	}

	export function encode(image: PixelImage, deflate: ImageDeflater): Uint8Array {
		const rowLength = image.width * 4;
		const raw = new Uint8Array(image.height * (rowLength + 1));
		let position = 0;
		for (let y = 0; y < image.height; ++y) {
			raw[position] = 0;
			position += 1;
			const start = y * rowLength;
			raw.set(image.pixels.subarray(start, start + rowLength), position);
			position += rowLength;
		}
		const header = new Uint8Array(13);
		writeU32(header, 0, image.width);
		writeU32(header, 4, image.height);
		header[8] = 8;
		header[9] = 6;
		const chunks = [
			createChunk("IHDR", header),
			createChunk("IDAT", deflate(raw)),
			createChunk("IEND", new Uint8Array(0))
		];
		let length = signature.length;
		for (const chunk of chunks) {
			length += chunk.length;
		}
		const result = new Uint8Array(length);
		result.set(signature, 0);
		let offset = signature.length;
		for (const chunk of chunks) {
			result.set(chunk, offset);
			offset += chunk.length;
		}
		return result;
	}

	function checkSignature(data: Uint8Array): void {
		if (data.length < signature.length) {
			throw new Error("not a PNG file");
		}
		for (let i = 0; i < signature.length; ++i) {
			if (data[i] != signature[i]) {
				throw new Error("not a PNG file");
			}
		}
	}

	function readHeader(data: Uint8Array) {
		const result = { width: 0, height: 0, bitDepth: 0, colorType: 0, interlace: 0 };
		if (data.length < 33) {
			throw new Error("truncated PNG header");
		}
		result.width = readU32(data, 16);
		result.height = readU32(data, 20);
		result.bitDepth = data[24];
		result.colorType = data[25];
		result.interlace = data[28];
		return result;
	}

	// The image data sits in one or more IDAT chunks, joined before inflating.
	function readPixels(data: Uint8Array, header: { width: number, height: number }): Uint8Array {
		const parts: Uint8Array[] = [];
		let length = 0;
		let position = 8;
		while (position + 8 <= data.length) {
			const size = readU32(data, position);
			const kind = readKind(data, position + 4);
			const body = position + 8;
			if (kind == "IDAT") {
				parts.push(data.subarray(body, body + size));
				length += size;
			}
			if (kind == "IEND") {
				break;
			}
			position = body + size + 4;
		}
		if (parts.length == 0) {
			throw new Error("PNG has no image data");
		}
		const result = new Uint8Array(length);
		let offset = 0;
		for (const part of parts) {
			result.set(part, offset);
			offset += part.length;
		}
		return result;
	}

	function readKind(data: Uint8Array, position: number): string {
		return String.fromCharCode(data[position], data[position + 1], data[position + 2], data[position + 3]);
	}

	function channelCount(colorType: number): number {
		switch (colorType) {
			case 0:
				return 1;
			case 2:
				return 3;
			case 4:
				return 2;
			case 6:
				return 4;
		}
		throw new Error(`unsupported PNG color type ${colorType}`);
	}

	function applyFilter(line: Uint8Array, previous: Uint8Array, filter: number, channels: number): void {
		switch (filter) {
			case 0:
				return;
			case 1:
				for (let i = channels; i < line.length; ++i) {
					line[i] = (line[i] + line[i - channels]) & 255;
				}
				return;
			case 2:
				for (let i = 0; i < line.length; ++i) {
					line[i] = (line[i] + previous[i]) & 255;
				}
				return;
			case 3:
				for (let i = 0; i < line.length; ++i) {
					const left = i >= channels ? line[i - channels] : 0;
					line[i] = (line[i] + ((left + previous[i]) >>> 1)) & 255;
				}
				return;
			case 4:
				for (let i = 0; i < line.length; ++i) {
					const left = i >= channels ? line[i - channels] : 0;
					const above = previous[i];
					const corner = i >= channels ? previous[i - channels] : 0;
					line[i] = (line[i] + paeth(left, above, corner)) & 255;
				}
				return;
		}
		throw new Error(`unsupported PNG filter ${filter}`);
	}

	function paeth(left: number, above: number, corner: number): number {
		const estimate = left + above - corner;
		const distanceLeft = Math.abs(estimate - left);
		const distanceAbove = Math.abs(estimate - above);
		const distanceCorner = Math.abs(estimate - corner);
		if (distanceLeft <= distanceAbove && distanceLeft <= distanceCorner) {
			return left;
		}
		if (distanceAbove <= distanceCorner) {
			return above;
		}
		return corner;
	}

	// Every layout is expanded to RGBA, so the rest of the code sees one shape.
	function writeRow(target: Uint8Array, line: Uint8Array, y: number, width: number, colorType: number, channels: number): void {
		const rowOffset = y * width * 4;
		for (let x = 0; x < width; ++x) {
			const offset = rowOffset + x * 4;
			const source = x * channels;
			switch (colorType) {
				case 0:
					target[offset] = target[offset + 1] = target[offset + 2] = line[source];
					target[offset + 3] = 255;
					break;
				case 2:
					target[offset] = line[source];
					target[offset + 1] = line[source + 1];
					target[offset + 2] = line[source + 2];
					target[offset + 3] = 255;
					break;
				case 4:
					target[offset] = target[offset + 1] = target[offset + 2] = line[source];
					target[offset + 3] = line[source + 1];
					break;
				case 6:
					target[offset] = line[source];
					target[offset + 1] = line[source + 1];
					target[offset + 2] = line[source + 2];
					target[offset + 3] = line[source + 3];
					break;
			}
		}
	}

	function readU32(data: Uint8Array, position: number): number {
		return ((data[position] << 24) | (data[position + 1] << 16) | (data[position + 2] << 8) | data[position + 3]) >>> 0;
	}

	function writeU32(data: Uint8Array, position: number, value: number): void {
		data[position] = (value >>> 24) & 255;
		data[position + 1] = (value >>> 16) & 255;
		data[position + 2] = (value >>> 8) & 255;
		data[position + 3] = value & 255;
	}

	function createChunk(kind: string, body: Uint8Array): Uint8Array {
		const result = new Uint8Array(body.length + 12);
		writeU32(result, 0, body.length);
		for (let i = 0; i < 4; ++i) {
			result[4 + i] = kind.charCodeAt(i);
		}
		result.set(body, 8);
		writeU32(result, body.length + 8, crc32(result.subarray(4, body.length + 8)));
		return result;
	}

	let crcTable: Uint32Array = null;

	function crc32(data: Uint8Array): number {
		if (crcTable == null) {
			crcTable = new Uint32Array(256);
			for (let i = 0; i < 256; ++i) {
				let value = i;
				for (let bit = 0; bit < 8; ++bit) {
					if (value & 1) {
						value = 0xedb88320 ^ (value >>> 1);
					} else {
						value = value >>> 1;
					}
				}
				crcTable[i] = value;
			}
		}
		let result = 0xffffffff;
		for (let i = 0; i < data.length; ++i) {
			result = crcTable[(result ^ data[i]) & 255] ^ (result >>> 8);
		}
		return (result ^ 0xffffffff) >>> 0;
	}
}
