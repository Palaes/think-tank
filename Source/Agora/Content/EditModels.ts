/// <reference path="../Server/ModelUtil.ts" />

namespace EditModels {
	export async function handleModel(requestData: any, response: any): Promise<any> {
		if (requestData.create) {
			return createModel(requestData.name);
		}
		if (requestData.rename) {
			return renameModel(requestData.oldName, requestData.newName);
		}
		if (requestData.remove) {
			return removeModel(requestData.name);
		}
		if (requestData.model == null) {
			return readModel(requestData.name);
		}
		return writeModel(requestData.name, requestData.model);
	}

	export async function readModel(name: string): Promise<ModelSettings> {
		return ModelUtil.readModel(name);
	}

	export async function writeModel(name: string, model: ModelSettings): Promise<ModelSettings> {
		return ModelUtil.writeModel(name, model);
	}

	export async function createModel(name: string): Promise<string> {
		return ModelUtil.createModel(name);
	}

	export async function renameModel(oldName: string, newName: string): Promise<string> {
		return ModelUtil.renameModel(oldName, newName);
	}

	export async function removeModel(name: string): Promise<string> {
		return ModelUtil.removeModel(name);
	}
}
