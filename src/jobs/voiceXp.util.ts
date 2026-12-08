import { ChannelType, type Guild, type VoiceState } from "discord.js";
import { LEVELLING } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { awardVoiceXp, getLevelSettings } from "@database/repositories/levelRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import {
	applyLevelRewards,
	earnsXp,
	levelUpMessage,
	multiplierFor,
	normaliseSettings,
	voiceXpAmount,
} from "@lib/levelling";
import { atRate } from "@testify/shared";

let mutedRun = 0;

export async function awardVoiceXpForGuild(guild: Guild, client: TestifyClient, run: number = mutedRun): Promise<void> {
	const config = normaliseSettings(await getLevelSettings(guild.id));
	if (!config.enabled || !config.voiceXp) return;

	const tuning = await getTuning(guild.id);
	const byChannel = new Map<string, VoiceState[]>();
	for (const state of guild.voiceStates.cache.values()) {
		if (state.channelId === null) continue;
		const current = byChannel.get(state.channelId) ?? [];
		current.push(state);
		byChannel.set(state.channelId, current);
	}

	for (const [channelId, states] of byChannel) {
		if (channelId === guild.afkChannelId) continue;
		const channel = guild.channels.cache.get(channelId);
		if (channel?.type !== ChannelType.GuildVoice && channel?.type !== ChannelType.GuildStageVoice) continue;

		const qualifying = states.filter((state) => {
			const member = state.member;
			if (member === null || member.user.bot) return false;
			if (state.selfDeaf || state.serverDeaf) return false;
			const until = member.communicationDisabledUntilTimestamp;
			if (until !== null && until > Date.now()) return false;
			if (!earnsXp(config, channelId, [...member.roles.cache.keys()])) return false;
			return true;
		});

		if (qualifying.length < 2) continue;

		await Promise.all(
			qualifying.map(async (state) => {
				const member = state.member;
				if (member === null) return;
				const roleIds = [...member.roles.cache.keys()];
				const muted = state.suppress === true || state.selfMute === true || state.serverMute === true;
				const base = muted ? voiceXpAmount(LEVELLING.voiceXpPerMinute, true, run) : LEVELLING.voiceXpPerMinute;
				const amount = atRate(base * multiplierFor(config, roleIds), tuning.xpRate);
				const result = await awardVoiceXp(guild.id, member.id, amount);
				if (!result.levelledUp) return;

				await applyLevelRewards(member, config, result.record.level, client.logger);
				if (!config.announce) return;
				if (!channel.isTextBased() || !channel.isSendable()) return;

				await channel
					.send({
						content: levelUpMessage(member.id, result.record.level),
						allowedMentions: { users: [member.id] },
					})
					.catch(() => undefined);
			}),
		);
	}
}

export async function awardPassiveVoiceXp(client: TestifyClient): Promise<void> {
	if (client.paused) return;
	mutedRun += 1;
	await Promise.all([...client.guilds.cache.values()].map((guild) => awardVoiceXpForGuild(guild, client, mutedRun)));
}
