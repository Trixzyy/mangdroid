import { type Guild, MessageFlags } from "discord.js";
import { CAREERS } from "@config/constants";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import {
	addBusiness,
	addInventoryItem,
	buyCosmetic,
	fillSlot,
	improveBusiness,
	getOrCreateAccount,
	removeBusiness,
	sellHouse,
	leaveJob,
	lookAtAccount,
	takeJob,
	wearCosmetic,
} from "@database/repositories/economyRepository";
import { linesOf, successEmbed } from "@lib/discord";
import {
	amountBought,
	buyShopRole,
	changeWait,
	decodeShopState,
	FACILITY_TEXT,
	facilityLevel,
	findBusiness,
	findCosmetic,
	findEntry,
	findHouse,
	findJob,
	findPet,
	findShopItem,
	hasFacility,
	itemPrice,
	nextFacility,
	firstStepsNote,
	isPetRarity,
	JOBS,
	NO_JOB,
	jobFreeAt,
	jobNeeds,
	listState,
	ownsCosmetic,
	quitConfirmScreen,
	sectionFor,
	sellBack,
	sellConfirmScreen,
	SHOP_ID,
	shopBalances,
	shopScreen,
	type ShopState,
} from "@lib/economy";
import { formatMesos } from "@lib/format";

/** Why a purchase did not happen; the price goes with the goods or not at all, so nothing was taken. */
async function notSold(guildId: string, userId: string, price: number, otherwise: string): Promise<UserFacingError> {
	const { wallet } = await lookAtAccount(guildId, userId);
	return new UserFacingError(
		wallet < price ? "You cannot afford that any more." : `${otherwise} You were not charged.`,
	);
}

async function purchase(
	state: ShopState,
	guild: Guild,
	userId: string,
	account: EconomyAccount,
	amount: number,
): Promise<string> {
	const id = state.selectedId ?? "";
	const guildId = guild.id;

	switch (state.section) {
		case "home":
			throw new UserFacingError("That is no longer for sale.");

		case "houses": {
			const house = findHouse(id);
			if (!house) throw new UserFacingError("That house is no longer for sale.");
			if (account.house !== null) throw new UserFacingError("You already own a house. Sell it first.");

			const moved = await fillSlot(
				guildId,
				userId,
				"house",
				{
					houseId: house.id,
					name: house.name,
					emoji: house.emoji,
					value: house.price,
					purchasedAt: new Date(),
				},
				house.price,
			);
			if (!moved) throw await notSold(guildId, userId, house.price, "You already own a house.");

			return `You bought ${house.emoji} **${house.name}**.`;
		}

		case "businesses": {
			const business = findBusiness(id);
			if (!business) throw new UserFacingError("That business is no longer for sale.");
			if (account.businesses.some((owned) => owned.businessId === business.id)) {
				throw new UserFacingError("You already own that business.");
			}

			const added = await addBusiness(
				guildId,
				userId,
				{
					businessId: business.id,
					name: business.name,
					emoji: business.emoji,
					level: 1,
					income: business.income,
					purchasedAt: new Date(),
					lastCollected: null,
				},
				business.price,
			);
			if (!added) throw await notSold(guildId, userId, business.price, "You already own that business.");

			return `You bought ${business.emoji} **${business.name}**.`;
		}

		case "jobs": {
			const job = findJob(id);
			if (!job || job.retired === true) throw new UserFacingError("That job is no longer going.");

			const owned = account.inventory.filter((entry) => entry.quantity > 0).map((entry) => entry.itemId);
			const missing = jobNeeds(job, owned, account.worked);
			if (missing !== null) throw new UserFacingError(missing);

			await getOrCreateAccount(guildId, userId);
			const now = Date.now();
			const changing = { at: new Date(now), notSince: new Date(now - CAREERS.changeMs) };
			if (account.job === job.name) throw new UserFacingError("This is already your job.");
			if (!(await takeJob(guildId, userId, job.name, changing))) {
				const { jobChangedAt } = await getOrCreateAccount(guildId, userId);
				throw new UserFacingError(changeWait(jobFreeAt(jobChangedAt, now) ?? now));
			}
			return linesOf(`You are now a ${job.emoji} **${job.name}**.`, await firstStepsNote(guildId, userId));
		}

		case "pets": {
			const pet = findPet(id);
			if (!pet) throw new UserFacingError("That pet is no longer available.");
			if (account.pet !== null) throw new UserFacingError("You already have a pet. Rehome it first.");

			const adopted = await fillSlot(
				guildId,
				userId,
				"pet",
				{
					petId: pet.id,
					name: pet.name,
					type: pet.name,
					emoji: pet.emoji,
					happiness: 100,
					hunger: 100,
					purchasedAt: new Date(),
					lastFed: new Date(),
					lastWalked: new Date(),
				},
				pet.price,
			);
			if (!adopted) throw await notSold(guildId, userId, pet.price, "You already have a pet.");

			return `You adopted ${pet.emoji} **${pet.name}**. \`/pet view\` shows what it does for you, and \`/pet feed\` and \`/pet walk\` keep it happy.`;
		}

		case "items": {
			const item = findShopItem(id);
			if (!item) throw new UserFacingError("That item is no longer for sale.");

			const price = itemPrice(item.price, facilityLevel(account.businesses, "supermarket")) * amount;
			const added = await addInventoryItem(
				guildId,
				userId,
				{ itemId: item.id, name: item.name, emoji: item.emoji, quantity: amount },
				item.maxHeld,
				price,
			);
			if (added === null) {
				const full =
					item.maxHeld === undefined
						? `I could not give you the ${item.name}. Try again.`
						: `You can hold at most ${String(item.maxHeld)} ${item.name}s.`;
				throw await notSold(guildId, userId, price, full);
			}

			return `Bought ${amount > 1 ? `**${String(amount)}** ` : ""}${item.emoji} **${item.name}** for ${formatMesos(price, { bold: true })}.`;
		}

		case "titles":
		case "styles": {
			const cosmetic = findCosmetic(id);
			if (cosmetic?.price === undefined) throw new UserFacingError("That is not for sale.");

			await getOrCreateAccount(guildId, userId);
			if (!(await buyCosmetic(guildId, userId, cosmetic, cosmetic.price))) {
				throw await notSold(guildId, userId, cosmetic.price, `You already own ${cosmetic.name}.`);
			}
			return `You bought **${cosmetic.name}** and put it on. It shows on your profile, stats, rank card and the leaderboard.`;
		}

		case "roles": {
			const member = await guild.members.fetch(userId).catch(() => null);
			if (member === null) throw new UserFacingError("You are no longer in this server.");
			return buyShopRole(guild, member, id);
		}
	}
}

/** A refund falls when the full month ends, so what the confirmation said has to still be true. */
function sameRefund(refund: number, state: ShopState): void {
	if (state.price === undefined || state.price === refund) return;
	throw new UserFacingError(`That now sells for ${formatMesos(refund)}. Press Sell again if you still want to.`);
}

/** Taken off the account in the update that pays for it, so a second press finds nothing left to sell. */
async function sellOwnHouse(account: EconomyAccount, state: ShopState): Promise<{ name: string; refund: number }> {
	if (account.house === null) throw new UserFacingError("You do not own a house.");
	if (state.selectedId !== undefined && state.selectedId !== account.house.houseId) {
		throw new UserFacingError("You no longer own that house. Open the shop again to sell the one you have.");
	}
	const { refund } = sellBack(account.house.value, account.house.purchasedAt, account.convertedAt, Date.now());
	sameRefund(refund, state);
	if (!(await sellHouse(account.guildId, account.userId, account.house, refund))) {
		throw new UserFacingError("That house has already been sold.");
	}
	return { name: account.house.name, refund };
}

async function sellBusiness(account: EconomyAccount, state: ShopState): Promise<{ name: string; refund: number }> {
	const businessId = state.selectedId ?? "";
	const owned = account.businesses.find((business) => business.businessId === businessId);
	if (owned === undefined) throw new UserFacingError("You do not own that business.");
	const price = findBusiness(businessId)?.price ?? 0;
	const { refund } = sellBack(price, owned.purchasedAt, account.convertedAt, Date.now());
	sameRefund(refund, state);
	if (!(await removeBusiness(account.guildId, account.userId, owned, refund))) {
		throw new UserFacingError("That business has already been sold.");
	}
	return { name: owned.name, refund };
}

/** Moves a business one level on; the price in the button is the level it was drawn for. */
async function improve(account: EconomyAccount, state: ShopState): Promise<string> {
	const businessId = state.selectedId ?? "";
	const owned = account.businesses.find((business) => business.businessId === businessId);
	if (owned === undefined || !hasFacility(businessId)) throw new UserFacingError("You do not own that business.");
	const level = facilityLevel(account.businesses, businessId);
	const next = nextFacility(businessId, level);
	if (next === undefined) throw new UserFacingError("There is nothing left to improve there.");
	if (state.price !== next.price) {
		throw new UserFacingError(`You have already improved ${owned.name}. Open it again to see what comes next.`);
	}
	const { guildId, userId } = account;
	if (!(await improveBusiness(guildId, userId, businessId, level, next.price))) {
		throw await notSold(guildId, userId, next.price, "That business has just changed. Have another look.");
	}
	return `Improved ${owned.emoji} **${owned.name}** with a **${FACILITY_TEXT[businessId].name}**: ${next.does.toLowerCase()}.`;
}

export default defineButton({
	id: SHOP_ID,
	ownerOnly: true,

	async run(interaction, context) {
		const guild = interaction.guild;
		if (guild === null) return;

		const guildId = guild.id;
		const userId = interaction.user.id;
		const state = decodeShopState(context.args);

		if (interaction.isStringSelectMenu()) {
			const [picked = ""] = interaction.values;
			const from = state.from === undefined ? {} : { from: state.from };
			const next: ShopState =
				context.action === "rarity"
					? { section: "pets", ...(isPetRarity(picked) ? { rarity: picked } : {}), ...from }
					: { section: sectionFor(picked), ...from };
			await interaction.update(
				shopScreen(next, await shopBalances(guild, userId, await lookAtAccount(guildId, userId)), userId),
			);
			return;
		}

		if (!interaction.isButton()) return;

		if (context.action === "nav" || context.action === "page" || context.action === "open") {
			const shown = context.action === "open" ? state : listState(state);
			await interaction.update(
				shopScreen(shown, await shopBalances(guild, userId, await lookAtAccount(guildId, userId)), userId),
			);
			return;
		}

		if (context.action === "quit" || context.action === "quit-yes") {
			const balances = await shopBalances(guild, userId, await lookAtAccount(guildId, userId));
			if (!JOBS.some((job) => job.name === balances.job)) throw new UserFacingError("You have no job to leave.");
			if (context.action === "quit") {
				await interaction.update(quitConfirmScreen(balances, userId, state));
				return;
			}

			await leaveJob(guildId, userId, NO_JOB);
			const note = `You left your job as a **${balances.job}**.`;
			const after = await shopBalances(guild, userId, await lookAtAccount(guildId, userId));
			await interaction.update(shopScreen(listState(state), after, userId, note));
			return;
		}

		if (context.action === "put-on") {
			const cosmetic = findCosmetic(context.args[0]);
			if (cosmetic === undefined || !ownsCosmetic(await lookAtAccount(guildId, userId), cosmetic)) {
				throw new UserFacingError("You do not have that one yet.");
			}
			await wearCosmetic(guildId, userId, cosmetic.slot, cosmetic.id);
			await interaction.reply({
				embeds: [
					successEmbed(
						`You are now wearing **${cosmetic.name}**. It shows on your profile, stats, rank card and the leaderboard.\n` +
							"-# `/shop section:looks` has all of yours, to change or take off.",
					),
				],
				flags: MessageFlags.Ephemeral,
			});
			return;
		}

		if (context.action === "wear" || context.action === "off") {
			const cosmetic = findCosmetic(state.selectedId);
			const account = await lookAtAccount(guildId, userId);
			if (cosmetic === undefined || !ownsCosmetic(account, cosmetic)) {
				throw new UserFacingError("You do not have that one yet.");
			}
			const worn = context.action === "wear" ? cosmetic.id : null;
			await wearCosmetic(guildId, userId, cosmetic.slot, worn);

			const balances = await shopBalances(guild, userId, await lookAtAccount(guildId, userId));
			const note = `You ${worn === null ? "took off" : "are now wearing"} **${cosmetic.name}**.`;
			await interaction.update(shopScreen(listState(state), balances, userId, note));
			return;
		}

		if (context.action === "improve") {
			const note = await improve(await lookAtAccount(guildId, userId), state);
			const balances = await shopBalances(guild, userId, await lookAtAccount(guildId, userId));
			await interaction.update(shopScreen(listState(state), balances, userId, note));
			return;
		}

		if (context.action === "sell") {
			const account = await lookAtAccount(guildId, userId);
			const section = state.section === "businesses" ? "businesses" : "houses";
			const balances = await shopBalances(guild, userId, account);
			const entry = findEntry({ section }, balances, state.selectedId ?? "");
			if (entry?.owned !== true) throw new UserFacingError("That is not something you own.");

			await interaction.update(sellConfirmScreen(entry, balances, userId, { ...state, section }));
			return;
		}

		if (context.action === "sell-no") {
			await interaction.update(
				shopScreen(
					{
						section: state.section === "businesses" ? "businesses" : "houses",
						...(state.from ? { from: state.from } : {}),
					},
					await shopBalances(guild, userId, await lookAtAccount(guildId, userId)),
					userId,
				),
			);
			return;
		}

		if (context.action === "sell-yes") {
			const account = await lookAtAccount(guildId, userId);
			const sold =
				state.section === "businesses" ? await sellBusiness(account, state) : await sellOwnHouse(account, state);

			const updated = await lookAtAccount(guildId, userId);
			await interaction.update(
				shopScreen(
					{
						section: state.section === "businesses" ? "businesses" : "houses",
						...(state.from ? { from: state.from } : {}),
					},
					await shopBalances(guild, userId, updated),
					userId,
					`Sold **${sold.name}** for ${formatMesos(sold.refund, { bold: true, icon: true })}.`,
				),
			);
			return;
		}

		const amount = amountBought(context.action);
		if (amount === null) return;

		const account = await lookAtAccount(guildId, userId);

		// Re-checked, since the money may have been spent after the screen rendered.
		const balances = await shopBalances(guild, userId, account);
		const entry = findEntry(state, balances, state.selectedId ?? "");
		if (entry?.blocked !== undefined) throw new UserFacingError(entry.blocked);
		if (entry !== undefined && state.price !== undefined && state.price !== entry.price) {
			await interaction.update(shopScreen(state, balances, userId));
			return;
		}

		const message = await purchase(state, guild, userId, account, amount);
		const updated = await lookAtAccount(guildId, userId);

		await interaction.update(shopScreen(listState(state), await shopBalances(guild, userId, updated), userId, message));
	},
});
