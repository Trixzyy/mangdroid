import { setTimeout as sleep } from "node:timers/promises";
import mongoose from "mongoose";
import { MINUTE_MS } from "@config/constants";
import { toError } from "@core/errors";
import { type Logger } from "@core/logger";

/** MongoDB finishes an index only once every member of a replica set has it, so one that is down would hold the login. */
const LONGEST_WAIT_MS = MINUTE_MS;

/** Waited for before login: a unique index is what stops two first writes at once from making two records. */
export async function buildIndexes(logger: Pick<Logger, "warn">, longestWaitMs = LONGEST_WAIT_MS): Promise<void> {
	const built = Promise.all(
		Object.values(mongoose.models).map(async (model) => {
			try {
				await model.init();
			} catch (error) {
				const { name } = model.collection;
				logger.warn(
					{ err: toError(error), collection: name },
					`[DATABASE] Could not build an index on ${name}, so its records may be saved twice or read slowly.`,
				);
			}
		}),
	).then(() => true);
	if (await Promise.race([built, sleep(longestWaitMs, false, { ref: false })])) return;

	logger.warn("[DATABASE] The database is still building its indexes. The bot starts without waiting any longer.");
}
