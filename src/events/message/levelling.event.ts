import { randomInt } from "node:crypto";
import { LEVELLING } from "@config/constants";
import { defineMessageHandler } from "@core/message";
import { awardXp, getLevelSettings } from "@database/repositories/levelRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { recordAction } from "@lib/bot";
import { canPostNow } from "@lib/discord";
import { applyLevelRewards, earnsXp, levelUpMessage, multiplierFor, normaliseSettings } from "@lib/levelling";
import { atRate } from "@testify/shared";

export default defineMessageHandler({
	name: "levelling",
	order: 40,
	async run(message, client) {
		if (!message.guild || message.member === null) return;

		const config = normaliseSettings(await getLevelSettings(message.guild.id));
		const roleIds = [...message.member.roles.cache.keys()];
		const channelId = message.channel.isThread() ? (message.channel.parentId ?? message.channelId) : message.channelId;
		if (!earnsXp(config, channelId, roleIds)) return;

		const tuning = await getTuning(message.guild.id);
		const base = randomInt(LEVELLING.xpPerMessageMin, LEVELLING.xpPerMessageMax + 1) * multiplierFor(config, roleIds);
		const amount = atRate(base, tuning.xpRate);
		const result = await awardXp(message.guild.id, message.author.id, amount, tuning.xpCooldownSeconds * 1_000);
		if (!result?.levelledUp) return;
		recordAction(client, "level_up", message.guild.id);

		const level = result.record.level;
		await applyLevelRewards(message.member, config, level, client.logger);

		if (!config.announce) return;

		const target =
			config.levelUpChannelId === null
				? message.channel
				: await client.channels.fetch(config.levelUpChannelId).catch(() => null);

		if (!target?.isTextBased() || !target.isSendable() || !canPostNow(target)) return;

		await target.send({
			content: levelUpMessage(message.author.id, level),
			allowedMentions: { users: [message.author.id] },
		});
	},
});
