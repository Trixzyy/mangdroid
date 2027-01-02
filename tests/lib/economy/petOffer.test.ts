import { setAccount } from "../../helpers/economyAccount";
import { findAccount, getOrCreateAccount } from "@database/repositories/economyRepository";
import { giveByHand } from "@lib/economy/giftActions.util";
import { readPetOffer, takePetOffer } from "@lib/economy/petOffer.util";
import { type Gift } from "@testify/shared";
import { textOf } from "@tests/helpers/containers";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const ANN = "200000000000000001";
const BOB: Gift = { kind: "pet", id: "hedgehog", amount: 1 };
const RECEIPT = "11111111-2222-4333-8444-555555555555";

const pet = (petId: string) => ({
	petId,
	name: "Rex",
	type: "Husky",
	emoji: "🐕",
	happiness: 100,
	hunger: 100,
	purchasedAt: new Date(),
	lastFed: null,
	lastWalked: null,
});

describeWithMongo("a pet offered to somebody who has one", () => {
	const take = (over: string) => takePetOffer(GUILD, ANN, BOB.id, RECEIPT, over);

	beforeEach(async () => {
		await getOrCreateAccount(GUILD, ANN);
		await setAccount(GUILD, ANN, { wallet: 0, pet: pet("dog") });
	});

	it("changes nothing until they choose, then swaps once and pays for the one they gave up", async () => {
		expect(await giveByHand(GUILD, ANN, BOB, { canOffer: true })).toBe("waiting");
		expect((await findAccount(GUILD, ANN))?.pet?.petId).toBe("dog");
		expect(textOf(await readPetOffer(GUILD, ANN, BOB.id, RECEIPT))).toContain("Swap");

		await Promise.allSettled([take("dog"), take("dog")]);
		expect(await findAccount(GUILD, ANN)).toMatchObject({ wallet: 12_500, pet: { petId: "hedgehog", gift: true } });

		await expect(take("hedgehog")).rejects.toThrow(/already collected/);
		await expect(readPetOffer(GUILD, ANN, BOB.id, RECEIPT)).rejects.toThrow(/already collected/);
	});

	it("never gives up another pet than the one they agreed to", async () => {
		await setAccount(GUILD, ANN, { pet: pet("phoenix") });
		await expect(take("dog")).rejects.toThrow(/changed since/);
		expect((await findAccount(GUILD, ANN))?.pet?.petId).toBe("phoenix");
	});

	it("brings it straight home for somebody who has rehomed theirs since", async () => {
		await setAccount(GUILD, ANN, { pet: null });
		await take("");
		expect((await findAccount(GUILD, ANN))?.pet?.petId).toBe("hedgehog");
	});
});
