import { setTimeout as pause } from "node:timers/promises";
import { DAY_MS, MINUTE_MS, SECOND_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { moneyDay } from "@database/economyBook.util";
import { type MoneySnapshot } from "@database/models/economyDay.schema";
import {
	compareReading,
	readWealth,
	closeMoneyDay,
	serversToCount,
} from "@database/repositories/economySnapshotRepository";

/** Lets a change that was already on its way at midnight land on its own day first. */
const AFTER_MIDNIGHT_MS = 5 * MINUTE_MS;
const LOOKS = 5;

/** A payout between two records looks undelivered for a moment, so that is looked at again before it is believed. */
async function countServer(guildId: string, day: string, waitMs: number): Promise<MoneySnapshot> {
	let snapshot = await compareReading(guildId, day, await readWealth(guildId, day));
	for (let look = 1; look < LOOKS && (snapshot.undelivered ?? 0) !== 0; look += 1) {
		await pause(waitMs);
		snapshot = await compareReading(guildId, day, await readWealth(guildId, day));
	}
	return snapshot;
}

/** Closes the day that ended last in every server, comparing what is there with what was booked. */
export async function takeEconomySnapshots(
	client: TestifyClient,
	now: number = Date.now(),
	waitMs: number = 2 * SECOND_MS,
): Promise<void> {
	const day = moneyDay(now - AFTER_MIDNIGHT_MS - DAY_MS);
	for (const guildId of await serversToCount(day)) {
		try {
			const snapshot = await countServer(guildId, day, waitMs);
			if (!(await closeMoneyDay(guildId, day, snapshot))) continue;
			const { since, unreconciled, undelivered } = snapshot;
			if (unreconciled === null) continue;
			const { liquid, held, property } = unreconciled;
			if (liquid !== 0 || held !== 0 || property !== 0 || undelivered !== 0) {
				client.logger.warn(
					{ guildId, day, since, unreconciled, undelivered },
					"[ECONOMY] The money in this server does not match what was booked. The day's record keeps the difference.",
				);
			}
		} catch (error) {
			client.logger.warn(
				{ err: toError(error), guildId, day },
				"[ECONOMY] A server's money could not be counted yet. It is tried again.",
			);
		}
	}
}
