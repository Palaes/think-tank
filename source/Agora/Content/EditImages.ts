/// <reference path="../../Common/Globals.ts" />
/// <reference path="../Workshop/ImageWorkshop.ts" />
/// <reference path="ContentUtil.ts" />

namespace EditImages {
	export async function handleImages(requestData: any, response: any): Promise<string[]> {
		return listImages();
	}

	export async function handleImage(requestData: any, response: any): Promise<any> {
		if (requestData.summarize) {
			response.writeHead(200, CTTEXT);
			await summarizeImage(requestData.name, response);
			response.end();
			return;
		}
		if (requestData.upload) {
			return uploadImage(requestData.ext, requestData.data);
		}
		if (requestData.rename) {
			return renameImage(requestData.oldName, requestData.newName);
		}
		if (requestData.remove) {
			return removeImage(requestData.name);
		}
		if (requestData.entry == null) {
			return readImageEntry(requestData.name);
		}
		return writeImageEntry(requestData.name, requestData.entry);
	}

	export async function listImages(): Promise<string[]> {
		return ImageWorkshop.listImages();
	}

	export async function readImageEntry(name: string): Promise<any> {
		return ImageWorkshop.readCatalogueEntry(name);
	}

	export async function writeImageEntry(name: string, entry: any): Promise<any> {
		return ImageWorkshop.writeCatalogueEntry(name, entry);
	}

	export async function uploadImage(ext: string, data: string): Promise<any> {
		return ImageWorkshop.uploadImage(ext, data);
	}

	export async function renameImage(oldName: string, newName: string): Promise<string> {
		return ImageWorkshop.renameImage(oldName, newName);
	}

	export async function removeImage(name: string): Promise<string> {
		return ImageWorkshop.removeImage(name);
	}

	export async function summarizeImage(name: string, response: any): Promise<ImageCatalogueEntry> {
		return ContentUtil.summarizeWith(response, params => ImageWorkshop.summarizeImage(params, name));
	}
}
