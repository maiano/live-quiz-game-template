import { ValidationError } from "./errors.js";
import type {
	AnswerData,
	CreateGameData,
	JoinGameData,
	Question,
	RegData,
	StartGameData,
	WSMessage,
} from "./types.js";

export function parseMessage(raw: string): WSMessage {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw new ValidationError("Message must be valid JSON");
	}

	if (typeof parsed !== "object" || parsed === null) {
		throw new ValidationError("Message must be an object");
	}

	const msg = parsed as Record<string, unknown>;

	if (typeof msg.type !== "string") {
		throw new ValidationError("Message must have string type");
	}

	let data = msg.data;
	if (typeof data === "string") {
		try {
			data = JSON.parse(data);
		} catch {
			throw new ValidationError("data must be valid JSON");
		}
	}

	return { type: msg.type, data, id: 0 };
}

function assertObject(data: unknown): Record<string, unknown> {
	if (typeof data !== "object" || data === null) {
		throw new ValidationError("data must be an object");
	}
	return data as Record<string, unknown>;
}

function assertString(value: unknown, field: string): string {
	if (typeof value !== "string" || value.trim().length === 0) {
		throw new ValidationError(`${field} must be a non-empty string`);
	}
	return value.trim();
}

function assertNumber(value: unknown, field: string): number {
	if (typeof value !== "number" || !Number.isFinite(value)) {
		throw new ValidationError(`${field} must be a number`);
	}
	return value;
}

function assertInteger(value: unknown, field: string): number {
	const n = assertNumber(value, field);
	if (!Number.isInteger(n)) {
		throw new ValidationError(`${field} must be an integer`);
	}
	return n;
}

export function parseRegData(data: unknown): RegData {
	const d = assertObject(data);
	return {
		name: assertString(d.name, "name"),
		password: assertString(d.password, "password"),
	};
}

export function parseCreateGameData(data: unknown): CreateGameData {
	const d = assertObject(data);

	if (!Array.isArray(d.questions) || d.questions.length === 0) {
		throw new ValidationError("questions must be a non-empty array");
	}

	return {
		questions: d.questions.map((q, i) => parseQuestion(q, i)),
	};
}

function parseQuestion(q: unknown, index: number): Question {
	const d = assertObject(q);
	const prefix = `questions[${index}]`;

	const text = assertString(d.text, `${prefix}.text`);

	if (!Array.isArray(d.options) || d.options.length !== 4) {
		throw new ValidationError(
			`${prefix}.options must be array of exactly 4 strings`,
		);
	}
	const options = (d.options as unknown[]).map((o, i) =>
		assertString(o, `${prefix}.options[${i}]`),
	);

	const correctIndex = assertInteger(d.correctIndex, `${prefix}.correctIndex`);
	if (correctIndex < 0 || correctIndex > 3) {
		throw new ValidationError(`${prefix}.correctIndex must be 0-3`);
	}

	const timeLimitSec = assertInteger(d.timeLimitSec, `${prefix}.timeLimitSec`);
	if (timeLimitSec < 1 || timeLimitSec > 300) {
		throw new ValidationError(`${prefix}.timeLimitSec must be 1-300`);
	}

	return { text, options, correctIndex, timeLimitSec };
}

export function parseJoinGameData(data: unknown): JoinGameData {
	const d = assertObject(data);
	return { code: assertString(d.code, "code") };
}

export function parseStartGameData(data: unknown): StartGameData {
	const d = assertObject(data);
	return { gameId: assertString(d.gameId, "gameId") };
}

export function parseAnswerData(data: unknown): AnswerData {
	const d = assertObject(data);
	return {
		gameId: assertString(d.gameId, "gameId"),
		questionIndex: assertInteger(d.questionIndex, "questionIndex"),
		answerIndex: assertInteger(d.answerIndex, "answerIndex"),
	};
}
