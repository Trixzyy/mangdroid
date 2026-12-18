import { type Guild } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import {
	addBusiness,
	addInventoryItem,
	adjustWallet,
	debitWallet,
	emptySlot,
	fillSlot,
	removeBusiness,
	requireAccount,
	setFields,
} from "@database/repositories/economyRepository";
import {
	type Balances,
	balancesOf,
	buyShopRole,
	decodeShopState,
	findBusiness,
	findEntry,
	findHouse,
	findJob,
	findPet,
	findShopItem,
	sellBack,
	sellConfirmScreen,
	SHOP_ID,
	shopScreen,
	type ShopState,
	rolesForSale,
} from "@lib/economy";
import { formatMesos } from "@lib/format";

/** The roles on sale are read with every screen, since a role can be moved or deleted while the shop is open. */
async function balancesFor(guild: Guild, userId: string, account: EconomyAccount): Promise<Balances> {
	const member = await guild.members.fetch(userId).catch(() => null);
	return balancesOf(account, await rolesForSale(guild, member));
}

async function purchase(state: ShopState, guild: Guild, userId: string, account: EconomyAccount): Promise<string> {
	const id = state.selectedId ?? "";
	const guildId = guild.id;

	switch (state.section) {
		case "houses": {
			const house = findHouse(id);
			if (!house) throw new UserFacingError("That house is no longer for sale.");
			if (account.house !== null) throw new UserFacingError("You already own a house. Sell it first.");

			if (!(await debitWallet(guildId, userId, house.price))) {
				throw new UserFacingError("You cannot afford that any more.");
			}

			const moved = await fillSlot(guildId, userId, "house", {
				houseId: house.id,
				name: house.name,
				emoji: house.emoji,
				value: house.price,
				purchasedAt: new Date(),
			});
			if (!moved) {
				await adjustWallet(guildId, userId, house.price);
				throw new UserFacingError("You already own a house, so your money has gone back.");
			}

			return `You bought ${house.emoji} **${house.name}**.`;
		}

		case "businesses": {
			const business = findBusiness(id);
			if (!business) throw new UserFacingError("That business is no longer for sale.");
			if (account.businesses.some((owned) => owned.businessId === business.id)) {
				throw new UserFacingError("You already own that business.");
			}

			if (!(await debitWallet(guildId, userId, business.price))) {
				throw new UserFacingError("You cannot afford that any more.");
			}

			const added = await addBusiness(guildId, userId, {
				businessId: business.id,
				name: business.name,
				emoji: business.emoji,
				level: 1,
				income: business.income,
				purchasedAt: new Date(),
				lastCollected: null,
			});
			if (!added) {
				await adjustWallet(guildId, userId, business.price);
				throw new UserFacingError("You already own that business, so your money has gone back.");
			}

			return `You bought ${business.emoji} **${business.name}**.`;
		}

		case "jobs": {
			const job = findJob(id);
			if (!job) throw new UserFacingError("That job is no longer going.");

			const owned = account.inventory.filter((entry) => entry.quantity > 0).map((entry) => entry.itemId);
			const missing = job.requirements.filter((required) => !owned.includes(required));
			if (missing.length > 0) throw new UserFacingError(`You still need: ${missing.join(", ")}.`);

			await setFields(guildId, userId, { job: job.name });
			return `You are now a ${job.emoji} **${job.name}**.`;
		}

		case "pets": {
			const pet = findPet(id);
			if (!pet) throw new UserFacingError("That pet is no longer available.");
			if (account.pet !== null) throw new UserFacingError("You already have a pet. Rehome it first.");

			if (!(await debitWallet(guildId, userId, pet.price))) {
				throw new UserFacingError("You cannot afford that any more.");
			}

			const adopted = await fillSlot(guildId, userId, "pet", {
				petId: pet.id,
				name: pet.name,
				type: pet.name,
				emoji: pet.emoji,
				happiness: 100,
				hunger: 100,
				purchasedAt: new Date(),
				lastFed: new Date(),
				lastWalked: new Date(),
			});
			if (!adopted) {
				await adjustWallet(guildId, userId, pet.price);
				throw new UserFacingError("You already have a pet, so your money has gone back.");
			}

			return `You adopted ${pet.emoji} **${pet.name}**. \`/pet view\` shows what it does for you, and \`/pet feed\` and \`/pet walk\` keep it happy.`;
		}

		case "items": {
			const item = findShopItem(id);
			if (!item) throw new UserFacingError("That item is no longer for sale.");

			if (!(await debitWallet(guildId, userId, item.price))) {
				throw new UserFacingError("You cannot afford that any more.");
			}

			const added = await addInventoryItem(
				guildId,
				userId,
				{ itemId: item.id, name: item.name, emoji: item.emoji, quantity: 1 },
				item.maxHeld,
			);
			if (added === null) {
				await adjustWallet(guildId, userId, item.price);
				throw new UserFacingError(
					`You can hold at most ${String(item.maxHeld ?? 1)} ${item.name}s, so your money has gone back.`,
				);
			}

			return `Bought ${item.emoji} **${item.name}** for ${formatMesos(item.price, { bold: true })}.`;
		}

		case "roles": {
			const member = await guild.members.fetch(userId).catch(() => null);
			if (member === null) throw new UserFacingError("You are no longer in this server.");
			return buyShopRole(guild, member, id);
		}
	}
}

/** Taken off the account before the money moves, so a second press finds nothing left to sell. */
async function sellHouse(account: EconomyAccount): Promise<{ name: string; refund: number }> {
	if (account.house === null) throw new UserFacingError("You do not own a house.");
	const { refund } = sellBack(account.house.value, account.house.purchasedAt, account.convertedAt, Date.now());
	if (!(await emptySlot(account.guildId, account.userId, "house", account.house.houseId))) {
		throw new UserFacingError("That house has already been sold.");
	}
	await adjustWallet(account.guildId, account.userId, refund);
	return { name: account.house.name, refund };
}

async function sellBusiness(account: EconomyAccount, businessId: string): Promise<{ name: string; refund: number }> {
	const owned = account.businesses.find((business) => business.businessId === businessId);
	if (owned === undefined) throw new UserFacingError("You do not own that business.");
	const price = findBusiness(businessId)?.price ?? 0;
	const { refund } = sellBack(price, owned.purchasedAt, account.convertedAt, Date.now());
	if (!(await removeBusiness(account.guildId, account.userId, businessId))) {
		throw new UserFacingError("That business has already been sold.");
	}
	await adjustWallet(account.guildId, account.userId, refund);
	return { name: owned.name, refund };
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

		if (context.action === "pick" && interaction.isStringSelectMenu()) {
			const [picked] = interaction.values;
			await interaction.update(
				shopScreen(
					{ ...state, ...(picked !== undefined ? { selectedId: picked } : {}) },
					await balancesFor(guild, userId, await requireAccount(guildId, userId)),
					userId,
				),
			);
			return;
		}

		if (!interaction.isButton()) return;

		if (context.action === "nav" || context.action === "page") {
			const { selectedId: _cleared, ...withoutSelection } = state;
			await interaction.update(
				shopScreen(withoutSelection, await balancesFor(guild, userId, await requireAccount(guildId, userId)), userId),
			);
			return;
		}

		if (context.action === "sell") {
			const account = await requireAccount(guildId, userId);
			const section = state.section === "businesses" ? "businesses" : "houses";
			const balances = await balancesFor(guild, userId, account);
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
					await balancesFor(guild, userId, await requireAccount(guildId, userId)),
					userId,
				),
			);
			return;
		}

		if (context.action === "sell-yes") {
			const account = await requireAccount(guildId, userId);
			const sold =
				state.section === "businesses" ? await sellBusiness(account, state.selectedId ?? "") : await sellHouse(account);

			const updated = await requireAccount(guildId, userId);
			await interaction.update(
				shopScreen(
					{
						section: state.section === "businesses" ? "businesses" : "houses",
						...(state.from ? { from: state.from } : {}),
					},
					await balancesFor(guild, userId, updated),
					userId,
					`Sold **${sold.name}** for ${formatMesos(sold.refund, { bold: true, icon: true })}.`,
				),
			);
			return;
		}

		if (context.action !== "buy") return;

		const account = await requireAccount(guildId, userId);

		// Re-checked, since the money may have been spent after the screen rendered.
		const entry = findEntry(state, await balancesFor(guild, userId, account), state.selectedId ?? "");
		if (entry?.blocked !== undefined) throw new UserFacingError(entry.blocked);

		const message = await purchase(state, guild, userId, account);
		const updated = await requireAccount(guildId, userId);

		await interaction.update(
			shopScreen(
				{ section: state.section, ...(state.from ? { from: state.from } : {}) },
				await balancesFor(guild, userId, updated),
				userId,
				message,
			),
		);
	},
});
