import { type User } from "discord.js";
import { lookAtAccount } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { cooldownsCard, statsCard } from "@lib/economy/statsCard.util";

/** Reads what the stats card and its cooldowns show, for the command and the button that flips between them. */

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

export async function readCooldowns(guildId: string, userId: string): Promise<ContainerMessage> {
	const [account, tuning] = await Promise.all([lookAtAccount(guildId, userId), getTuning(guildId)]);
	return cooldownsCard({ account, tuning, now: Date.now() }, userId);
}
