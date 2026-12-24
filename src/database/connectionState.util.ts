import mongoose from "mongoose";

/** Apart from `connection.ts`, which imports the errors, so that `ReadCache` can ask without importing itself. */
export const link = {
	everConnected: false,
	/** Set by `disconnectDatabase`, so the disconnect it asks for is not reported as a lost connection. */
	closing: false,
};

export function databaseConnected(): boolean {
	return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}

export function databaseLost(): boolean {
	return link.everConnected && !link.closing && !databaseConnected();
}

const RECONNECT_WAIT_MS = 1_500;
const RECONNECT_POLL_MS = 100;

let returning: Promise<boolean> | null = null;

/**
 * Gives a lost connection a moment to come back, as it does while a cluster picks a new primary. Everybody shares one
 * wait, so messages are handled in the order they were sent.
 */
export function databaseBack(): Promise<boolean> {
	if (returning === null && !databaseLost()) return Promise.resolve(true);

	returning ??= waitForDatabase().finally(() => (returning = null));
	return returning;
}

async function waitForDatabase(): Promise<boolean> {
	const giveUpAt = Date.now() + RECONNECT_WAIT_MS;
	while (databaseLost()) {
		if (Date.now() >= giveUpAt) return false;
		await new Promise((done) => setTimeout(done, RECONNECT_POLL_MS));
	}
	return true;
}
