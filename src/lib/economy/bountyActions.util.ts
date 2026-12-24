import {
	type ActionRowBuilder,
	ButtonStyle,
	type EmbedBuilder,
	type MessageActionRowComponentBuilder,
} from "discord.js";
import { BOUNTIES } from "@config/constants";
import type { IconName } from "@config/icons";
import { customId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { icon } from "@core/emoji";
import { toError, UserFacingError } from "@core/errors";
import { type BountyRecord, type RaidOutcome } from "@database/models/bounty.schema";
import {
	addToBounty,
	claimRaid,
	findBounty,
	finishRaid,
	joinRaid,
	listRaids,
	openRaid,
	takeRaider,
	takeRaidPoster,
	undoRaid,
} from "@database/repositories/bountyRepository";
import {
	addInventoryItem,
	adjustWallet,
	debitBank,
	debitWallet,
	findAccount,
	removeInventoryItem,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { button, row } from "@lib/discord/components.util";
import { embed } from "@lib/discord/embeds.util";
import {
	afterFee,
	bountiesRefusal,
	raidableAt,
	raidChance,
	raidStake,
	raidTake,
	shareEach,
} from "@lib/economy/bounty.util";
import { BOUNTY_ID } from "@lib/economy/economy.constants";
import { redrawOnce } from "@lib/economy/heistRedraw.util";
import { percentText, petEffects } from "@lib/economy/petEffects.util";
import { netWorthOf } from "@lib/economy/quests.util";
import { findShopItem } from "@lib/economy/shop.util";
import { escapeMarkdown, discordTime, formatDuration, formatMesos, formatNumber } from "@lib/format/format.util";

export const VAULT_LOCK_ID = "vault_lock";

interface Field {
	name: string;
	value: string;
	inline?: boolean;
}

interface RaidPost {
	embeds: EmbedBuilder[];
	components: ActionRowBuilder<MessageActionRowComponentBuilder>[];
}

/** What a raid's message shows, read from its record. */
export interface RaidView {
	guildId: string;
	targetId: string;
	leaderId: string;
	crew: { userId: string; stake: number }[];
	pot: number;
	startsAt: number;
}

export function raidTimer(guildId: string, targetId: string): string {
	return `bounty:${guildId}:${targetId}`;
}

export function raidView(record: BountyRecord): RaidView {
	const raid = record.raid;
	return {
		guildId: record.guildId,
		targetId: record.targetId,
		leaderId: raid?.leaderId ?? "",
		crew: (raid?.crew ?? []).map(({ userId, stake }) => ({ userId, stake })),
		pot: record.status === "raiding" ? record.pot : (raid?.pot ?? record.pot),
		startsAt: raid?.startsAt.getTime() ?? 0,
	};
}

/** Refuses with the reason when this server has bounties switched off. */
export async function requireBounties(guildId: string): Promise<void> {
	const refused = bountiesRefusal(await getTuning(guildId));
	if (refused !== null) throw new UserFacingError(refused);
}

/** Puts money on a member, taken from the poster's wallet first and handed back if the pot cannot take it. */
export async function placeBounty(place: {
	guildId: string;
	posterId: string;
	targetId: string;
	amount: number;
}): Promise<BountyRecord> {
	const { guildId, posterId, targetId, amount } = place;
	if (posterId === targetId) throw new UserFacingError("You cannot put a bounty on yourself.");
	if (amount < BOUNTIES.minAmount) {
		throw new UserFacingError(`A bounty starts at ${formatMesos(BOUNTIES.minAmount, { bold: true })}.`);
	}

	const target = await findAccount(guildId, targetId);
	if (target === null || netWorthOf(target) < BOUNTIES.minTargetWorth) {
		throw new UserFacingError(
			`Only members worth at least ${formatMesos(BOUNTIES.minTargetWorth, { bold: true })} can have a bounty on them.`,
		);
	}

	if ((await debitWallet(guildId, posterId, amount)) === null) {
		throw new UserFacingError(`You need ${formatMesos(amount, { bold: true })} in your wallet to post that.`);
	}

	const record = await addToBounty(guildId, targetId, posterId, amount);
	if (record === null) {
		await adjustWallet(guildId, posterId, amount);
		throw new UserFacingError("A raid on them is under way. Try again once it is over; your money is back.");
	}
	return record;
}

/** The direct message a target gets, which never says who posted. */
export function bountyNotice(serverName: string, amount: number, pot: number): string {
	return (
		`${icon("target")} Somebody has put a bounty of ${formatMesos(amount, { bold: true })} on you in **${escapeMarkdown(serverName)}**. ` +
		`The pot on you is now ${formatMesos(pot, { bold: true })}.\n` +
		`A crew can raid your bank once a day. A ${icon("shield")} **Vault Lock** from the shop blocks one raid if you press it in time.`
	);
}

/** `/bounty list`: who is wanted here and for how much. */
export function bountyBoard(records: readonly BountyRecord[], now: number = Date.now()): EmbedBuilder {
	const lines = records.map((record, index) => {
		const pot = record.status === "open" ? record.pot : (record.raid?.pot ?? record.pot);
		const when =
			record.status !== "open"
				? "a raid is under way"
				: raidableAt(record.lastRaidAt) > now
					? `can be raided ${discordTime(raidableAt(record.lastRaidAt), "R")}`
					: "can be raided now";
		return `**${String(index + 1)}.** <@${record.targetId}> · ${formatMesos(pot, { bold: true })} · ${when}`;
	});
	return embed({
		category: "economy",
		icon: "target",
		title: "Bounties",
		description:
			lines.length > 0
				? `${lines.join("\n")}\n-# \`/bounty raid\` opens a crew against one of them.`
				: "Nobody is wanted right now. `/bounty place` puts money on somebody worth at least " +
					`${formatMesos(BOUNTIES.minTargetWorth, { bold: true })}.`,
	});
}

function crewFields(view: RaidView): Field[] {
	return [
		{ name: "Pot", value: `${formatMesos(view.pot, { bold: true })}`, inline: true },
		{ name: "Crew", value: `${String(view.crew.length)} of ${String(BOUNTIES.maxCrew)}`, inline: true },
		{ name: "Needs", value: `At least ${String(BOUNTIES.minCrew)}`, inline: true },
		{ name: "In the crew", value: view.crew.map(({ userId }) => `<@${userId}>`).join(", ") || "Nobody" },
	];
}

/** The raid's message while the crew forms, with a button only the target can use. */
export function raidForming(view: RaidView): RaidPost {
	const { guildId, targetId, leaderId } = view;
	return {
		embeds: [
			embed({
				category: "economy",
				icon: "target",
				title: "A raid is forming",
				description:
					`<@${leaderId}> is going after <@${targetId}>'s bank. It starts ${discordTime(view.startsAt, "R")}, or when they press **Start now**.\n` +
					`<@${targetId}>, a ${icon("shield")} **Vault Lock** stops it if you press it before then.\n` +
					`-# Joining holds ${String(BOUNTIES.stakeShare * 100)}% of your wallet (at least ${formatNumber(BOUNTIES.minStake)}). Lose and it goes to the target.`,
				fields: crewFields(view),
			}),
		],
		components: [
			row(
				button({
					id: customId(BOUNTY_ID, "join", guildId, targetId),
					label: "Join the raid",
					style: ButtonStyle.Success,
				}),
				button({
					id: customId(BOUNTY_ID, "lock", guildId, targetId),
					label: "Use a Vault Lock",
					icon: "shield",
					style: ButtonStyle.Danger,
				}),
				button({
					id: customId(BOUNTY_ID, "start", guildId, targetId, leaderId),
					label: "Start now",
					style: ButtonStyle.Primary,
				}),
				button({
					id: customId(BOUNTY_ID, "calloff", guildId, targetId, leaderId),
					label: "Call it off",
					style: ButtonStyle.Secondary,
				}),
			),
		],
	};
}

function raidClosed(view: RaidView, outcome: string): RaidPost {
	return {
		embeds: [
			embed({
				category: "economy",
				icon: "target",
				title: "Raid",
				description: outcome,
				fields: crewFields(view),
			}),
		],
		components: [],
	};
}

/** Opens a raid on a member with the leader's stake held, or explains why it cannot. */
export async function beginRaid(start: {
	guildId: string;
	channelId: string;
	leaderId: string;
	targetId: string;
	now?: number;
}): Promise<BountyRecord> {
	const { guildId, leaderId, targetId } = start;
	const now = start.now ?? Date.now();
	if (leaderId === targetId) throw new UserFacingError("You cannot raid your own bank.");

	const bounty = await findBounty(guildId, targetId);
	if (bounty === null || (bounty.status === "open" && bounty.pot <= 0)) {
		throw new UserFacingError("There is no bounty on them. `/bounty list` shows who is wanted.");
	}
	if (bounty.status !== "open") throw new UserFacingError("A raid on them is already under way.");
	if (bounty.posters.some((poster) => poster.userId === leaderId)) {
		throw new UserFacingError("You put money on them, so you cannot raid them as well.");
	}
	const readyAt = raidableAt(bounty.lastRaidAt);
	if (now < readyAt) {
		throw new UserFacingError(`They were raided recently. Try again in **${formatDuration(readyAt - now)}**.`);
	}

	const target = await findAccount(guildId, targetId);
	if (target === null || netWorthOf(target) < BOUNTIES.minTargetWorth) {
		throw new UserFacingError("They are not worth raiding any more.");
	}

	const leader = await findAccount(guildId, leaderId);
	const stake = raidStake(leader?.wallet ?? 0);
	if ((leader?.wallet ?? 0) < stake) {
		throw new UserFacingError(`You need at least ${formatMesos(stake, { bold: true })} in your wallet to lead a raid.`);
	}

	const record = await openRaid(
		guildId,
		targetId,
		{ channelId: start.channelId, leaderId, stake, startsAt: new Date(now + BOUNTIES.joinWindowMs) },
		new Date(now - BOUNTIES.raidEveryMs),
	);
	if (record === null)
		throw new UserFacingError("Somebody else got there first. `/bounty list` shows where it stands.");

	if ((await debitWallet(guildId, leaderId, stake)) === null) {
		await undoRaid(guildId, targetId, leaderId);
		throw new UserFacingError(`You need at least ${formatMesos(stake, { bold: true })} in your wallet to lead a raid.`);
	}
	return record;
}

export type RaidJoin =
	| { kind: "joined"; stake: number }
	| { kind: "finished" | "already" | "full" | "target" | "poster" }
	| { kind: "broke"; stake: number };

function whyNot(record: BountyRecord | null, userId: string): Exclude<RaidJoin["kind"], "joined" | "broke"> | null {
	if (record?.status !== "raiding" || record.raid === null) return "finished";
	if (record.targetId === userId) return "target";
	if (record.posters.some((poster) => poster.userId === userId)) return "poster";
	if (record.raid.crew.some((raider) => raider.userId === userId)) return "already";
	if (record.raid.crew.length >= BOUNTIES.maxCrew) return "full";
	return null;
}

/** Puts somebody in the crew with their stake taken first, and hands it straight back if they could not get in. */
export async function joinRaidAs(guildId: string, targetId: string, userId: string): Promise<RaidJoin> {
	const record = await findBounty(guildId, targetId);
	const why = whyNot(record, userId);
	if (why !== null) return { kind: why };

	const account = await findAccount(guildId, userId);
	const stake = raidStake(account?.wallet ?? 0);
	if ((await debitWallet(guildId, userId, stake)) === null) return { kind: "broke", stake };

	if ((await joinRaid(guildId, targetId, userId, stake, BOUNTIES.maxCrew)) !== null) return { kind: "joined", stake };

	await adjustWallet(guildId, userId, stake);
	return { kind: whyNot(await findBounty(guildId, targetId), userId) ?? "full" };
}

/** What the person who pressed Join is told, privately. */
export function raidJoinAnswer(outcome: RaidJoin): string {
	switch (outcome.kind) {
		case "joined":
			return `You are in the crew. ${formatMesos(outcome.stake, { bold: true })} is held from your wallet until the raid plays. You get it back if you win or it is called off.`;
		case "already":
			return "You are already in this crew.";
		case "full":
			return "This crew is already full, so nothing was taken from your wallet.";
		case "finished":
			return "That raid has already finished.";
		case "target":
			return "You cannot join a raid on yourself. A Vault Lock is the button for you.";
		case "poster":
			return "You put money on them, so you cannot raid them as well.";
		case "broke":
			return `You need at least ${formatMesos(outcome.stake, { bold: true })} in your wallet to join.`;
	}
}

async function editMessage(client: TestifyClient, record: BountyRecord, message: RaidPost): Promise<void> {
	const raid = record.raid;
	if (!raid?.messageId) return;
	const channel = await client.channels.fetch(raid.channelId).catch(() => null);
	if (!channel?.isTextBased()) return;
	await channel.messages.edit(raid.messageId, { ...message, allowedMentions: { parse: [] } });
}

async function post(client: TestifyClient, record: BountyRecord, message: RaidPost): Promise<void> {
	if (record.raid === null) return;
	const channel = await client.channels.fetch(record.raid.channelId).catch(() => null);
	if (!channel?.isSendable()) return;
	await channel.send({ embeds: message.embeds, allowedMentions: { parse: [] } });
}

/** Brings the raid's message up to date, sharing one edit between presses that land together. */
export async function redrawRaid(client: TestifyClient, guildId: string, targetId: string): Promise<void> {
	await redrawOnce(raidTimer(guildId, targetId), async () => {
		const record = await findBounty(guildId, targetId);
		if (record?.status !== "raiding") return;
		await editMessage(client, record, raidForming(raidView(record))).catch((error: unknown) => {
			client.logger.debug({ err: toError(error), guildId }, "[BOUNTY] Could not update the raid message.");
		});
	});
}

/** How the raid went, as the crew and the channel read it. */
export interface RaidResult {
	outcome: RaidOutcome;
	odds: number | null;
	paid: string[];
	take: number;
	share: number;
	stakes: number;
	refunded: number;
}

/**
 * Pays out a claimed raid, one person at a time and each taken off its list first, so a second settler finds nobody
 * left to pay.
 */
export async function settleRaid(
	record: BountyRecord,
	roll: () => number = Math.random,
	resuming = false,
): Promise<RaidResult> {
	const { guildId, targetId } = record;
	const raid = record.raid;
	const stored = raid?.outcome ?? "calledOff";
	// A win cut short by a restart may already have taken from the bank, so whoever is left only gets their stake.
	const outcome = resuming && stored === "won" ? "calledOff" : stored;
	const result: RaidResult = { outcome, odds: raid?.odds ?? null, paid: [], take: 0, share: 0, stakes: 0, refunded: 0 };
	if (raid === null) return result;

	if (outcome === "won") {
		// Taken in one conditional debit; a bank that moved since it was read is read again once.
		for (let attempt = 0; attempt < 2 && result.take === 0; attempt += 1) {
			const take = raidTake((await findAccount(guildId, targetId))?.bank ?? 0, raid.pot, roll());
			if (take > 0 && (await debitBank(guildId, targetId, take)) !== null) result.take = take;
		}
		result.share = shareEach(result.take + raid.pot, raid.crew.length);
	}

	for (const raider of raid.crew) {
		if (!(await takeRaider(guildId, targetId, raider.userId))) continue;
		if (outcome === "lost") {
			await adjustWallet(guildId, targetId, raider.stake);
			result.stakes += raider.stake;
		} else {
			await adjustWallet(guildId, raider.userId, raider.stake + result.share);
		}
		result.paid.push(raider.userId);
	}

	if (outcome === "lost") {
		for (const poster of raid.posters) {
			if (!(await takeRaidPoster(guildId, targetId, poster.userId))) continue;
			const back = afterFee(poster.amount);
			await adjustWallet(guildId, poster.userId, back);
			result.refunded += back;
		}
	}

	await finishRaid(guildId, targetId, outcome === "locked" || outcome === "calledOff");
	return result;
}

function resultPost(view: RaidView, result: RaidResult): RaidPost {
	const crew = { name: "Crew", value: result.paid.map((id) => `<@${id}>`).join(", ") || "Nobody" };
	const odds = result.odds === null ? [] : [{ name: "Odds", value: percentText(result.odds * 100), inline: true }];
	const target = `<@${view.targetId}>`;
	const shapes: Record<RaidOutcome, { icon: IconName; title: string; description: string; fields: Field[] }> = {
		won: {
			icon: "moneybag",
			title: "The raid succeeded",
			description: `The crew cracked ${target}'s vault for ${formatMesos(result.take, { bold: true, icon: "animated" })} and collected the pot of ${formatMesos(view.pot, { bold: true })}.`,
			fields: [
				{ name: "Each member gets", value: `${formatMesos(result.share, { bold: true })}`, inline: true },
				...odds,
				crew,
			],
		},
		lost: {
			icon: "alarm",
			title: "The raid failed",
			description: `${target}'s vault held. The crew's stakes, ${formatMesos(result.stakes, { bold: true })} in all, went to ${target}.`,
			fields: [
				{ name: "Pot", value: `Back to whoever posted it, less ${String(BOUNTIES.refundFee * 100)}%`, inline: true },
				...odds,
				crew,
			],
		},
		locked: {
			icon: "shield",
			title: "Vault Lock",
			description: `${target} locked their vault in time. Every stake is back, and the bounty stays on them.`,
			fields: [crew],
		},
		calledOff: {
			icon: "target",
			title: "Raid called off",
			description: "Every stake is back, and the bounty stays where it was.",
			fields: [crew],
		},
	};
	const shape = shapes[result.outcome];
	return {
		embeds: [
			embed({
				category: "economy",
				icon: shape.icon,
				title: shape.title,
				description: shape.description,
				fields: shape.fields,
			}),
		],
		components: [],
	};
}

async function closeWith(client: TestifyClient, record: BountyRecord, result: RaidResult, line: string): Promise<void> {
	const view = raidView(record);
	await editMessage(client, record, raidClosed(view, line)).catch(() => undefined);
	await post(client, record, resultPost(view, result)).catch((error: unknown) => {
		client.logger.warn({ err: toError(error), guildId: record.guildId }, "[BOUNTY] Could not post how the raid went.");
	});
}

/** Ends a forming raid with every stake back; a raid called off by its crew still counts as the target's raid for the day. */
export async function callOffRaid(
	client: TestifyClient,
	guildId: string,
	targetId: string,
	reason: string,
	counts = true,
): Promise<boolean> {
	client.timers.stop(raidTimer(guildId, targetId));
	const record = await claimRaid(guildId, targetId, "calledOff", null, counts ? new Date() : null);
	if (record === null) return false;
	await closeWith(client, record, await settleRaid(record), `Called off. ${reason}`);
	return true;
}

/** The target spends a Vault Lock to end the raid; the lock goes back if the raid had already finished. */
export async function lockRaid(client: TestifyClient, guildId: string, targetId: string): Promise<boolean> {
	const held = await removeInventoryItem(guildId, targetId, VAULT_LOCK_ID, 1);
	if (held === null) {
		throw new UserFacingError("You have no Vault Lock. The shop sells them under **Items**.");
	}

	client.timers.stop(raidTimer(guildId, targetId));
	const record = await claimRaid(guildId, targetId, "locked", null, new Date());
	if (record === null) {
		const lock = held.inventory.find((item) => item.itemId === VAULT_LOCK_ID);
		await addInventoryItem(guildId, targetId, {
			itemId: VAULT_LOCK_ID,
			name: lock?.name ?? "Vault Lock",
			emoji: lock?.emoji ?? findShopItem(VAULT_LOCK_ID)?.emoji ?? "",
			quantity: 1,
		});
		throw new UserFacingError("That raid has already finished, so your Vault Lock is still yours.");
	}

	await closeWith(client, record, await settleRaid(record), "Stopped by a Vault Lock.");
	return true;
}

/** The crew's odds with every raider's pet counted and the target's guard taken off, read as the raid plays. */
async function crewOdds(guildId: string, targetId: string, crew: readonly string[]): Promise<number> {
	const { petStrength } = await getTuning(guildId);
	const now = Date.now();
	const accounts = await Promise.all(crew.map((userId) => findAccount(guildId, userId)));
	const bonuses = accounts.map((account) => petEffects(account?.pet, now, petStrength)?.heistBonus ?? 0);
	const target = await findAccount(guildId, targetId);
	return raidChance(crew.length, bonuses, petEffects(target?.pet, now, petStrength)?.guardShare ?? 0);
}

/** Plays a forming raid once; a timer and a press arriving together play it once between them. */
export async function playRaid(
	client: TestifyClient,
	guildId: string,
	targetId: string,
	roll: () => number = Math.random,
): Promise<void> {
	const forming = await findBounty(guildId, targetId);
	if (forming?.status !== "raiding" || forming.raid === null) return;
	client.timers.stop(raidTimer(guildId, targetId));

	if (forming.raid.crew.length < BOUNTIES.minCrew) {
		await callOffRaid(client, guildId, targetId, `A raid needs at least ${String(BOUNTIES.minCrew)} people.`);
		return;
	}

	const odds = await crewOdds(
		guildId,
		targetId,
		forming.raid.crew.map((raider) => raider.userId),
	);
	const outcome = roll() < odds ? "won" : "lost";
	const record = await claimRaid(guildId, targetId, outcome, odds, new Date());
	if (record === null) return;

	const result = await settleRaid(record, roll);
	await closeWith(client, record, result, outcome === "won" ? "The crew got in." : "The vault held.");
}

/** A raid's timer lives in memory, so after a restart every raid still recorded is called off, or its pay-out finished. */
export async function recoverRaids(client: TestifyClient): Promise<void> {
	for (const record of await listRaids()) {
		if (record.status === "raiding") {
			await callOffRaid(client, record.guildId, record.targetId, "The bot restarted while it was forming.", false);
		} else {
			await settleRaid(record, Math.random, true);
		}
	}
}
