import { ButtonStyle, type EmbedBuilder } from "discord.js";
import { ECONOMY, HEIST_GEAR, PETS } from "@config/constants";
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
	payWallet,
} from "@database/repositories/economyRepository";
import {
	addGear,
	claimHeist,
	deleteHeist,
	findHeist,
	joinCrew,
	listHeists,
	openHeist,
	refundHeist,
	takeFromCrew,
	takeGear,
} from "@database/repositories/heistRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { card, factsInline, groupsOf, iconFact, linesOf } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { embed } from "@lib/discord/embeds.util";
import { redrawOnce } from "@lib/discord/redrawOnce.util";
import { HEIST_ID } from "@lib/economy/economy.constants";
import { type HeistView } from "@lib/economy/economy.types";
import { guideLink } from "@lib/economy/guide.util";
import { gearFor, gearHold, heistChanceWithPets, percentText, petEffects } from "@lib/economy/petEffects.util";
import { recordProgress } from "@lib/economy/questActions.util";
import { cooldownOf, heistChance, heistMultiplier } from "@lib/economy/rewards.util";
import { discordTime, formatDuration, formatMesos } from "@lib/format/format.util";

const GEAR_POINTS = `up to +${String(Math.round(HEIST_GEAR.bonus * 100))} points to the odds`;

export function heistTimer(guildId: string): string {
	return `heist:${guildId}`;
}

export function viewOf(record: HeistRecord): HeistView {
	return {
		guildId: record.guildId,
		leaderId: record.leaderId,
		stake: record.stake,
		crew: record.crew.map((member) => member.userId),
		...(record.gear ? { gearBy: record.gear.userId } : {}),
		startsAt: record.startsAt.getTime(),
	};
}

function crewLines(crew: readonly string[]): string | undefined {
	return iconFact(
		"community",
		`Crew ${String(crew.length)} of ${String(ECONOMY.heistMaxPlayers)}`,
		crew.map((id) => `<@${id}>`).join(", "),
	);
}

/** The heist's own message while the crew forms: who is in, the stake, when it starts, and the buttons. */
export function heistForming(view: HeistView): ContainerMessage {
	const short = ECONOMY.heistMinPlayers - view.crew.length;
	return card({
		category: "economy",
		icon: "moneybag",
		title: "A heist is forming",
		headline: [
			`**Starts ${discordTime(view.startsAt, "R")}**`,
			`<@${view.leaderId}> is putting a crew together for ${formatMesos(view.stake, { bold: true })} each.`,
		],
		sections: [
			{
				lines: [
					crewLines(view.crew),
					view.gearBy !== undefined && iconFact("shield", "Gear", `${GEAR_POINTS}, from <@${view.gearBy}>`),
					short > 0 && `It needs ${String(short)} more to go ahead.`,
				],
			},
		],
		hint: factsInline(
			"Joining takes the stake from your wallet straight away. You get it back if the heist is called off.",
			guideLink("heists"),
		),
		controls: [
			row(
				button({ id: customId(HEIST_ID, "join", view.guildId), label: "Join the crew", style: ButtonStyle.Success }),
				button({
					id: customId(HEIST_ID, "start", view.guildId, view.leaderId),
					label: "Start now",
					style: ButtonStyle.Primary,
				}),
				button({
					id: customId(HEIST_ID, "gear", view.guildId),
					label: view.gearBy === undefined ? "Buy gear" : "Gear ready",
					icon: "shield",
					style: ButtonStyle.Secondary,
					disabled: view.gearBy !== undefined,
				}),
				button({
					id: customId(HEIST_ID, "calloff", view.guildId, view.leaderId),
					label: "Call it off",
					style: ButtonStyle.Secondary,
				}),
			),
		],
	});
}

/** The same message once the heist is over, with nothing left to press. */
export function heistClosed(view: HeistView, outcome: string): ContainerMessage {
	return card({
		category: "economy",
		icon: "moneybag",
		title: "Heist",
		headline: [`**${outcome}**`],
		sections: [{ lines: [crewLines(view.crew), iconFact("moneybag", "Stake", `${formatMesos(view.stake)} each`)] }],
	});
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

	const taken = "A heist is already being organised in this server.";
	if ((await findHeist(start.guildId)) !== null) throw new UserFacingError(taken);
	// Taken before the heist opens, so a crash in between can never hand back a stake that was not paid.
	if ((await debitWallet(start.guildId, start.leaderId, start.stake, "heist-stake")) === null) {
		throw new UserFacingError(`You need ${formatMesos(start.stake, { bold: true })} in your wallet to start this.`);
	}

	const record = await openHeist({
		guildId: start.guildId,
		channelId: start.channelId,
		leaderId: start.leaderId,
		stake: start.stake,
		startsAt: new Date(now + ECONOMY.heistJoinWindowMs),
	});
	if (record === null) {
		await adjustWallet(start.guildId, start.leaderId, start.stake, "heist-stake-back");
		throw new UserFacingError(taken);
	}
	return record;
}

export type JoinOutcome =
	| { kind: "joined"; record: HeistRecord }
	| { kind: "finished" | "already" | "full" }
	| { kind: "broke"; stake: number };

/**
 * Puts somebody in the crew with their stake taken first, so nobody who joined can be dropped for being short later.
 * Their own heist cooldown does not stop them joining: it is set when the heist they joined plays.
 */
export async function joinHeist(guildId: string, userId: string): Promise<JoinOutcome> {
	const heist = await findHeist(guildId);
	const why = whyNot(heist, userId);
	if (why !== null) return { kind: why };
	if (heist === null) return { kind: "finished" };

	if ((await debitWallet(guildId, userId, heist.stake, "heist-stake")) === null)
		return { kind: "broke", stake: heist.stake };

	const record = await joinCrew(guildId, userId, heist.stake, ECONOMY.heistMaxPlayers);
	if (record !== null) return { kind: "joined", record };

	// Somebody filled it, started it or got in first meanwhile, so the stake goes straight back.
	await adjustWallet(guildId, userId, heist.stake, "heist-stake-back");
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
			return `You are in the crew. ${formatMesos(outcome.record.stake, { bold: true })} has been taken from your wallet and is held until the heist plays. You get it back if it is called off.`;
		case "already":
			return "You are already part of this crew.";
		case "full":
			return "This crew is already full, so nothing was taken from your wallet.";
		case "finished":
			return "That heist has already finished.";
		case "broke":
			return `You need ${formatMesos(outcome.stake, { bold: true })} in your wallet to join.`;
	}
}

/**
 * Buys gear for the crew. The price follows the whole pot, which is not known until the crew is complete, so the most it
 * can cost is held now and whatever is over goes back when the heist starts.
 */
export async function buyGear(guildId: string, userId: string): Promise<string> {
	const heist = await findHeist(guildId);
	if (heist?.status !== "forming") throw new UserFacingError("That heist has already finished.");
	const crew = heist.crew.map((member) => member.userId);
	if (!crew.includes(userId)) throw new UserFacingError("Join the crew first, then buy its gear.");
	if (heist.gear) throw new UserFacingError("Your crew already has its gear.");

	const { odds } = await crewChance(guildId, crew);
	const cap = percentText(PETS.heistChanceCap * 100);
	if (gearFor(odds, heist.stake, crew.length).bonus <= 0) {
		throw new UserFacingError(`Your crew is already at ${cap}, the best odds there are. Gear would add nothing.`);
	}

	const held = gearHold(heist.stake);
	if ((await debitWallet(guildId, userId, held, "heist-gear")) === null) {
		throw new UserFacingError(`You need ${formatMesos(held, { bold: true })} in your wallet to buy gear.`);
	}
	if ((await addGear(guildId, { userId, held })) === null) {
		await adjustWallet(guildId, userId, held, "heist-gear-back");
		throw new UserFacingError("Somebody else got there first, or the heist started. Nothing was taken.");
	}
	return (
		`You bought gear for the crew: ${GEAR_POINTS}. ${formatMesos(held, { bold: true })} is held from your wallet.\n` +
		`When the heist starts you pay ${percentText(HEIST_GEAR.potShare * 100)} of all the stakes together, and the rest comes back. ` +
		`You get everything back if the heist is called off, or if the crew reaches ${cap} without the gear.`
	);
}

/** Settles what is held for gear once: the price for the points it really gave, and the rest back to the buyer. */
async function settleGear(guildId: string, odds: number, stake: number, crewSize: number): Promise<GearUsed | null> {
	const gear = (await findHeist(guildId))?.gear;
	if (!gear) return null;
	const { bonus, price } = gearFor(odds, stake, crewSize);
	const paid = Math.min(price, gear.held);
	if (!(await takeGear(guildId, gear, paid))) return null;
	if (gear.held > paid) await adjustWallet(guildId, gear.userId, gear.held - paid, "heist-gear-back");
	return { userId: gear.userId, bonus, paid };
}

interface GearUsed {
	userId: string;
	bonus: number;
	paid: number;
}

function gearLine(gear: GearUsed | null): string | undefined {
	if (gear === null) return undefined;
	return iconFact(
		"shield",
		"Gear",
		gear.bonus > 0
			? `+${percentText(gear.bonus * 100)} for ${formatMesos(gear.paid)}, from <@${gear.userId}>`
			: `not needed, so <@${gear.userId}> got their money back`,
	);
}

async function editMessage(client: TestifyClient, record: HeistRecord, message: ContainerMessage): Promise<void> {
	if (record.messageId === null) return;
	const channel = await client.channels.fetch(record.channelId).catch(() => null);
	if (!channel?.isTextBased()) return;
	await channel.messages.edit(record.messageId, { ...message, allowedMentions: { parse: [] } });
}

async function post(client: TestifyClient, record: HeistRecord, message: EmbedBuilder): Promise<void> {
	const channel = await client.channels.fetch(record.channelId).catch(() => null);
	if (!channel?.isSendable()) return;
	await channel.send({ embeds: [message], allowedMentions: { parse: [] } });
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
	result: EmbedBuilder,
): Promise<void> {
	await editMessage(client, record, heistClosed(view, outcome)).catch(() => undefined);
	await post(client, record, result).catch((error: unknown) => {
		client.logger.warn({ err: toError(error), guildId: record.guildId }, "[HEIST] Could not post how the heist went.");
	});
}

function calledOff(reason: string): EmbedBuilder {
	return embed({
		category: "economy",
		icon: "moneybag",
		title: "Heist called off",
		description: `${reason} Everybody's money is back in their wallet.`,
	});
}

/** Ends a forming heist and hands every stake back. */
export async function callOffHeist(client: TestifyClient, guildId: string, reason: string): Promise<boolean> {
	// Claimed before the timer goes, or a failed claim would leave a heist nothing starts.
	const record = await claimHeist(guildId);
	client.timers.stop(heistTimer(guildId));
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
	const gear = await settleGear(guildId, chance.odds, record.stake, crew.length);
	const finalOdds = chance.odds + (gear?.bonus ?? 0);
	const succeeded = roll() < finalOdds;
	const payout = succeeded ? Math.floor(record.stake * heistMultiplier(roll())) : 0;

	const settled: string[] = [];
	for (const userId of crew) {
		// Taken off before paying, so a restart mid-payout refunds only whoever was not paid yet.
		if (!(await takeFromCrew(guildId, userId, succeeded ? "heist-stake-back" : "heist-lost"))) continue;
		if (succeeded) {
			await payWallet(guildId, userId, { "heist-stake-back": record.stake, "heist-won": payout - record.stake });
		}
		await setCooldown(guildId, userId, "heist", new Date());
		await incrementCounters(guildId, userId, succeeded ? { heistSuccess: 1 } : { heistFailed: 1 });
		await recordProgress(guildId, userId, "heist");
		settled.push(userId);
	}
	await deleteHeist(guildId);

	const members = iconFact("community", "Crew", settled.map((id) => `<@${id}>`).join(", "));
	const odds =
		`-# The odds were ${percentText(finalOdds * 100)}` +
		(chance.fromPets > 0 ? `, ${percentText(chance.fromPets * 100)} of it from the crew's pets.` : ".");
	const result = succeeded
		? embed({
				category: "economy",
				icon: "moneybag",
				title: "The heist succeeded",
				description: groupsOf(
					`Everybody gets ${formatMesos(payout, { bold: true, icon: "animated" })}.`,
					linesOf(
						iconFact("wallet", "Profit each", `+${formatMesos(payout - record.stake)}`),
						iconFact("moneybag", "Taken in all", formatMesos(payout * settled.length)),
						members,
						gearLine(gear),
					),
					odds,
				),
			})
		: embed({
				category: "economy",
				icon: "alarm",
				title: "The heist failed",
				description: groupsOf(
					`Security caught the crew. Everybody lost ${formatMesos(record.stake, { bold: true })}.`,
					linesOf(members, gearLine(gear)),
					odds,
				),
			});

	await closeWith(client, record, view, succeeded ? "The crew got away with it." : "The crew was caught.", result);
}

/** A heist's timer lives in memory, so after a restart every heist still recorded is called off and refunded. */
export async function recoverHeists(client: TestifyClient): Promise<void> {
	await refundAll(client, await listHeists(), "The bot restarted while it was forming.");
}

/** Refunds a heist long past its start, which the database going away as it played leaves holding the server's one place. */
export async function sweepHeists(client: TestifyClient, now = Date.now()): Promise<void> {
	const stuck = (await listHeists()).filter((record) => record.startsAt.getTime() < now - ECONOMY.leftBehindMs);
	await refundAll(client, stuck, "It could not be finished.");
}

async function refundAll(client: TestifyClient, records: readonly HeistRecord[], reason: string): Promise<void> {
	for (const record of records) {
		await refundHeist(record.guildId);
		await closeWith(client, record, viewOf(record), `Called off. ${reason}`, calledOff(reason));
	}
}
