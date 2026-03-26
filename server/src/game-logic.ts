import { randomUUID } from "node:crypto";
import {
	AlreadyAnsweredError,
	GameNotInProgressError,
	GameNotWaitingError,
	NotHostError,
	ValidationError,
} from "./errors.js";
import type { Game, Question, User } from "./types.js";

export function generateCode(existing: Map<string, Game>): string {
	const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
	let code: string;
	do {
		code = Array.from(
			{ length: 6 },
			() => chars[Math.floor(Math.random() * chars.length)],
		).join("");
	} while ([...existing.values()].some((g) => g.code === code));
	return code;
}

export function createGame(
	hostId: string,
	questions: Question[],
	existingGames: Map<string, Game>,
): Game {
	const code = generateCode(existingGames);
	return {
		id: randomUUID(),
		code,
		hostId,
		questions,
		players: [],
		currentQuestion: -1,
		status: "waiting",
		playerAnswers: new Map(),
		questionResolved: false,
	};
}

export function addPlayerToGame(game: Game, user: User): void {
	if (game.status !== "waiting") throw new GameNotWaitingError();

	const alreadyIn = game.players.some((p) => p.index === user.index);
	if (alreadyIn) return;

	game.players.push({
		name: user.name,
		index: user.index,
		score: 0,
		ws: user.ws,
	});
}

export function startGame(game: Game, requesterId: string): void {
	if (game.hostId !== requesterId) throw new NotHostError();
	if (game.status !== "waiting") throw new GameNotWaitingError();
	if (game.players.length === 0) {
		throw new ValidationError("Cannot start game with no players");
	}

	game.status = "in_progress";
	game.currentQuestion = 0;
	game.playerAnswers.clear();
	game.questionStartTime = Date.now();
	game.questionResolved = false;
}

export function submitAnswer(
	game: Game,
	playerId: string,
	questionIndex: number,
	answerIndex: number,
): void {
	if (game.status !== "in_progress") throw new GameNotInProgressError();

	if (game.questionResolved)
		throw new ValidationError("Question already resolved");

	if (questionIndex !== game.currentQuestion) {
		throw new ValidationError("Answer is for wrong question");
	}

	const player = game.players.find((p) => p.index === playerId);
	if (!player) throw new ValidationError("Player not in game");

	if (player.index === game.hostId)
		throw new ValidationError("Host cannot answer");

	const question = game.questions[game.currentQuestion];
	if (answerIndex < 0 || answerIndex >= question.options.length) {
		throw new ValidationError("Invalid answer index");
	}

	if (game.playerAnswers.has(playerId)) throw new AlreadyAnsweredError();

	if (game.questionStartTime) {
		const deadline = game.questionStartTime + question.timeLimitSec * 1000;
		if (Date.now() > deadline + 200) {
			throw new ValidationError("Too late to answer");
		}
	}

	game.playerAnswers.set(playerId, {
		answerIndex,
		timestamp: Date.now(),
	});
}

export type PlayerResult = {
	name: string;
	answered: boolean;
	correct: boolean;
	pointsEarned: number;
	totalScore: number;
};

export function resolveQuestion(game: Game): PlayerResult[] {
	if (game.questionResolved) return [];

	if (game.questionTimer) {
		clearTimeout(game.questionTimer);
		game.questionTimer = undefined;
	}

	if (game.questionTimer) {
		clearTimeout(game.questionTimer);
		game.questionTimer = undefined;
	}

	const question = game.questions[game.currentQuestion];
	const results: PlayerResult[] = [];

	for (const player of game.players) {
		const answer = game.playerAnswers.get(player.index);
		const answered = answer !== undefined;
		const correct = answered && answer.answerIndex === question.correctIndex;

		let pointsEarned = 0;

		if (correct && game.questionStartTime) {
			const timeLimitMs = question.timeLimitSec * 1000;
			const elapsed = answer.timestamp - game.questionStartTime;
			const timeRemaining = Math.max(0, timeLimitMs - elapsed);
			pointsEarned = Math.round(1000 * (timeRemaining / timeLimitMs));
		}

		player.score += pointsEarned;

		results.push({
			name: player.name,
			answered,
			correct,
			pointsEarned,
			totalScore: player.score,
		});
	}

	return results;
}

export function advanceQuestion(game: Game): boolean {
	game.playerAnswers.clear();
	game.questionResolved = false;
	game.currentQuestion += 1;

	if (game.currentQuestion >= game.questions.length) {
		game.status = "finished";
		return false;
	}

	game.questionStartTime = Date.now();
	return true;
}

export function getScoreboard(
	game: Game,
): Array<{ name: string; score: number; rank: number }> {
	return [...game.players]
		.sort((a, b) => b.score - a.score)
		.map((p, i) => ({ name: p.name, score: p.score, rank: i + 1 }));
}

export function allPlayersAnswered(game: Game): boolean {
	const playersWhoMustAnswer = game.players.filter(
		(p) => p.index !== game.hostId,
	);
	if (playersWhoMustAnswer.length === 0) return false;
	const result = playersWhoMustAnswer.every((p) =>
		game.playerAnswers.has(p.index),
	);
	return result;
}

export function removePlayerFromGame(
	game: Game,
	playerId: string,
): { wasInGame: boolean; shouldResolve: boolean } {
	const wasInGame = game.players.some((p) => p.index === playerId);
	if (!wasInGame) return { wasInGame: false, shouldResolve: false };

	game.players = game.players.filter((p) => p.index !== playerId);
	game.playerAnswers.delete(playerId);

	if (game.players.length === 0 && game.status === "in_progress") {
		if (game.questionTimer) clearTimeout(game.questionTimer);
		game.status = "finished";
		return { wasInGame: true, shouldResolve: false };
	}

	const shouldResolve =
		game.status === "in_progress" &&
		!game.questionResolved &&
		allPlayersAnswered(game);

	return { wasInGame: true, shouldResolve };
}
