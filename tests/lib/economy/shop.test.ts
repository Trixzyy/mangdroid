import {
	BUSINESSES,
	findBusiness,
	findHouse,
	findJob,
	findShopItem,
	HOUSES,
	JOBS,
	SHOP_ITEMS,
} from "@lib/economy/shop.util";

describe("the economy catalogues", () => {
	const catalogues = {
		SHOP_ITEMS,
		HOUSES,
		BUSINESSES,
		JOBS,
	} as const;

	it("gives every entry in every catalogue its own id, a name and an emoji", () => {
		const faulty = Object.entries(catalogues).filter(
			([, items]) =>
				new Set(items.map((item) => item.id)).size !== items.length ||
				items.some((item) => item.name === "" || item.emoji === ""),
		);

		expect(faulty.map(([name]) => name)).toEqual([]);
	});

	it("pays what was approved for the two properties at the top", () => {
		expect([findHouse("mansion")?.income, findBusiness("tech_company")?.income]).toEqual([700, 1_300]);
	});

	/** `/work` looks a job up by its name, so one that left the shop must still be found for whoever has it. */
	it("keeps paying somebody whose job is no longer offered", () => {
		expect(findJob("cashier")).toMatchObject({ basePay: 250, retired: true });
	});

	/** No job requires an item nobody can buy. */
	it("only requires items that are actually purchasable", () => {
		for (const job of JOBS) {
			for (const requirement of job.requirements) {
				expect(findShopItem(requirement)).toBeDefined();
			}
		}
	});
});
