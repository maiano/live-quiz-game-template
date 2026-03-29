import { WebSocket } from "ws";
import type { Game, User } from "./types.js";

function send(ws: WebSocket, type: string, data: unknown): void {
	if (ws.readyState !== WebSocket.OPEN) return;
	ws.send(JSON.stringify({ type, data, id: 0 }));
}

export function sendToUser(user: User, type: string, data: unknown): void {
	if (!user.ws) return;
	send(user.ws, type, data);
}

export function sendToSocket(ws: WebSocket, type: string, data: unknown): void {
	send(ws, type, data);
}

export function broadcastToGame(game: Game, type: string, data: unknown): void {
	const message = JSON.stringify({ type, data, id: 0 });
	for (const player of game.players) {
		if (player.ws && player.ws.readyState === WebSocket.OPEN) {
			player.ws.send(message);
		}
	}
}

export function broadcastToGameExcept(
	game: Game,
	excludeIndex: string,
	type: string,
	data: unknown,
): void {
	const message = JSON.stringify({ type, data, id: 0 });
	for (const player of game.players) {
		if (player.index === excludeIndex) continue;
		if (player.ws && player.ws.readyState === WebSocket.OPEN) {
			player.ws.send(message);
		}
	}
}

export function buildPlayersList(
	game: Game,
): Array<{ name: string; index: string; score: number }> {
	return game.players.map((p) => ({
		name: p.name,
		index: p.index,
		score: p.score,
	}));
}
