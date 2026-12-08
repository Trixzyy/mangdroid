import {
	type ActionRowBuilder,
	ButtonStyle,
	type EmbedBuilder,
	type MessageActionRowComponentBuilder,
} from "discord.js";
import { ECONOMY } from "@config/constants";
import { customId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import { type HeistRecord } from "@database/models/heist.schema";
import {
	adjustWallet,
	debitWallet,
	findAccount,
	incrementCounters,
	setCooldown,
} from "@database/repositories/economyRepository";
import {
	claimHeist,
	deleteHeist,
	findHeist,
	joinCrew,
	listHeists,
	openHeist,
	refundHeist,
	takeFromCrew,
} from "@database/repositories/heistRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { button, row } from "@lib/discord/components.util";
import { embed } from "@lib/discord/embeds.util";
import { HEIST_ID } from "@lib/economy/economy.constants";
import { type HeistView } from "@lib/economy/economy.types";
import { redrawOnce } from "@lib/economy/heistRedraw.util";
import { heistChanceWithPets, percentText, petEffects } from "@lib/economy/petEffects.util";
import { recordProgress } from "@lib/economy/questActions.util";
import { cooldownOf, heistChance, heistMultiplier } from "@lib/economy/rewards.util";
import { discordTime, formatDuration, formatNumber } from "@lib/format/format.util";

interface HeistPost {
	embeds: EmbedBuilder[];
	components: ActionRowBuilder<MessageActionRowComponentBuilder>[];
}

export function heistTimer(guildId: string): string {
	return `heist:${guildId}`;
}

export function viewOf(record: HeistRecord): HeistView {
	return {
		guildId: record.guildId,
		leaderId: record.leaderId,
		stake: record.stake,
		crew: record.crew.map((member) => member.userId),
		startsAt: record.startsAt.getTime(),
	};
}

function crewFields(view: HeistView): { name: string; value: string; inline?: boolean }[] {
	return [
		{ name: "Stake", value: `**${formatNumber(view.stake)}** each, held until it plays`, inline: true },
		{ name: "Crew", value: `${String(view.crew.length)} of ${String(ECONOMY.heistMaxPlayers)}`, inline: true },
		{ name: "Needs", value: `At least ${String(ECONOMY.heistMinPlayers)}`, inline: true },
		{ name: "In the crew", value: view.crew.map((id) => `<@${id}>`).join(", ") || "Nobody" },
	];
}

/** The heist's own message while the crew forms: who is in, the stake, when it starts, and the buttons. */
export function heistForming(view: HeistView): HeistPost {
	return {
		embeds: [
			embed({
				category: "economy",
				title: "🎭 A heist is forming",
				description:
					`<@${view.leaderId}> is putting a crew together. It starts ${discordTime(view.startsAt, "R")}, or when they press **Start now**.\n` +
					"-# Joining takes the stake from your wallet straight away. You get it back if the heist is called off.",
				fields: crewFields(view),
			}),
		],
		components: [
			row(
				button({ id: customId(HEIST_ID, "join", view.guildId), label: "Join the crew", style: ButtonStyle.Success }),
				button({
					id: customId(HEIST_ID, "start", view.guildId, view.leaderId),
					label: "Start now",
					style: ButtonStyle.Primary,
				}),
				button({
					id: customId(HEIST_ID, "calloff", view.guildId, view.leaderId),
					label: "Call it off",
					style: ButtonStyle.Secondary,
				}),
			),
		],
	};
}

/** The same message once the heist is over, with nothing left to press. */
export function heistClosed(view: HeistView, outcome: string): HeistPost {
	return {
		embeds: [embed({ category: "economy", title: "🎭 Heist", description: outcome, fields: crewFields(view) })],
		components: [],
	};
}

/** Claims the server's heist slot and takes the leader's stake into escrow, or explains why it cannot. */
export async function beginHeist(start: {
	guildId: string;
	channelId: string;
	leaderId: string;
	stake: number;
	now?: number;
}): Promise<HeistRecord> {
	const now = start.now ?? Date.now();
	const account = await findAccount(start.guildId, start.leaderId);
	const readyAt = (account?.lastHeist?.getTime() ?? 0) + cooldownOf("heist", await getTuning(start.guildId));
	if (now < readyAt) {
		throw new UserFacingError(`The heat has not died down. Try again in **${formatDuration(readyAt - now)}**.`);
	}

	const record = await openHeist({
		guildId: start.guildId,
		channelId: start.channelId,
		leaderId: start.leaderId,
		stake: start.stake,
		startsAt: new Date(now + ECONOMY.heistJoinWindowMs),
	});
	if (record === null) throw new UserFacingError("A heist is already being organised in this server.");

	if ((await debitWallet(start.guildId, start.leaderId, start.stake)) === null) {
		await deleteHeist(start.guildId);
		throw new UserFacingError(`You need **${formatNumber(start.stake)}** in your wallet to start this.`);
	}

	return record;
}

export type JoinOutcome =
	| { kind: "joined"; record: HeistRecord }
	| { kind: "finished" | "already" | "full" }
	| { kind: "broke"; stake: number }
	| { kind: "cooldown"; waitMs: number };

/** Puts somebody in the crew with their stake taken first, so nobody who joined can be dropped for being short later. */
export async function joinHeist(guildId: string, userId: string, now = Date.now()): Promise<JoinOutcome> {
	const heist = await findHeist(guildId);
	const why = whyNot(heist, userId);
	if (why !== null) return { kind: why };
	if (heist === null) return { kind: "finished" };

	const account = await findAccount(guildId, userId);
	const readyAt = (account?.lastHeist?.getTime() ?? 0) + cooldownOf("heist", await getTuning(guildId));
	if (now < readyAt) return { kind: "cooldown", waitMs: readyAt - now };

	if ((await debitWallet(guildId, userId, heist.stake)) === null) return { kind: "broke", stake: heist.stake };

	const record = await joinCrew(guildId, userId, ECONOMY.heistMaxPlayers);
	if (record !== null) return { kind: "joined", record };

	// Somebody filled it, started it or got in first meanwhile, so the stake goes straight back.
	await adjustWallet(guildId, userId, heist.stake);
	return { kind: whyNot(await findHeist(guildId), userId) ?? "full" };
}

function whyNot(heist: HeistRecord | null, userId: string): "finished" | "already" | "full" | null {
	if (heist?.status !== "forming") return "finished";
	if (heist.crew.some((member) => member.userId === userId)) return "already";
	if (heist.crew.length >= ECONOMY.heistMaxPlayers) return "full";
	return null;
}

/** What the person who pressed Join is told, privately. */
export function joinAnswer(outcome: JoinOutcome): string {
	switch (outcome.kind) {
		case "joined":
			return `You are in the crew. **${formatNumber(outcome.record.stake)}** has been taken from your wallet and is held until the heist plays. You get it back if it is called off.`;
		case "already":
			return "You are already part of this crew.";
		case "full":
			return "This crew is already full, so nothing was taken from your wallet.";
		case "finished":
			return "That heist has already finished.";
		case "broke":
			return `You need **${formatNumber(outcome.stake)}** in your wallet to join.`;
		case "cooldown":
			return `The heat has not died down for you. Try again in **${formatDuration(outcome.waitMs)}**.`;
	}
}

async function editMessage(client: TestifyClient, record: HeistRecord, message: HeistPost): Promise<void> {
	if (record.messageId === null) return;
	const channel = await client.channels.fetch(record.channelId).catch(() => null);
	if (!channel?.isTextBased()) return;
	await channel.messages.edit(record.messageId, { ...message, allowedMentions: { parse: [] } });
}

async function post(client: TestifyClient, record: HeistRecord, message: HeistPost): Promise<void> {
	const channel = await client.channels.fetch(record.channelId).catch(() => null);
	if (!channel?.isSendable()) return;
	await channel.send({ embeds: message.embeds, allowedMentions: { parse: [] } });
}

/** Brings the heist's message up to date; presses that land during an edit share one more edit, never one each. */
export async function redrawHeist(client: TestifyClient, guildId: string): Promise<void> {
	await redrawOnce(guildId, async () => {
		const record = await findHeist(guildId);
		if (record?.status !== "forming") return;
		await editMessage(client, record, heistForming(viewOf(record))).catch((error: unknown) => {
			client.logger.debug({ err: toError(error), guildId }, "[HEIST] Could not update the heist message.");
		});
	});
}

async function closeWith(
	client: TestifyClient,
	record: HeistRecord,
	view: HeistView,
	outcome: string,
	result: HeistPost,
): Promise<void> {
	await editMessage(client, record, heistClosed(view, outcome)).catch(() => undefined);
	await post(client, record, result).catch((error: unknown) => {
		client.logger.warn({ err: toError(error), guildId: record.guildId }, "[HEIST] Could not post how the heist went.");
	});
}

function calledOff(reason: string): HeistPost {
	return {
		embeds: [
			embed({
				category: "economy",
				title: "🎭 Heist called off",
				description: `${reason} Everybody's stake is back in their wallet.`,
			}),
		],
		components: [],
	};
}

/** Ends a forming heist and hands every stake back. */
export async function callOffHeist(client: TestifyClient, guildId: string, reason: string): Promise<boolean> {
	client.timers.stop(heistTimer(guildId));
	const record = await claimHeist(guildId);
	if (record === null) return false;

	await refundHeist(guildId);
	await closeWith(client, record, viewOf(record), `Called off. ${reason}`, calledOff(reason));
	return true;
}

/** The crew's odds with every member's pet counted, read as the heist plays. */
async function crewChance(guildId: string, crew: readonly string[]): Promise<{ odds: number; fromPets: number }> {
	const { petStrength } = await getTuning(guildId);
	const now = Date.now();
	const accounts = await Promise.all(crew.map((userId) => findAccount(guildId, userId)));
	const bonuses = accounts.map((account) => petEffects(account?.pet, now, petStrength)?.heistBonus ?? 0);
	const odds = heistChanceWithPets(crew.length, bonuses);
	return { odds, fromPets: Math.max(0, odds - heistChance(crew.length)) };
}

/** Plays a forming heist once; a timer and a press arriving together play it once between them. */
export async function playHeist(
	client: TestifyClient,
	guildId: string,
	roll: () => number = Math.random,
): Promise<void> {
	client.timers.stop(heistTimer(guildId));
	const record = await claimHeist(guildId);
	if (record === null) return;
	const view = viewOf(record);

	if (record.crew.length < ECONOMY.heistMinPlayers) {
		await refundHeist(guildId);
		const reason = `Not enough people joined. A heist needs at least ${String(ECONOMY.heistMinPlayers)}.`;
		await closeWith(client, record, view, `Called off. ${reason}`, calledOff(reason));
		return;
	}

	const crew = view.crew;
	const chance = await crewChance(guildId, crew);
	const succeeded = roll() < chance.odds;
	const payout = succeeded ? Math.floor(record.stake * heistMultiplier(roll())) : 0;

	const settled: string[] = [];
	for (const userId of crew) {
		// Taken off before paying, so a restart mid-payout refunds only whoever was not paid yet.
		if (!(await takeFromCrew(guildId, userId))) continue;
		if (succeeded) await adjustWallet(guildId, userId, payout);
		await setCooldown(guildId, userId, "heist", new Date());
		await incrementCounters(guildId, userId, succeeded ? { heistSuccess: 1 } : { heistFailed: 1 });
		await recordProgress(guildId, userId, "heist");
		settled.push(userId);
	}
	await deleteHeist(guildId);

	const crewField = { name: "Crew", value: settled.map((id) => `<@${id}>`).join(", ") };
	const oddsField = {
		name: "Odds",
		value:
			`${percentText(chance.odds * 100)}` +
			(chance.fromPets > 0 ? ` · pets added ${percentText(chance.fromPets * 100)}` : ""),
		inline: true,
	};
	const result: HeistPost = succeeded
		? {
				embeds: [
					embed({
						category: "economy",
						title: "💰 The heist succeeded",
						description: `The crew got away with **${formatNumber(payout * settled.length)}**.`,
						fields: [
							{ name: "Each member gets", value: `**${formatNumber(payout)}**`, inline: true },
							{ name: "Profit each", value: `+${formatNumber(payout - record.stake)}`, inline: true },
							oddsField,
							crewField,
						],
					}),
				],
				components: [],
			}
		: {
				embeds: [
					embed({
						category: "economy",
						title: "🚨 The heist failed",
						description: `Security caught the crew, and the pot of **${formatNumber(record.stake * settled.length)}** is gone.`,
						fields: [
							{ name: "Each member lost", value: formatNumber(record.stake), inline: true },
							oddsField,
							crewField,
						],
					}),
				],
				components: [],
			};

	await closeWith(client, record, view, succeeded ? "The crew got away with it." : "The crew was caught.", result);
}

/** A heist's timer lives in memory, so after a restart every heist still recorded is called off and refunded. */
export async function recoverHeists(client: TestifyClient): Promise<void> {
	for (const record of await listHeists()) {
		await refundHeist(record.guildId);
		const reason = "The bot restarted while it was forming.";
		await closeWith(client, record, viewOf(record), `Called off. ${reason}`, calledOff(reason));
	}
}
