import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import {
	addBait,
	addInventoryItem,
	addToBag,
	adjustWallet,
	claimCooldown,
	claimScout,
	getOrCreateAccount,
	offerScout,
	takeBait,
	takeStack,
	type ToolWear,
	wearTool,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import {
	type Activity,
	BAG_STACKS,
	BAIT_PER_FIND,
	type Catch,
	findCatch,
	findPlace,
	findTool,
	heldStacks,
	rollCatch,
	scoutOffer,
	scoutOutcome,
	type ScoutOutcome,
	type ScoutPlace,
	stackValue,
	type Tool,
	toolFor,
	usesLeft,
	BAIT_EMOJI,
} from "@lib/economy/gathering.util";
import { boosted, petEffects, type PetEffects, petWait } from "@lib/economy/petEffects.util";
import { type ProgressNews, progressNote, recordProgress } from "@lib/economy/questActions.util";
import { findShopItem } from "@lib/economy/shop.util";
import { formatDuration, formatMesos, formatNumber } from "@lib/format/format.util";
import { atRate, type ServerTuning } from "@testify/shared";

/** What `/gather`, the inventory's tool buttons and the bag share: one cooldown, one wear, one catch. */

const LAST_FIELD = { fish: "lastFished", hunt: "lastHunted", scout: "lastScouted" } as const;

const TOOL_NAMES: Record<Activity, string> = { fish: "a Fishing Rod or a Carbon Rod", hunt: "a Hunting Rifle" };

export interface GatherResult {
	caught: Catch;
	tool: Tool;
	wear: ToolWear;
	/** Uses left on the tool in hand afterwards, or how many of that tool are left once one broke. */
	left: number;
	baited: boolean;
	/** A finder pet turned up a second of the same catch. */
	found: boolean;
	/** Set when the bag was full and the catch was sold on the spot for this much. */
	soldFor?: number;
	readyAt: number;
	/** Quests this finished and achievements it reached. */
	news?: ProgressNews;
}

async function claimTurn(
	account: EconomyAccount,
	key: Activity | "scout",
	paceRate: ServerTuning["paceRate"],
	pet: PetEffects | null,
	now: number,
): Promise<number> {
	const last = account[LAST_FIELD[key]] ?? null;
	const wait = petWait(key, { paceRate }, pet);
	if (last instanceof Date && now < last.getTime() + wait) {
		throw new UserFacingError(`Not yet. Try again in **${formatDuration(last.getTime() + wait - now)}**.`);
	}
	if (!(await claimCooldown(account.guildId, account.userId, key, last, new Date(now)))) {
		throw new UserFacingError("You have only just been out. Give it a moment.");
	}
	return now + wait;
}

/** One cast or hunt: claims the cooldown, wears the best tool held, and bags what it caught. */
export async function gather(
	guildId: string,
	userId: string,
	activity: Activity,
	roll: () => number,
	now = Date.now(),
): Promise<GatherResult> {
	const account = await getOrCreateAccount(guildId, userId);
	const tool = toolFor(account.inventory, activity);
	if (!tool) throw new UserFacingError(`You need ${TOOL_NAMES[activity]} for that. The \`/shop\` sells them.`);

	const tuning = await getTuning(guildId);
	const pet = petEffects(account.pet, now, tuning.petStrength);
	const readyAt = await claimTurn(account, activity, tuning.paceRate, pet, now);

	const wear = await wearTool(guildId, userId, tool.itemId, tool.uses);
	if (wear === "none") throw new UserFacingError("Your tool went missing before you could use it.");

	const baited = activity === "fish" && (await takeBait(guildId, userId));
	const caught = rollCatch(tool.table, roll(), baited);
	const found = pet !== null && pet.finderChance > 0 && roll() < pet.finderChance;

	let soldFor: number | undefined;
	for (let count = found ? 2 : 1; count > 0; count -= 1) {
		if (await addToBag(guildId, userId, caught.id, BAG_STACKS)) continue;
		const price = boosted(atRate(caught.price, tuning.gatherRate), pet, account.prestige);
		soldFor = (soldFor ?? 0) + price;
		await adjustWallet(guildId, userId, price);
	}

	const after = await getOrCreateAccount(guildId, userId);
	const held = after.inventory.find((item) => item.itemId === tool.itemId);
	const left = wear === "broke" ? (held?.quantity ?? 0) : held ? (usesLeft(held) ?? 0) : 0;

	const news = await recordProgress(guildId, userId, activity, 1, now);
	return { caught, tool, wear, left, baited, found, readyAt, news, ...(soldFor !== undefined ? { soldFor } : {}) };
}

const RARITY_LABEL = {
	junk: "junk",
	common: "common",
	uncommon: "uncommon",
	rare: "rare",
	epic: "epic",
	legendary: "legendary",
} as const;

/** The sentence a gather answers with, the same from the command and the inventory. */
export function gatherText(result: GatherResult, gatherRate: number): string {
	const { caught, tool } = result;
	const toolName = findShopItem(tool.itemId)?.name ?? "tool";
	const verb = tool.activity === "fish" ? "You caught" : "You tracked down";
	const lines = [
		`${caught.emoji} ${verb} **${caught.name}** (${RARITY_LABEL[caught.rarity]}), worth ${formatMesos(atRate(caught.price, gatherRate), { bold: true })}.`,
	];
	if (result.found) lines.push(`${caught.emoji} Your pet sniffed out a second ${caught.name}.`);
	if (result.baited) lines.push(`${BAIT_EMOJI} Your bait kept the junk away.`);
	lines.push(
		result.soldFor === undefined
			? "It is in your bag: `/gather bag` to sell."
			: `Your bag was full, so it sold on the spot for ${formatMesos(result.soldFor, { bold: true })}.`,
	);
	lines.push(
		result.wear === "broke"
			? `${icon("warning")} Your ${toolName} wore out. ${result.left > 0 ? `You have ${formatNumber(result.left)} more.` : "Buy another from the `/shop`."}`
			: `-# ${toolName}: ${formatNumber(result.left)} use${result.left === 1 ? "" : "s"} left`,
	);
	const note = result.news ? progressNote(result.news) : "";
	if (note !== "") lines.push(note);
	return lines.join("\n");
}

export interface ScoutStart {
	places: ScoutPlace[];
	offeredAt: Date;
	readyAt: number;
}

/** Claims the scouting cooldown and offers three places; the trip pays when one is chosen. */
export async function startScout(
	guildId: string,
	userId: string,
	roll: () => number,
	now = Date.now(),
): Promise<ScoutStart> {
	const account = await getOrCreateAccount(guildId, userId);
	const tuning = await getTuning(guildId);
	const readyAt = await claimTurn(
		account,
		"scout",
		tuning.paceRate,
		petEffects(account.pet, now, tuning.petStrength),
		now,
	);
	const offeredAt = new Date(now);
	await offerScout(guildId, userId, offeredAt);
	return { places: scoutOffer(roll), offeredAt, readyAt };
}

export interface ScoutResult extends ScoutOutcome {
	place: ScoutPlace;
	news?: ProgressNews;
}

/** Pays the trip offered at `offeredAt` once, wherever it was chosen to go. */
export async function finishScout(
	guildId: string,
	userId: string,
	placeId: string,
	offeredAt: Date,
	roll: () => number,
): Promise<ScoutResult> {
	const place = findPlace(placeId);
	if (!place) throw new UserFacingError("That place is not on the map any more.");
	if (!(await claimScout(guildId, userId, offeredAt))) {
		throw new UserFacingError("You have already been on that trip. `/gather scout` starts another.");
	}

	const tuning = await getTuning(guildId);
	const account = await getOrCreateAccount(guildId, userId);
	const found = scoutOutcome(place.risk, [roll(), roll(), roll()], tuning.gatherRate);
	const pet = petEffects(account.pet, Date.now(), tuning.petStrength);
	const outcome = { ...found, coins: boosted(found.coins, pet, account.prestige) };
	if (outcome.coins > 0) await adjustWallet(guildId, userId, outcome.coins);
	if (outcome.find === "bait") await addBait(guildId, userId, BAIT_PER_FIND);
	if (outcome.find === "padlock") {
		const padlock = findShopItem("padlock");
		if (padlock) {
			await addInventoryItem(guildId, userId, {
				itemId: padlock.id,
				name: padlock.name,
				emoji: padlock.emoji,
				quantity: 1,
			});
		}
	}
	return { place, ...outcome, news: await recordProgress(guildId, userId, "scout") };
}

export function scoutText(result: ScoutResult): string {
	const lines = [
		result.coins > 0
			? `${result.place.emoji} You searched ${result.place.name} and found ${formatMesos(result.coins, { bold: true })}.`
			: `${result.place.emoji} You searched ${result.place.name} and came back empty-handed.`,
	];
	if (result.find === "bait")
		lines.push(`${BAIT_EMOJI} You also found **${String(BAIT_PER_FIND)} bait**: your next casts catch no junk.`);
	if (result.find === "padlock") lines.push(`${icon("lock")} You also found a **Padlock**. It is in your inventory.`);
	const note = result.news ? progressNote(result.news) : "";
	if (note !== "") lines.push(note);
	return lines.join("\n");
}

/** The inventory's button beside a tool: a cast with a rod, a hunt with a rifle. */
export async function useTool(guildId: string, userId: string, itemId: string, roll: () => number): Promise<string> {
	const tool = findTool(itemId);
	if (!tool) throw new UserFacingError("That is not something you can use.");
	const result = await gather(guildId, userId, tool.activity, roll);
	return gatherText(result, (await getTuning(guildId)).gatherRate);
}

/** Sells every stack in the bag, one stack at a time so each is paid once. */
export async function sellBag(guildId: string, userId: string): Promise<{ sold: number; coins: number }> {
	const account = await getOrCreateAccount(guildId, userId);
	const tuning = await getTuning(guildId);
	const pet = petEffects(account.pet, Date.now(), tuning.petStrength);
	let sold = 0;
	let coins = 0;

	for (const stack of heldStacks(account.bag)) {
		const sale = await sellStack(guildId, userId, stack.itemId, {
			gatherRate: tuning.gatherRate,
			pet,
			prestige: account.prestige ?? 0,
		});
		sold += sale.sold;
		coins += sale.coins;
	}
	return { sold, coins };
}

interface SaleRates {
	gatherRate: number;
	pet: PetEffects | null;
	prestige: number;
}

async function saleRates(guildId: string, userId: string): Promise<SaleRates> {
	const tuning = await getTuning(guildId);
	const account = await getOrCreateAccount(guildId, userId);
	return {
		gatherRate: tuning.gatherRate,
		pet: petEffects(account.pet, Date.now(), tuning.petStrength),
		prestige: account.prestige ?? 0,
	};
}

/** Sells one kind of catch, taking the stack before paying for it; a pet's boost and any prestige land on the sale. */
export async function sellStack(
	guildId: string,
	userId: string,
	itemId: string,
	rates?: SaleRates,
): Promise<{ sold: number; coins: number }> {
	if (!findCatch(itemId)) return { sold: 0, coins: 0 };
	const { gatherRate, pet, prestige } = rates ?? (await saleRates(guildId, userId));
	const quantity = await takeStack(guildId, userId, itemId);
	const coins = boosted(stackValue({ itemId, quantity }, gatherRate), pet, prestige);
	if (coins > 0) await adjustWallet(guildId, userId, coins);
	await recordProgress(guildId, userId, "sell", quantity);
	return { sold: quantity, coins };
}
