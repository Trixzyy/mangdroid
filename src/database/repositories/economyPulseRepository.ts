import { EconomyPulseEntry } from "@database/models/economyPulse.schema";
import { lockedGuilds } from "@database/repositories/economyLockRepository";
import { liquidByServer } from "@database/repositories/economyRepository";
import { LIVE_ECONOMY } from "@testify/shared";

/** Each server's hourly total. Why only the total, and only with enough accounts, is in `docs/conventions/dashboard/live-economy.md`. */

/** Counts every server that is open and has enough accounts, once for the hour given. */
export async function writePulses(hour: Date): Promise<void> {
	const totals = await liquidByServer(await lockedGuilds(), LIVE_ECONOMY.leastAccounts);
	if (totals.length === 0) return;

	await EconomyPulseEntry.bulkWrite(
		totals.map(({ guildId, liquid }) => ({
			updateOne: {
				filter: { _id: `${guildId}:${hour.toISOString()}` },
				update: { $setOnInsert: { guildId, at: hour, liquid } },
				upsert: true,
			},
		})),
		{ ordered: false },
	);
}

export async function pulsesSince(guildId: string, since: Date): Promise<{ at: Date; liquid: number }[]> {
	return EconomyPulseEntry.find({ guildId, at: { $gte: since } })
		.select({ _id: 0, at: 1, liquid: 1 })
		.sort({ at: 1 })
		.lean<{ at: Date; liquid: number }[]>()
		.exec();
}

export async function purgePulses(guildId: string): Promise<void> {
	await EconomyPulseEntry.deleteMany({ guildId }).exec();
}
