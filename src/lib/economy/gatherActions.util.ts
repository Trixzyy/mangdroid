import { FISHING_SPOTS, LUCK, PLANTATION } from "@config/constants";
import { strings } from "@config/strings";
import { animatedIcon, icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import {
	addBait,
	addInventoryItem,
	addToBag,
	adjustWallet,
	buyBoatTicket,
	claimCooldown,
	claimScout,
	drinkLuck,
	getOrCreateAccount,
	grantCosmetic,
	logCatch,
	offerScout,
	sellCatches,
	setFishSpot,
	takeBait,
	takeCatches,
	takeWalletShare,
	type ToolWear,
	useLuck,
	wearTool,
} from "@database/repositories/economyRepository";
import { payFromStash } from "@database/repositories/mangoStashRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { collectionLuck, type LogNews, logNews, sizeOf, sizeText } from "@lib/economy/collection.util";
import { SET_TITLES, STASH_TITLE, VISIT_TITLE } from "@lib/economy/cosmetics.util";
import { aboard, findSpot, type FishingSpot, spotOf, SPOTS, spotRows } from "@lib/economy/fishingSpots.util";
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
import { findLuckItem, luckOf } from "@lib/economy/luck.util";
import { boosted, petEffects, type PetEffects, petWait } from "@lib/economy/petEffects.util";
import { haulOf, stackMangoTakes, type Visit, visitKind, visitText } from "@lib/economy/plantation.util";
import { type ProgressNews, progressNote, recordProgress } from "@lib/economy/questActions.util";
import { findItem, findShopItem } from "@lib/economy/shop.util";
import { wonTitleText } from "@lib/economy/wonTitle.util";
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
	/** What the catch changed in the collection log. */
	log?: LogNews;
	/** The drink that helped, as it stands after this cast. */
	drink?: { itemId: string; luck: number; left: number };
	/** Set when the bag was full and the catch was sold on the spot for this much. */
	soldFor?: number;
	readyAt: number;
	/** Where the line was cast, for a fish. */
	spot?: FishingSpot;
	/** Their boat ticket had run out, so they fished from the pier. */
	ashore?: boolean;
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
	const drink = await useLuck(guildId, userId);
	const luck = luckOf(drink?.luck, collectionLuck(account.catchLog));
	const spot = activity === "fish" ? spotOf(account, now) : undefined;
	const caught = rollCatch(spot === undefined ? tool.table : spotRows(spot, tool.table, now), roll(), baited, luck);
	const found = pet !== null && pet.finderChance > 0 && roll() < pet.finderChance;

	let soldFor: number | undefined;
	for (let count = found ? 2 : 1; count > 0; count -= 1) {
		if (await addToBag(guildId, userId, caught.id, BAG_STACKS)) continue;
		const price = boosted(atRate(caught.price, tuning.gatherRate), pet, account.prestige);
		soldFor = (soldFor ?? 0) + price;
		await adjustWallet(guildId, userId, price, "catch-sold");
	}

	const size = sizeOf(caught, roll());
	const log = logNews(await logCatch(guildId, userId, caught.id, found ? 2 : 1, size), caught.id, size);

	const after = await getOrCreateAccount(guildId, userId);
	const held = after.inventory.find((item) => item.itemId === tool.itemId);
	const left = wear === "broke" ? (held?.quantity ?? 0) : held ? (usesLeft(held) ?? 0) : 0;

	const news = await recordProgress(guildId, userId, activity, 1, now);
	return {
		caught,
		tool,
		wear,
		left,
		baited,
		found,
		log,
		readyAt,
		news,
		...(spot === undefined ? {} : { spot, ashore: findSpot(account.fishSpot) !== spot }),
		...(drink === null ? {} : { drink }),
		...(soldFor !== undefined ? { soldFor } : {}),
	};
}

/** Puts catches that no cast or hunt of theirs brought in the bag and the collection; a full bag sells them. */
export async function bagCatches(
	guildId: string,
	userId: string,
	catches: readonly Catch[],
	roll: () => number,
): Promise<{ soldFor: number; news: string[] }> {
	const { pet, prestige } = await getOrCreateAccount(guildId, userId);
	const tuning = await getTuning(guildId);
	let soldFor = 0;
	const news: string[] = [];
	for (const caught of catches) {
		if (!(await addToBag(guildId, userId, caught.id, BAG_STACKS))) {
			const effects = petEffects(pet, Date.now(), tuning.petStrength);
			const price = boosted(atRate(caught.price, tuning.gatherRate), effects, prestige);
			soldFor += price;
			await adjustWallet(guildId, userId, price, "catch-sold");
		}
		const size = sizeOf(caught, roll());
		const log = logNews(await logCatch(guildId, userId, caught.id, 1, size), caught.id, size);
		news.push(...logLines({ log, caught }));
	}
	return { soldFor, news };
}

/** Moves somebody to a spot; the deep sea needs a boat ticket first. */
export async function chooseSpot(
	guildId: string,
	userId: string,
	spotId: string,
	now = Date.now(),
): Promise<FishingSpot> {
	const spot = SPOTS.find((entry) => entry.id === spotId);
	if (spot === undefined)
		throw new UserFacingError("There is no fishing there. `/gather spots` shows where you can go.");
	const account = await getOrCreateAccount(guildId, userId);
	if (spot.ticket !== undefined && !aboard(account, now)) {
		throw new UserFacingError(
			`You need a boat ticket for that: ${formatMesos(spot.ticket)} for a day. \`/gather spots\` sells them.`,
		);
	}
	await setFishSpot(guildId, userId, spot.id);
	return spot;
}

/** Buys a day out at sea, and goes there. */
export async function takeBoat(guildId: string, userId: string, now = Date.now()): Promise<Date> {
	const sea = SPOTS.find((entry) => entry.ticket !== undefined);
	if (sea?.ticket === undefined) throw new UserFacingError("The boat is not running.");
	const account = await getOrCreateAccount(guildId, userId);
	const until = new Date(now + FISHING_SPOTS.boatMs);
	if (await buyBoatTicket(guildId, userId, sea.id, sea.ticket, { now: new Date(now), until })) return until;
	if (aboard(account, now)) throw new UserFacingError("You already have a boat ticket. Press **Fish here** to go out.");
	throw new UserFacingError(strings.economy.insufficientWallet(sea.ticket - account.wallet));
}

const RARITY_LABEL = {
	junk: "junk",
	common: "common",
	uncommon: "uncommon",
	rare: "rare",
	epic: "epic",
	legendary: "legendary",
} as const;

/** The title a catch won by finishing a set. */
export function titleWonBy(result: Pick<GatherResult, "log">): string | undefined {
	return result.log?.finished === undefined ? undefined : SET_TITLES[result.log.finished.id];
}

/** The size of the catch, and whatever it changed in the collection. */
function logLines(result: Pick<GatherResult, "log" | "caught">): string[] {
	const { log, caught } = result;
	if (log === undefined) return [];
	const size = sizeText(caught.id, log.size);
	const lines = [
		log.first
			? `${icon("star")} **New to your collection!** This one is ${size}.`
			: log.best
				? `${icon("star")} Your biggest ${caught.name} yet: **${size}**.`
				: `-# It measures ${size}.`,
	];
	if (log.finished !== undefined) {
		lines.push(
			`${animatedIcon("trophy")} That finishes the **${log.finished.name}**${log.finished.luck > 0 ? `: **+${String(log.finished.luck)} luck** for good` : ""}.`,
		);
		const title = titleWonBy(result);
		if (title !== undefined) lines.push(wonTitleText(title));
	}
	return lines;
}

function drinkLine({ itemId, luck, left }: NonNullable<GatherResult["drink"]>): string {
	const item = findItem(itemId);
	const rest = left > 0 ? `${formatNumber(left)} more to go` : "that was the last of it";
	return `${item?.emoji ?? ""} Your ${item?.name ?? "drink"} added **${String(luck)} luck**, ${rest}.`;
}

/** The sentence a gather answers with, the same from the command and the inventory. */
export function gatherText(result: GatherResult, gatherRate: number): string {
	const { caught, tool } = result;
	const toolName = findItem(tool.itemId)?.name ?? "tool";
	const verb = tool.activity === "fish" ? "You caught" : "You tracked down";
	const lines = [
		`${caught.emoji} ${verb} **${caught.name}** (${RARITY_LABEL[caught.rarity]})${result.spot === undefined ? "" : ` ${result.spot.where}`}, worth ${formatMesos(atRate(caught.price, gatherRate), { bold: true })}.`,
	];
	if (result.ashore === true)
		lines.push(`${icon("ticket")} Your boat ticket ran out, so this was off the pier. \`/gather spots\` has more.`);
	lines.push(...logLines(result));
	if (result.found) lines.push(`${caught.emoji} Your pet sniffed out a second ${caught.name}.`);
	if (result.baited) lines.push(`${BAIT_EMOJI} Your bait kept the junk away.`);
	if (result.drink !== undefined) lines.push(drinkLine(result.drink));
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

/** Claims the scouting cooldown and offers the places; the trip pays when one of them is chosen. */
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
	const places = scoutOffer(roll);
	await offerScout(
		guildId,
		userId,
		offeredAt,
		places.map((place) => place.id),
	);
	return { places, offeredAt, readyAt };
}

export interface ScoutResult extends ScoutOutcome {
	place: ScoutPlace;
	/** Set for the plantation, which pays or takes in its own way. */
	visit?: Visit;
	news?: ProgressNews;
	/** The titles the trip gave them. */
	titles?: string[];
	/** They have been out so often that they came across one of Mango's hiding places. */
	hidingPlace?: boolean;
}

async function robbedBy(guildId: string, account: EconomyAccount, gatherRate: number): Promise<Visit> {
	const { userId } = account;
	const stack = account.wallet < PLANTATION.poorWallet ? stackMangoTakes(account.bag) : null;
	if (stack !== null) {
		const amount = stackValue(stack, gatherRate);
		if (await takeCatches(guildId, userId, stack, amount)) return { kind: "robbed", amount, taken: stack };
	}
	const amount = await takeWalletShare(guildId, userId, PLANTATION.takeShare, PLANTATION.takeCap);
	return { kind: "robbed", amount };
}

async function digUpStash(guildId: string, userId: string, roll: number, gatherRate: number): Promise<Visit> {
	const { findShare, findCap, stashFloor } = PLANTATION;
	const share = await payFromStash(guildId, userId, { share: findShare, cap: findCap, floor: stashFloor });
	const amount = share ?? haulOf(roll, gatherRate);
	if (share === null) await adjustWallet(guildId, userId, amount, "plantation");
	const mango = findItem("golden_mango");
	if (mango) {
		await addInventoryItem(guildId, userId, { itemId: mango.id, name: mango.name, emoji: mango.emoji, quantity: 1 });
	}
	return { kind: "stash", amount, goldenMango: true, ...(share === null ? { bareStash: true } : {}) };
}

/** One visit to the plantation, for a trip already claimed. */
async function visitPlantation(account: EconomyAccount, gatherRate: number, roll: () => number): Promise<Visit> {
	const { guildId, userId } = account;
	const kind = visitKind(roll());
	if (kind === "robbed") return robbedBy(guildId, account, gatherRate);
	if (kind === "stash") return digUpStash(guildId, userId, roll(), gatherRate);

	const amount = haulOf(roll(), gatherRate);
	await adjustWallet(guildId, userId, amount, "plantation");
	return { kind, amount };
}

/** Gives the titles a trip earned and the account lacks; the stash's also comes with trip number `PLANTATION.titleTrips`. */
async function tripTitles(
	account: EconomyAccount,
	visit?: Visit,
): Promise<Pick<ScoutResult, "titles" | "hidingPlace">> {
	const { guildId, userId } = account;
	const lacks = (title: string): boolean => account.cosmetics?.includes(title) !== true;
	const dugUp = visit?.kind === "stash";
	const enoughTrips = (account.deeds?.scout ?? 0) + 1 >= PLANTATION.titleTrips;
	const titles = [
		...(visit !== undefined && lacks(VISIT_TITLE) ? [VISIT_TITLE] : []),
		...((dugUp || enoughTrips) && lacks(STASH_TITLE) ? [STASH_TITLE] : []),
	];
	for (const title of titles) await grantCosmetic(guildId, userId, title);
	return {
		...(titles.length === 0 ? {} : { titles }),
		...(titles.includes(STASH_TITLE) && !dugUp ? { hidingPlace: true } : {}),
	};
}

/** Pays the trip offered at `offeredAt` once, for one of the places it offered. */
export async function finishScout(
	guildId: string,
	userId: string,
	placeId: string,
	offeredAt: Date,
	roll: () => number,
): Promise<ScoutResult> {
	const place = findPlace(placeId);
	if (!place) throw new UserFacingError("That place is not on the map any more.");
	if (!(await claimScout(guildId, userId, offeredAt, place.id))) {
		throw new UserFacingError("You have already been on that trip. `/gather scout` starts another.");
	}

	const tuning = await getTuning(guildId);
	const account = await getOrCreateAccount(guildId, userId);
	if (place.risk === "secret") {
		const visit = await visitPlantation(account, tuning.gatherRate, roll);
		const coins = visit.kind === "robbed" ? 0 : visit.amount;
		return {
			place,
			coins,
			visit,
			...(await tripTitles(account, visit)),
			news: await recordProgress(guildId, userId, "scout"),
		};
	}
	const found = scoutOutcome(place.risk, [roll(), roll(), roll()], tuning.gatherRate);
	const pet = petEffects(account.pet, Date.now(), tuning.petStrength);
	const outcome = { ...found, coins: boosted(found.coins, pet, account.prestige) };
	if (outcome.coins > 0) await adjustWallet(guildId, userId, outcome.coins, "scout-trip");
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
	return {
		place,
		...outcome,
		...(await tripTitles(account)),
		news: await recordProgress(guildId, userId, "scout"),
	};
}

/** `roll` only picks which of Mango's lines a visit gets. */
export function scoutText(result: ScoutResult, roll = 0): string {
	const lines = result.visit === undefined ? tripLines(result) : [visitText(result.visit, roll)];
	if (result.visit?.goldenMango === true) {
		const mango = findItem("golden_mango");
		lines.push(
			`${mango?.emoji ?? ""} You also found a **${mango?.name ?? ""}**. Use it from \`/inventory\` for **+${String(LUCK.goldenMango.luck)} luck**.`,
		);
	}
	if (result.hidingPlace === true) {
		lines.push(`${icon("search")} On the way home you came across one of Mango's hiding places. It is empty now.`);
	}
	lines.push(...(result.titles ?? []).map(wonTitleText));
	const note = result.news ? progressNote(result.news) : "";
	if (note !== "") lines.push(note);
	return lines.join("\n");
}

function tripLines(result: ScoutResult): string[] {
	const lines = [
		result.coins > 0
			? `${result.place.emoji} You searched ${result.place.name} and found ${formatMesos(result.coins, { bold: true })}.`
			: `${result.place.emoji} You searched ${result.place.name} and came back empty-handed.`,
	];
	if (result.find === "bait")
		lines.push(`${BAIT_EMOJI} You also found **${String(BAIT_PER_FIND)} bait**: your next casts catch no junk.`);
	if (result.find === "padlock") lines.push(`${icon("lock")} You also found a **Padlock**. It is in your inventory.`);
	return lines;
}

export interface ItemUse {
	note: string;
	news?: ProgressNews | undefined;
	/** A title it won. */
	title?: string | undefined;
}

/** The inventory's button beside an item: a cast with a rod, a hunt with a rifle, or a drink of something lucky. */
export async function useItem(guildId: string, userId: string, itemId: string, roll: () => number): Promise<ItemUse> {
	if (findLuckItem(itemId) !== undefined) return { note: await drink(guildId, userId, itemId) };
	const tool = findTool(itemId);
	if (!tool) throw new UserFacingError("That is not something you can use.");
	const result = await gather(guildId, userId, tool.activity, roll);
	return {
		note: gatherText(result, (await getTuning(guildId)).gatherRate),
		news: result.news,
		title: titleWonBy(result),
	};
}

async function drink(guildId: string, userId: string, itemId: string): Promise<string> {
	const lucky = findLuckItem(itemId);
	const item = findItem(itemId);
	if (lucky === undefined || item === undefined) throw new UserFacingError("That is not something you can use.");

	if (!(await drinkLuck(guildId, userId, lucky, LUCK.maxUses))) {
		const { inventory, luckBoost } = await getOrCreateAccount(guildId, userId);
		if (!inventory.some((entry) => entry.itemId === itemId && entry.quantity > 0)) {
			throw new UserFacingError(`You have no ${item.name} left.`);
		}
		const working = findItem(luckBoost?.itemId ?? "")?.name ?? "last drink";
		throw new UserFacingError(
			luckBoost?.itemId === itemId
				? `You cannot store more than ${String(LUCK.maxUses)} lucky casts. Go fishing or hunting first.`
				: `Your ${working} still has ${String(luckBoost?.left ?? 0)} casts or hunts to go. Use those first, so nothing is wasted.`,
		);
	}
	const { luckBoost } = await getOrCreateAccount(guildId, userId);
	return `You had a ${item.emoji} **${item.name}**. That is **+${String(lucky.luck)} luck** for your next **${formatNumber(luckBoost?.left ?? lucky.uses)}** casts or hunts.`;
}

/** Sells every stack in the bag, one stack at a time so each is paid once. */
export async function sellBag(guildId: string, userId: string): Promise<Sale> {
	const account = await getOrCreateAccount(guildId, userId);
	const tuning = await getTuning(guildId);
	const pet = petEffects(account.pet, Date.now(), tuning.petStrength);
	let sold = 0;
	let coins = 0;
	const notes: string[] = [];

	for (const stack of heldStacks(account.bag)) {
		const sale = await sellStack(guildId, userId, stack.itemId, {
			gatherRate: tuning.gatherRate,
			pet,
			prestige: account.prestige ?? 0,
		});
		sold += sale.sold;
		coins += sale.coins;
		if (sale.note !== "") notes.push(sale.note);
	}
	return { sold, coins, note: notes.join("\n") };
}

interface Sale {
	sold: number;
	coins: number;
	/** Quests, achievements and first steps the sale finished. */
	note: string;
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

/** Sells one kind of catch, taking the stack and paying for it at once; a pet's boost and any prestige land on the sale. */
export async function sellStack(guildId: string, userId: string, itemId: string, rates?: SaleRates): Promise<Sale> {
	if (!findCatch(itemId)) return { sold: 0, coins: 0, note: "" };
	const { gatherRate, pet, prestige } = rates ?? (await saleRates(guildId, userId));
	const sale = await sellCatches(guildId, userId, itemId, (quantity) =>
		boosted(stackValue({ itemId, quantity }, gatherRate), pet, prestige),
	);
	return { ...sale, note: progressNote(await recordProgress(guildId, userId, "sell", sale.sold)) };
}
