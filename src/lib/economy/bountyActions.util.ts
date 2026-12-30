import { ButtonStyle, type EmbedBuilder } from "discord.js";
import { BOUNTIES, ECONOMY } from "@config/constants";
import type { IconName } from "@config/icons";
import { customId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { icon } from "@core/emoji";
import { toError, UserFacingError } from "@core/errors";
import { type BountyRaid, type BountyRecord, type RaidOutcome } from "@database/models/bounty.schema";
import {
	addLoot,
	addToBounty,
	callOffUnshared,
	claimRaid,
	findBounty,
	finishRaid,
	joinRaid,
	listRaids,
	openBounty,
	openRaid,
	payDefender,
	payRaider,
	payRaidPoster,
	type StoredBounty,
	setRaidMessage,
} from "@database/repositories/bountyRepository";
import {
	addInventoryItem,
	findAccount,
	placeMoney,
	removeInventoryItem,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { card, factsInline, groupsOf, iconFact } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { embed } from "@lib/discord/embeds.util";
import { redrawOnce } from "@lib/discord/redrawOnce.util";
import {
	afterFee,
	bountiesRefusal,
	mostLoot,
	raidableAt,
	raidChance,
	raidStake,
	raidTake,
	shareEach,
} from "@lib/economy/bounty.util";
import { BOUNTY_ID } from "@lib/economy/economy.constants";
import { guideLink, smallLink } from "@lib/economy/guide.util";
import { percentText, petEffects } from "@lib/economy/petEffects.util";
import { netWorthOf } from "@lib/economy/quests.util";
import { findShopItem } from "@lib/economy/shop.util";
import { escapeMarkdown, discordTime, formatDuration, formatMesos } from "@lib/format/format.util";

export const VAULT_LOCK_ID = "vault_lock";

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

/** An empty bounty is cleared away as soon as the writer finds it, so a deposit can need a second one. */
const PLACE_TRIES = 3;

/** Puts money on a member, taken from the poster's wallet and handed back if the pot cannot take it. */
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

	await requireWorth(guildId, targetId);
	for (let attempt = 0; attempt < PLACE_TRIES; attempt += 1) {
		const id = await openBounty(guildId, targetId);
		// Again now the bounty is there, so none is made for somebody whose data was deleted in between.
		await requireWorth(guildId, targetId);
		const posted = await placeMoney(
			{ guildId, userId: posterId, amount, into: "bounty", id, out: "bounty-posted", back: "bounty-back" },
			(on) => addToBounty(guildId, targetId, posterId, amount, on),
		);
		if (posted.outcome === "placed") return posted.record;
		if (posted.outcome === "short") {
			throw new UserFacingError(`You need ${formatMesos(amount, { bold: true })} in your wallet to post that.`);
		}
		const now = await findBounty(guildId, targetId);
		if (now !== null && now.status !== "open") {
			throw new UserFacingError("A raid on them is under way. Try again once it is over; your money is back.");
		}
	}
	throw new UserFacingError("That did not go through, and your money is back. Try again in a moment.");
}

async function requireWorth(guildId: string, targetId: string): Promise<void> {
	const target = await findAccount(guildId, targetId);
	if (target === null || netWorthOf(target) < BOUNTIES.minTargetWorth) {
		throw new UserFacingError(
			`Only members worth at least ${formatMesos(BOUNTIES.minTargetWorth, { bold: true })} can have a bounty on them.`,
		);
	}
}

/** The direct message a target gets, which never says who posted. */
export function bountyNotice(serverName: string, amount: number, pot: number): string {
	return (
		`${icon("target")} Somebody has put a bounty of ${formatMesos(amount, { bold: true })} on you in **${escapeMarkdown(serverName)}**. ` +
		`The pot on you is now ${formatMesos(pot, { bold: true })}.\n` +
		`A crew can raid what is in your bank and wallet once a day. A ${icon("shield")} **Vault Lock** from the shop blocks one raid if you press it in time.`
	);
}

/** Tells the channel somebody is worth raiding, with a button that opens a crew. It never says who paid. */
export function bountyPoster(guildId: string, targetId: string, amount: number, pot: number): ContainerMessage {
	return card({
		category: "economy",
		icon: "target",
		title: "Wanted",
		headline: [
			`**${formatMesos(pot, { icon: true })}** for raiding <@${targetId}>`,
			amount < pot ? `Somebody just added ${formatMesos(amount, { bold: true })}.` : "",
		],
		sections: [
			{
				lines: [
					iconFact("moneybag", "On top of that", `up to ${formatMesos(mostLoot(pot))} of theirs`),
					iconFact("community", "Crew", `${String(BOUNTIES.minCrew)} to ${String(BOUNTIES.maxCrew)} people share it`),
				],
			},
		],
		hint: factsInline(
			`Whoever opens or joins a raid puts in ${String(BOUNTIES.stakeShare * 100)}% of their wallet, at least ${formatMesos(BOUNTIES.minStake)}.`,
			guideLink("bounties"),
		),
		controls: [
			row(
				button({
					id: customId(BOUNTY_ID, "open", guildId, targetId),
					label: "Open a raid",
					style: ButtonStyle.Danger,
				}),
			),
		],
	});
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
		return `**${String(index + 1)}.** <@${record.targetId}> · ${formatMesos(pot, { bold: true })}, plus up to ${formatMesos(mostLoot(pot), { bold: true })} of theirs · ${when}`;
	});
	return embed({
		category: "economy",
		icon: "target",
		title: "Bounties",
		description:
			(lines.length > 0
				? `${lines.join("\n")}\n-# \`/bounty raid\` opens a crew against one of them.`
				: "Nobody is wanted right now. `/bounty place` puts money on somebody worth at least " +
					`${formatMesos(BOUNTIES.minTargetWorth, { bold: true })}.`) + smallLink("bounties"),
	});
}

function crewLines(crew: RaidView["crew"]): string | undefined {
	return iconFact(
		"community",
		`Crew ${String(crew.length)} of ${String(BOUNTIES.maxCrew)}`,
		crew.map(({ userId }) => `<@${userId}>`).join(", "),
	);
}

/** The raid's message while the crew forms, with a button only the target can use. */
export function raidForming(view: RaidView): ContainerMessage {
	const { guildId, targetId, leaderId } = view;
	const short = BOUNTIES.minCrew - view.crew.length;
	return card({
		category: "economy",
		icon: "target",
		title: "A raid is forming",
		headline: [
			`**Starts ${discordTime(view.startsAt, "R")}**`,
			`<@${leaderId}> is going after <@${targetId}>. The crew shares the bounty of ${formatMesos(view.pot, { bold: true })}, plus up to ${formatMesos(mostLoot(view.pot), { bold: true })} of theirs.`,
		],
		sections: [
			{ lines: [crewLines(view.crew), short > 0 && `It needs ${String(short)} more to go ahead.`] },
			{ lines: [`${icon("shield")} <@${targetId}>, a **Vault Lock** stops this if you press it in time.`] },
		],
		hint: factsInline(
			`Joining holds ${String(BOUNTIES.stakeShare * 100)}% of your wallet, at least ${formatMesos(BOUNTIES.minStake)}. Lose and it goes to the target.`,
			guideLink("bounties"),
		),
		controls: [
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
	});
}

function raidClosed(view: RaidView, outcome: string): ContainerMessage {
	return card({
		category: "economy",
		icon: "target",
		title: "Raid",
		headline: [`**${outcome}**`],
		sections: [{ lines: [crewLines(view.crew), iconFact("moneybag", "Pot", formatMesos(view.pot))] }],
	});
}

const STAKE = { into: "bounty", out: "raid-stake", back: "raid-stake-back" } as const;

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
	const raid = { channelId: start.channelId, leaderId, stake, startsAt: new Date(now + BOUNTIES.joinWindowMs) };
	const opened = await placeMoney(
		{ guildId, userId: leaderId, amount: stake, id: String(bounty._id), ...STAKE },
		(on) => openRaid(guildId, targetId, raid, new Date(now - BOUNTIES.raidEveryMs), on),
	);
	if (opened.outcome === "short") {
		throw new UserFacingError(`You need at least ${formatMesos(stake, { bold: true })} in your wallet to lead a raid.`);
	}
	if (opened.outcome === "refused") {
		throw new UserFacingError("Somebody else got there first. `/bounty list` shows where it stands.");
	}
	return opened.record;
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
	if (why !== null || record === null) return { kind: why ?? "finished" };

	const account = await findAccount(guildId, userId);
	const stake = raidStake(account?.wallet ?? 0);
	const only = { "raid.startsAt": record.raid?.startsAt };
	const joined = await placeMoney({ guildId, userId, amount: stake, id: String(record._id), only, ...STAKE }, (on) =>
		joinRaid(guildId, targetId, userId, stake, BOUNTIES.maxCrew, on),
	);
	if (joined.outcome === "short") return { kind: "broke", stake };
	if (joined.outcome === "placed") return { kind: "joined", stake };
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

async function editMessage(client: TestifyClient, record: BountyRecord, message: ContainerMessage): Promise<void> {
	const raid = record.raid;
	if (!raid?.messageId) return;
	const channel = await client.channels.fetch(raid.channelId).catch(() => null);
	if (!channel?.isTextBased()) return;
	await channel.messages.edit(raid.messageId, { ...message, allowedMentions: { parse: [] } });
}

async function post(client: TestifyClient, record: BountyRecord, message: EmbedBuilder): Promise<void> {
	if (record.raid === null) return;
	const channel = await client.channels.fetch(record.raid.channelId).catch(() => null);
	if (!channel?.isSendable()) return;
	await channel.send({ embeds: [message], allowedMentions: { parse: [] } });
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

/** Takes a won raid's loot out of the target's bank and onto the raid with everybody's share; null when it is not to be. */
async function takeLoot(
	{ guildId, targetId, _id }: StoredBounty,
	raid: BountyRaid,
	roll: () => number,
): Promise<{ take: number; share: number } | null> {
	const place = async (
		take: number,
		purse: "bank" | "wallet",
	): Promise<{ take: number; share: number } | "short" | null> => {
		const share = shareEach(take + raid.pot, raid.crew.length);
		const placed = await placeMoney(
			{
				guildId,
				userId: targetId,
				amount: take,
				into: "bounty",
				id: String(_id),
				out: "raid-loot-lost",
				back: "raid-loot-back",
				purse,
			},
			async (on) => ((await addLoot(guildId, targetId, take, share, on)) ? { take, share } : null),
		);
		if (placed.outcome === "placed") return placed.record;
		return placed.outcome === "short" ? "short" : null;
	};
	// Taken from one purse in one conditional debit, the bank first; money that moved since it was read is read again once.
	for (let attempt = 0; attempt < 2; attempt += 1) {
		const { bank = 0, wallet = 0 } = (await findAccount(guildId, targetId)) ?? {};
		const take = raidTake(bank + wallet, raid.pot, roll());
		if (take <= 0) break;
		// A raid takes well under half of the two together, so one of them always holds all of it.
		const loot = await place(take, bank >= take ? "bank" : "wallet");
		if (loot !== "short") return loot;
	}
	const loot = await place(0, "bank");
	return loot === "short" ? null : loot;
}

/**
 * Pays out a claimed raid, one person at a time and each taken off its list first, so a second settler finds nobody
 * left to pay.
 */
export async function settleRaid(
	record: StoredBounty,
	roll: () => number = Math.random,
	resuming = false,
): Promise<RaidResult> {
	const { guildId, targetId } = record;
	const raid = record.raid;
	const stored = raid?.outcome ?? "calledOff";
	const shared = raid?.share ?? null;
	const cutShort = resuming && stored === "won" && shared === null;
	const outcome = cutShort ? "calledOff" : stored;
	const result: RaidResult = { outcome, odds: raid?.odds ?? null, paid: [], take: 0, share: 0, stakes: 0, refunded: 0 };
	if (raid === null) return result;
	// A win cut short before the loot was on the record pays stakes only, and the loot goes back to the bank. Called off
	// first, or loot still on its way to it could arrive among the refunds and be left over.
	if (cutShort && !(await callOffUnshared(guildId, targetId))) return result;

	if (outcome === "won" && shared !== null) result.share = shared;
	else if (outcome === "won") {
		const loot = await takeLoot(record, raid, roll);
		if (loot === null) return { ...result, outcome: "calledOff" };
		Object.assign(result, loot);
	}

	for (const raider of raid.crew) {
		const settled =
			outcome === "lost"
				? await payDefender(guildId, targetId, raider)
				: await payRaider(guildId, targetId, raider, result.share);
		if (!settled) continue;
		if (outcome === "lost") result.stakes += raider.stake;
		result.paid.push(raider.userId);
	}

	if (outcome === "lost") {
		for (const poster of raid.posters) {
			const back = afterFee(poster.amount);
			if (await payRaidPoster(guildId, targetId, poster, back)) result.refunded += back;
		}
	}

	await finishRaid(guildId, targetId, outcome === "locked" || outcome === "calledOff");
	return result;
}

function resultEmbed(view: RaidView, result: RaidResult): EmbedBuilder {
	const crew = iconFact("community", "Crew", result.paid.map((id) => `<@${id}>`).join(", "));
	const odds = result.odds !== null && `-# The odds were ${percentText(result.odds * 100)}.`;
	const target = `<@${view.targetId}>`;
	const shapes: Record<RaidOutcome, { icon: IconName; title: string; description: string }> = {
		won: {
			icon: "moneybag",
			title: "The raid succeeded",
			description: groupsOf(
				`Everybody gets ${formatMesos(result.share, { bold: true, icon: "animated" })}.`,
				result.take > 0
					? `The crew shares the bounty of ${formatMesos(view.pot, { bold: true })} and ${formatMesos(result.take, { bold: true })} taken from ${target}.`
					: `The crew shares the bounty of ${formatMesos(view.pot, { bold: true })}. ${target} had no mesos on them or in the bank, so nothing was taken from them.`,
				crew,
				odds,
			),
		},
		lost: {
			icon: "alarm",
			title: "The raid failed",
			description: groupsOf(
				`${target}'s vault held, and they keep the crew's stakes: ${formatMesos(result.stakes, { bold: true })}.`,
				`The pot goes back to whoever posted it, less ${String(BOUNTIES.refundFee * 100)}%.`,
				crew,
				odds,
			),
		},
		locked: {
			icon: "shield",
			title: "Vault Lock",
			description: groupsOf(
				`${target} locked their vault in time. Every stake is back, and the bounty stays on them.`,
				crew,
			),
		},
		calledOff: {
			icon: "target",
			title: "Raid called off",
			description: groupsOf("Every stake is back, and the bounty stays where it was.", crew),
		},
	};
	return embed({ category: "economy", ...shapes[result.outcome] });
}

async function closeWith(client: TestifyClient, record: BountyRecord, result: RaidResult, line: string): Promise<void> {
	const view = raidView(record);
	await editMessage(client, record, raidClosed(view, line)).catch(() => undefined);
	await post(client, record, resultEmbed(view, result)).catch((error: unknown) => {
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
	// Claimed before the timer goes, or a failed claim would leave a raid nothing starts.
	const record = await claimRaid(guildId, targetId, "calledOff", null, counts ? new Date() : null);
	client.timers.stop(raidTimer(guildId, targetId));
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

	const record = await claimRaid(guildId, targetId, "locked", null, new Date());
	client.timers.stop(raidTimer(guildId, targetId));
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
	await finishAll(client, await listRaids(), "The bot restarted while it was forming.");
}

/** Opens a raid, shows it where it was asked for and starts its clock, for the command and the Wanted post alike. */
export async function startRaid(
	client: TestifyClient,
	start: { guildId: string; channelId: string; leaderId: string; targetId: string },
	show: (message: ContainerMessage & { allowedMentions: { users: string[] } }) => Promise<{ id: string }>,
): Promise<void> {
	const { guildId, targetId } = start;
	const record = await beginRaid(start);
	// The target alone is pinged, so they have the window to answer.
	const { id } = await show({ ...raidForming(raidView(record)), allowedMentions: { users: [targetId] } });
	await setRaidMessage(guildId, targetId, id);
	client.timers.after(raidTimer(guildId, targetId), BOUNTIES.joinWindowMs, () => playRaid(client, guildId, targetId));
}

/** Finishes a raid long past its start, which the database going away as it played leaves on its target for good. */
export async function sweepRaids(client: TestifyClient, now = Date.now()): Promise<void> {
	const stuck = (await listRaids()).filter(
		({ raid }) => raid !== null && raid.startsAt.getTime() < now - ECONOMY.leftBehindMs,
	);
	await finishAll(client, stuck, "It could not be finished.");
}

async function finishAll(client: TestifyClient, records: readonly StoredBounty[], reason: string): Promise<void> {
	for (const record of records) {
		if (record.status === "raiding") {
			await callOffRaid(client, record.guildId, record.targetId, reason, false);
		} else {
			await settleRaid(record, Math.random, true);
		}
	}
}
