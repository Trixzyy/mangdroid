import { type User } from "discord.js";
import { animatedIcon } from "@core/emoji";
import { lookAtAccount } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { readContracts } from "@lib/economy/contractActions.util";
import { openQuests } from "@lib/economy/questActions.util";
import { statsCard } from "@lib/economy/statsCard.util";
import { todayScreen } from "@lib/economy/todayScreen.util";

/** Reads what the stats card and Today show, for the command and the buttons that lead from one to the other. */

export async function readStats(guildId: string, target: User, viewerId: string): Promise<ContainerMessage> {
	const [account, tuning] = await Promise.all([lookAtAccount(guildId, target.id), getTuning(guildId)]);
	return statsCard(
		{
			account,
			username: target.username,
			avatarUrl: target.displayAvatarURL(),
			own: target.id === viewerId,
			tuning,
			now: Date.now(),
		},
		viewerId,
	);
}

export async function readToday(guildId: string, userId: string): Promise<ContainerMessage> {
	const now = Date.now();
	const { account, granted, steps } = await openQuests(guildId, userId, now);
	const [contract, tuning, { opened }] = await Promise.all([
		readContracts(guildId, account, now),
		getTuning(guildId),
		lookAtAccount(guildId, userId),
	]);
	const paid = [...granted.map(({ name }) => `${animatedIcon("trophy")} Achievement: **${name}**.`), steps].filter(
		(line) => line !== "",
	);
	return todayScreen(
		{ account, opened, contract, tuning, now, ...(paid.length === 0 ? {} : { note: paid.join("\n") }) },
		userId,
	);
}
