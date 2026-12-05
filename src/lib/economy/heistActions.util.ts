import { randomInt } from "node:crypto";
import { type EmbedBuilder } from "discord.js";
import { ECONOMY } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { adjustWallet, debitWallet, incrementCounters, setCooldown } from "@database/repositories/economyRepository";
import { embed } from "@lib/discord/embeds.util";
import { activeHeists } from "@lib/economy/heistState.util";
import { formatNumber } from "@lib/format/format.util";
import { type HeistState } from "./economy.types";

type HeistPost = (payload: { embeds: EmbedBuilder[] }) => Promise<unknown>;

export async function finishHeist(client: TestifyClient, guildId: string, post: HeistPost): Promise<boolean> {
	client.timers.stop(`heist:${guildId}`);

	const pending = activeHeists().get(guildId);
	if (!pending) return false;
	activeHeists().delete(guildId);

	if (pending.participants.size < ECONOMY.heistMinPlayers) {
		await post({
			embeds: [
				embed({
					category: "economy",
					title: "Heist called off",
					description: `Not enough people showed up. You need at least ${ECONOMY.heistMinPlayers}.`,
				}),
			],
		});
		return true;
	}

	await resolveHeist(post, pending);
	return true;
}

async function resolveHeist(post: HeistPost, state: HeistState): Promise<void> {
	const paid: string[] = [];
	for (const userId of state.participants) {
		const debited = await debitWallet(state.guildId, userId, state.stake);
		if (debited) paid.push(userId);
	}

	if (paid.length < ECONOMY.heistMinPlayers) {
		for (const userId of paid) await adjustWallet(state.guildId, userId, state.stake);
		await post({
			embeds: [
				embed({
					category: "economy",
					title: "Heist called off",
					description: "Too many of the crew could not cover the stake. Everyone has been refunded.",
				}),
			],
		});
		return;
	}

	const chance = Math.min(0.75, 0.3 + paid.length * 0.08);
	const succeeded = Math.random() < chance;
	const pot = state.stake * paid.length;

	for (const userId of paid) {
		await setCooldown(state.guildId, userId, "heist", new Date());
		await incrementCounters(state.guildId, userId, succeeded ? { heistSuccess: 1 } : { heistFailed: 1 });
	}

	if (!succeeded) {
		await post({
			embeds: [
				embed({
					category: "economy",
					title: "🚨 The heist failed",
					description: `Security caught the crew. The whole pot of **${formatNumber(pot)}** is gone.`,
					fields: [{ name: "Crew", value: paid.map((id) => `<@${id}>`).join(", ") }],
				}),
			],
		});
		return;
	}

	const multiplier = 1.5 + randomInt(0, 100) / 100;
	const payout = Math.floor((pot * multiplier) / paid.length);

	for (const userId of paid) await adjustWallet(state.guildId, userId, payout);

	await post({
		embeds: [
			embed({
				category: "economy",
				title: "💰 The heist succeeded",
				description: `The crew got away with **${formatNumber(payout * paid.length)}**.`,
				fields: [
					{ name: "Each member receives", value: formatNumber(payout), inline: true },
					{ name: "Crew", value: paid.map((id) => `<@${id}>`).join(", ") },
				],
			}),
		],
	});
}
