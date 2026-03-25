export class AppError extends Error {
	constructor(
		message: string,
		public readonly code: string,
	) {
		super(message);
		this.name = "AppError";
	}
}

export class NotAuthenticatedError extends AppError {
	constructor() {
		super("You must register first", "NOT_AUTHENTICATED");
		this.name = "NotAuthenticatedError";
	}
}

export class GameNotFoundError extends AppError {
	constructor() {
		super("Game not found", "GAME_NOT_FOUND");
		this.name = "GameNotFoundError";
	}
}

export class NotHostError extends AppError {
	constructor() {
		super("Only host can perform this action", "NOT_HOST");
		this.name = "NotHostError";
	}
}

export class ValidationError extends AppError {
	constructor(message: string) {
		super(message, "VALIDATION_ERROR");
		this.name = "ValidationError";
	}
}

export class GameNotWaitingError extends AppError {
	constructor() {
		super("Game is not in waiting state", "GAME_NOT_WAITING");
		this.name = "GameNotWaitingError";
	}
}

export class GameNotInProgressError extends AppError {
	constructor() {
		super("Game is not in progress", "GAME_NOT_IN_PROGRESS");
		this.name = "GameNotInProgressError";
	}
}

export class AlreadyAnsweredError extends AppError {
	constructor() {
		super("Already answered this question", "ALREADY_ANSWERED");
		this.name = "AlreadyAnsweredError";
	}
}
