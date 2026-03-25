import "dotenv/config";
import { WebSocketServer } from "ws";
import { sendToSocket } from "./broadcaster.js";
import { AppError } from "./errors.js";
import { handleDisconnect, handleMessage } from "./handlers.js";
import { parseMessage } from "./message-parser.js";
import type { Game, User } from "./types.js";

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

const users = new Map<string, User>();
const games = new Map<string, Game>();

const wss = new WebSocketServer({ port: PORT });

console.log(`WebSocket server started on ws://localhost:${PORT}`);

wss.on("connection", (ws) => {
	console.log("Client connected, total:", wss.clients.size);

	ws.on("message", (raw) => {
		try {
			const { type, data } = parseMessage(raw.toString());

			handleMessage(type, data, { ws, users, games });
		} catch (error) {
			if (error instanceof AppError) {
				sendToSocket(ws, "error", {
					message: error.message,
					code: error.code,
				});
			} else if (error instanceof SyntaxError) {
				sendToSocket(ws, "error", {
					message: "Invalid JSON",
					code: "PARSE_ERROR",
				});
			} else {
				console.error("Unexpected error:", error);
				sendToSocket(ws, "error", {
					message: "Internal server error",
					code: "INTERNAL_ERROR",
				});
			}
		}
	});

	ws.on("close", () => {
		console.log("Client disconnected, total:", wss.clients.size);
		handleDisconnect(ws, { users, games });
	});

	ws.on("error", (err) => {
		console.error("WebSocket error:", err.message);
	});
});
