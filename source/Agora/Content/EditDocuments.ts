/// <reference path="../../Common/Globals.ts" />
/// <reference path="../Workshop/DocumentWorkshop.ts" />
/// <reference path="ContentUtil.ts" />

namespace EditDocuments {
	export async function handleDocuments(requestData: any, response: any): Promise<DocumentInfo[]> {
		return listDocuments();
	}

	export async function listDocuments(): Promise<DocumentInfo[]> {
		return DocumentWorkshop.listDocuments();
	}

	export async function renameDocument(oldName: string, newName: string): Promise<DocumentInfo> {
		return DocumentWorkshop.renameDocument(oldName, newName);
	}

	export async function readDocumentEntry(name: string): Promise<DocumentEntry> {
		return DocumentWorkshop.readCatalogueEntry(name);
	}

	export async function writeDocumentEntry(name: string, entry: DocumentEntry): Promise<DocumentEntry> {
		return DocumentWorkshop.writeCatalogueEntry(name, entry);
	}

	export async function readDocumentFile(name: string, ext: string): Promise<string> {
		return DocumentWorkshop.readDocument(name, ext);
	}

	export async function summarizeDocument(name: string, response: any): Promise<DocumentEntry> {
		return ContentUtil.summarizeWith(response, params => DocumentWorkshop.summarizeDocument(params, name));
	}

	export async function uploadDocument(ext: string, data: string): Promise<DocumentInfo> {
		return DocumentWorkshop.uploadDocument(ext, data);
	}

	export async function removeDocument(name: string): Promise<string> {
		return DocumentWorkshop.removeDocument(name);
	}
}
