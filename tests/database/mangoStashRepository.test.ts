import { describeWithMongo } from "../helpers/mongo";
import { addToStash } from "../helpers/stash";
import { resetGuild } from "@database/repositories/economyRepository";
import { purgeGuild } from "@database/repositories/guildRepository";
import { getStash, payFromStash } from "@database/repositories/mangoStashRepository";

const GUILD = "111111111111111111";
const OTHER = "999999999999999999";
const FINDER = "222222222222222222";
const FIND = { share: 0.25, cap: 25_000, floor: 10_000 };

describeWithMongo("Mango's Stash", () => {
	it("starts empty, adds up, and is each server's own", async () => {
		expect(await getStash(GUILD)).toBe(0);
		await Promise.all([
			addToStash(GUILD, 3000, "stash-catch"),
			addToStash(GUILD, 2000, "stash-catch"),
			addToStash(OTHER, 50, "stash-catch"),
		]);
		await addToStash(GUILD, 0, "stash-catch");
		expect(await getStash(GUILD)).toBe(5000);
	});

	/** Two finders at once must share what is there, never be paid the same mesos twice. */
	it("pays out only what it holds when two find it together", async () => {
		await addToStash(GUILD, 40_000, "stash-catch");

		const found = await Promise.all([payFromStash(GUILD, FINDER, FIND), payFromStash(GUILD, FINDER, FIND)]);

		expect(found.map(Number).sort((a, b) => a - b)).toEqual([7500, 10_000]);
		expect(await getStash(GUILD)).toBe(22_500);
	});

	it("caps a find, and keeps a nearly empty stash as it is", async () => {
		await addToStash(GUILD, 400_000, "stash-catch");
		expect(await payFromStash(GUILD, FINDER, FIND)).toBe(25_000);

		await addToStash(OTHER, 9_999, "stash-catch");
		expect(await payFromStash(OTHER, FINDER, FIND)).toBeNull();
		expect(await getStash(OTHER)).toBe(9_999);
	});

	it("goes with an economy reset and when the bot leaves", async () => {
		await addToStash(GUILD, 100, "stash-catch");
		await addToStash(OTHER, 100, "stash-catch");
		await resetGuild(GUILD);
		expect(await getStash(GUILD)).toBe(0);
		await purgeGuild(OTHER);
		expect(await getStash(OTHER)).toBe(0);
	});
});
