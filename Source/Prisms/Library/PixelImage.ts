// A plain image in memory, RGBA with 8 bits per channel.
interface PixelImage {
	width: number;
	height: number;
	pixels: Uint8Array;
}
