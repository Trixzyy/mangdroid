import { describeWithMongo } from "../../helpers/mongo";
import petButton from "@buttons/pet";
import { Economy } from "@database/models/economy.schema";
import { feedPet, readPetCard, walkPet } from "@lib/economy/petActions.util";
import { createMockClient } from "@tests/helpers/mocks";

const GUILD = "900000000000000001";
const ALICE = "100000000000000001";
const LONG_AGO = new Date(Date.now() - 20 * 3_600_000);

describeWithMongo("looking after a pet", () => {
	const stored = () => Economy.findOne({ guildId: GUILD, userId: ALICE }).lean();

	beforeEach(async () => {
		await Economy.create({
			guildId: GUILD,
			userId: ALICE,
			wallet: 1_000,
			pet: {
				petId: "dragon",
				name: "Ember*",
				type: "dragon",
				emoji: "🐉",
				happiness: 100,
				hunger: 100,
				purchasedAt: LONG_AGO,
				lastFed: LONG_AGO,
				lastWalked: LONG_AGO,
			},
		});
	});

	it("feeds for the price on the button and fills the pet up", async () => {
		await feedPet(GUILD, ALICE);

		const after = await stored();
		expect(after?.wallet).toBeLessThan(1_000);
		expect(after?.pet?.lastFed?.getTime()).toBeGreaterThan(LONG_AGO.getTime());
		expect(JSON.stringify(await readPetCard(GUILD, ALICE))).toContain("**100%** full");
	});

	it("feeds nothing to a pet its owner cannot pay for", async () => {
		await Economy.updateOne({ guildId: GUILD }, { wallet: 0 });
		await expect(feedPet(GUILD, ALICE)).rejects.toThrow();
		expect((await stored())?.pet?.lastFed).toEqual(LONG_AGO);
	});

	it("walks for free", async () => {
		await walkPet(GUILD, ALICE);
		expect((await stored())?.wallet).toBe(1_000);
	});

	it("redraws the card with what the press did, and the name as text", async () => {
		const update = jest.fn(() => Promise.resolve());
		const pressed = { guildId: GUILD, user: { id: ALICE }, isButton: () => true, update };
		await petButton.run(pressed as never, { client: createMockClient(), action: "walk", args: [ALICE] });

		const card = JSON.stringify(update.mock.calls);
		expect(card).toContain("Happiness is now **100%**");
		expect(card).toContain("Ember\\\\*");
	});

	it("says how to get a pet to somebody without one", async () => {
		await expect(readPetCard(GUILD, "100000000000000009")).rejects.toThrow(/pet shop/);
	});
});
