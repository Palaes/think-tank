/// <reference path="../Server/TodoUtil.ts" />

namespace EditTodos {
	export async function handleTodos(requestData: any, response: any): Promise<string[]> {
		return listTodos();
	}

	export async function handleTodo(requestData: any, response: any): Promise<any> {
		if (requestData.create) {
			return createTodo(requestData.name);
		}
		if (requestData.rename) {
			return renameTodo(requestData.oldName, requestData.newName);
		}
		if (requestData.remove) {
			return removeTodo(requestData.name);
		}
		if (requestData.content == null) {
			return readTodo(requestData.name);
		}
		return writeTodo(requestData.name, requestData.content);
	}

	export async function listTodos(): Promise<string[]> {
		return TodoUtil.listTodos();
	}

	export async function readTodo(name: string): Promise<string> {
		return TodoUtil.readTodo(name);
	}

	export async function writeTodo(name: string, content: string): Promise<string> {
		return TodoUtil.writeTodo(name, content);
	}

	export async function createTodo(name: string): Promise<string> {
		return TodoUtil.createTodo(name);
	}

	export async function renameTodo(oldName: string, newName: string): Promise<string> {
		return TodoUtil.renameTodo(oldName, newName);
	}

	export async function removeTodo(name: string): Promise<string> {
		return TodoUtil.removeTodo(name);
	}
}
