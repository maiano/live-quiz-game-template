import type { WebSocket } from "ws";
import {
	broadcastToGame,
	buildPlayersList,
	sendToSocket,
	sendToUser,
} from "./broadcaster.js";
import { GameNotFoundError, NotAuthenticatedError } from "./errors.js";
import {
	addPlayerToGame,
	advanceQuestion,
	allPlayersAnswered,
	createGame,
	getScoreboard,
	removePlayerFromGame,
	resolveQuestion,
	startGame,
	submitAnswer,
} from "./game-logic.js";
import {
	parseAnswerData,
	parseCreateGameData,
	parseJoinGameData,
	parseRegData,
	parseStartGameData,
} from "./message-parser.js";
import type { Game, User } from "./types.js";

const RESULT_DELAY_MS = 3000;

type HandlerContext = {
	ws: WebSocket;
	users: Map<string, User>;
	games: Map<string, Game>;
};

function getAuthUser(ws: WebSocket, users: Map<string, User>): User {
	const user = [...users.values()].find((u) => u.ws === ws);
	if (!user) throw new NotAuthenticatedError();
	return user;
}

function getGame(gameId: string, games: Map<string, Game>): Game {
	const game = games.get(gameId);
	if (!game) throw new GameNotFoundError();
	return game;
}

function findPlayerGame(
	playerId: string,
	games: Map<string, Game>,
): Game | null {
	return (
		[...games.values()].find((g) =>
			g.players.some((p) => p.index === playerId),
		) ?? null
	);
}

function resolveAndAdvance(game: Game): void {
	if (game.questionResolved) return;

	const results = resolveQuestion(game);
	if (results.length === 0) return;

	game.questionResolved = true;

	if (game.questionTimer) {
		clearTimeout(game.questionTimer);
		game.questionTimer = undefined;
	}

	const questionIndex = game.currentQuestion;
	const correctIndex = game.questions[questionIndex].correctIndex;

	broadcastToGame(game, "question_result", {
		questionIndex,
		correctIndex,
		playerResults: results,
	});

	setTimeout(() => {
		if (game.status !== "in_progress") return;
		const hasMore = advanceQuestion(game);
		if (hasMore) {
			const q = game.questions[game.currentQuestion];
			broadcastToGame(game, "question", {
				questionNumber: game.currentQuestion + 1,
				totalQuestions: game.questions.length,
				text: q.text,
				options: q.options,
				timeLimitSec: q.timeLimitSec,
			});
			scheduleQuestionTimer(game);
		} else {
			broadcastToGame(game, "game_finished", {
				scoreboard: getScoreboard(game),
			});
		}
	}, RESULT_DELAY_MS);
}

function scheduleQuestionTimer(game: Game): void {
	if (game.questionTimer) {
		clearTimeout(game.questionTimer);
	}

	const question = game.questions[game.currentQuestion];

	game.questionTimer = setTimeout(() => {
		if (game.status === "in_progress" && !game.questionResolved) {
			resolveAndAdvance(game);
		}
	}, question.timeLimitSec * 1000);
}

export function handleReg(
	data: unknown,
	{ ws, users, games }: HandlerContext,
): void {
	const { name, password } = parseRegData(data);

	const existing = users.get(name);

	if (existing) {
		if (existing.password !== password) {
			sendToSocket(ws, "reg", {
				name,
				index: "",
				error: true,
				errorText: "Wrong password",
			});
			return;
		}

		existing.ws = ws;

		for (const game of games.values()) {
			const player = game.players.find((p) => p.index === existing.index);
			if (player) {
				player.ws = ws;
			}
		}
		sendToSocket(ws, "reg", {
			name: existing.name,
			index: existing.index,
			error: false,
			errorText: "",
		});
		return;
	}

	const index = crypto.randomUUID();
	const user: User = { name, password, index, ws };
	users.set(name, user);

	sendToSocket(ws, "reg", {
		name,
		index,
		error: false,
		errorText: "",
	});
}

export function handleCreateGame(
	data: unknown,
	{ ws, users, games }: HandlerContext,
): void {
	const user = getAuthUser(ws, users);
	const { questions } = parseCreateGameData(data);

	const game = createGame(user.index, questions, games);
	games.set(game.id, game);

	game.players.push({
		name: user.name,
		index: user.index,
		score: 0,
		ws: user.ws,
	});

	sendToUser(user, "game_created", {
		gameId: game.id,
		code: game.code,
	});
}

export function handleJoinGame(
	data: unknown,
	{ ws, users, games }: HandlerContext,
): void {
	const user = getAuthUser(ws, users);
	const { code } = parseJoinGameData(data);

	const game = [...games.values()].find((g) => g.code === code.toUpperCase());
	if (!game) throw new GameNotFoundError();

	const existingPlayer = game.players.find((p) => p.index === user.index);
	if (existingPlayer) {
		existingPlayer.ws = user.ws;
	} else {
		addPlayerToGame(game, user);
	}

	sendToUser(user, "game_joined", { gameId: game.id });

	broadcastToGame(game, "player_joined", {
		playerName: user.name,
		playerCount: game.players.length,
	});

	broadcastToGame(game, "update_players", buildPlayersList(game));
}

export function handleStartGame(
	data: unknown,
	{ ws, users, games }: HandlerContext,
): void {
	const user = getAuthUser(ws, users);
	const { gameId } = parseStartGameData(data);
	const game = getGame(gameId, games);

	startGame(game, user.index);

	const q = game.questions[game.currentQuestion];
	broadcastToGame(game, "question", {
		questionNumber: game.currentQuestion + 1,
		totalQuestions: game.questions.length,
		text: q.text,
		options: q.options,
		timeLimitSec: q.timeLimitSec,
	});

	scheduleQuestionTimer(game);
}

export function handleAnswer(
	data: unknown,
	{ ws, users, games }: HandlerContext,
): void {
	const user = getAuthUser(ws, users);
	const { gameId, questionIndex, answerIndex } = parseAnswerData(data);
	const game = getGame(gameId, games);

	submitAnswer(game, user.index, questionIndex, answerIndex);

	sendToUser(user, "answer_accepted", { questionIndex });
	if (allPlayersAnswered(game)) {
		resolveAndAdvance(game);
	}
}

export function handleDisconnect(
	ws: WebSocket,
	{ users, games }: Omit<HandlerContext, "ws">,
): void {
	const user = [...users.values()].find((u) => u.ws === ws);
	if (!user) return;
	user.ws = undefined;

	const game = findPlayerGame(user.index, games);
	if (!game) return;

	const { wasInGame, shouldResolve } = removePlayerFromGame(game, user.index);
	if (!wasInGame) return;

	broadcastToGame(game, "update_players", buildPlayersList(game));

	if (shouldResolve) {
		resolveAndAdvance(game);
	}
}

export function handleMessage(
	type: string,
	data: unknown,
	context: HandlerContext,
): void {
	switch (type) {
		case "reg":
			handleReg(data, context);
			break;
		case "create_game":
			handleCreateGame(data, context);
			break;
		case "join_game":
			handleJoinGame(data, context);
			break;
		case "start_game":
			handleStartGame(data, context);
			break;
		case "answer":
			handleAnswer(data, context);
			break;
		default:
			console.warn(`Unknown message type: ${type}`);
	}
}
