import { ButtonStyle, MessageFlags } from "discord.js";
import { parseCustomId } from "@core/button";
import { SHOP_ID, SHOP_SECTIONS } from "@lib/economy/economy.constants";
import { type Balances, type ShopState } from "@lib/economy/economy.types";
import { HOUSES, SHOP_ITEMS } from "@lib/economy/shop.util";
import {
	decodeShopState,
	encodeShopState,
	entriesFor,
	isPetRarity,
	isShopSection,
	rarityLook,
	SHOP_PAGE_SIZE,
	shopScreen,
} from "@lib/economy/shopScreen.util";
import { actionRowSizes, buttonsOf, componentCount, duplicateIds, idsOf, textOf } from "@tests/helpers/containers";

const OWNER = "100000000000000001";

const RICH: Balances = {
	wallet: 10_000_000,
	ownsHouse: false,
	ownedBusinessIds: [],
	ownedItemIds: SHOP_ITEMS.map((item) => item.id),
	job: "Unemployed",
	hasPet: false,
	rolesForSale: [],
};

const BROKE: Balances = { ...RICH, wallet: 0, ownedItemIds: [] };

describe("shop state", () => {
	it("round-trips through the custom ID", () => {
		const state: ShopState = { section: "pets", rarity: "legendary", selectedId: "lion", price: 90_000 };
		const encoded = encodeShopState("nav", state, OWNER);

		expect(decodeShopState(parseCustomId(encoded).args)).toEqual(state);
	});

	it("round-trips every section", () => {
		const lost = SHOP_SECTIONS.filter(
			(section) => decodeShopState(parseCustomId(encodeShopState("nav", { section }, OWNER)).args).section !== section,
		);

		expect(lost).toEqual([]);
	});

	it("puts the owner last, so ownerOnly can read it", () => {
		const args = parseCustomId(encodeShopState("nav", { section: "items" }, OWNER)).args;
		expect(args.at(-1)).toBe(OWNER);
	});

	it("stays inside Discord's 100-character custom ID limit", () => {
		const longest = encodeShopState(
			"nav",
			{ section: "businesses", rarity: "legendary", selectedId: "a".repeat(30) },
			OWNER,
		);
		expect(longest.length).toBeLessThanOrEqual(100);
	});

	/** A tampered or stale ID should land on the catalogue, not crash. */
	it("falls back to items for a section it does not recognise", () => {
		expect(decodeShopState(["nonsense", "-", "-"]).section).toBe("items");
	});
});

describe("the section guards", () => {
	it("rejects anything else", () => {
		expect(isShopSection("weapons")).toBe(false);
		expect(isPetRarity("mythic")).toBe(false);
	});
});

describe("titles and styles in the shop", () => {
	const idsIn = (section: "titles" | "styles", owned: string[]) =>
		entriesFor({ section }, { ...RICH, cosmetics: { owned, worn: [] } }).map((entry) => entry.id);

	/** Team Player used to sit on page 2, behind every title for sale. */
	it("puts what somebody has before what they could get, in the order both had", () => {
		const usual = idsIn("titles", []);
		const mine = ["big_spender", "team_player", "ten_times_round"];
		expect(idsIn("titles", mine)).toEqual([...mine, ...usual.filter((id) => !mine.includes(id))]);
		expect(idsIn("styles", ["gilded"])[0]).toBe("gilded");
	});

	it("offers an earned title to wear on the first page", () => {
		const screen = shopScreen(
			{ section: "titles" },
			{ ...RICH, cosmetics: { owned: ["team_player"], worn: [] } },
			OWNER,
		);
		expect(textOf(screen)).toContain("Team Player");
		expect(buttonsOf(screen).map((entry) => entry.label)).toContain("Wear");
	});
});

describe("entriesFor", () => {
	/** The reason has to be on the entry, so the list can say why before you click. */
	it("blocks a house when one is already owned", () => {
		const owned = entriesFor({ section: "houses" }, { ...RICH, ownsHouse: true });
		expect(owned.every((entry) => entry.blocked !== undefined)).toBe(true);
	});
});

describe("a price that changed while the shop was open", () => {
	const role = { roleId: "1", name: "VIP", price: 900, held: false, problem: null };

	it("is said on the detail screen, whose button now carries the new one", () => {
		const moved = shopScreen(
			{ section: "roles", selectedId: "1", price: 100 },
			{ ...RICH, rolesForSale: [role] },
			OWNER,
		);

		expect(textOf(moved)).toContain("The price was 100 mesos when you opened the shop.");
		expect(decodeShopState(parseCustomId(idsOf(moved)[0]!).args).price).toBe(900);
	});
});

it("names the items a job still needs rather than their ids", () => {
	const jobs = entriesFor({ section: "jobs" }, BROKE).flatMap((entry) => entry.blocked ?? []);
	expect(jobs.length).toBeGreaterThan(0);
	expect(jobs.join()).toContain("Laptop");
	expect(jobs.join()).not.toMatch(/laptop|_/);
});

describe("jobs in the shop", () => {
	const jobs = (balances: Partial<Balances>) => entriesFor({ section: "jobs" }, { ...RICH, ...balances });
	const blocked = (id: string, balances: Partial<Balances>) => jobs(balances).find((job) => job.id === id)?.blocked;

	it("leaves out a job that is no longer offered, even for somebody who still has it", () => {
		expect(jobs({ job: "Cashier" }).map((job) => job.id)).toEqual(["delivery_driver", "programmer", "doctor"]);
	});

	it("offers Doctor after ten shifts and a Laptop, and says what is missing", () => {
		expect(blocked("doctor", { shifts: 10 })).toBeUndefined();
		expect(blocked("doctor", { shifts: 9 })).toBe("You need 10 shifts worked in any job, and you have 9.");
		expect(blocked("doctor", { ownedItemIds: [] })).toBe(
			"You need a Laptop, and 10 shifts worked in any job, and you have 0.",
		);
		expect(blocked("programmer", {})).toBeUndefined();
	});
});

describe("the catalogue screen", () => {
	const screen = shopScreen({ section: "items" }, RICH, OWNER);

	it("is a Components V2 message, so text and buttons can interleave", () => {
		expect(screen.flags).toBe(MessageFlags.IsComponentsV2);
	});

	/** The catalogue is readable in the message, not hidden in a dropdown. */
	it("lists each item by name and price in the body", () => {
		const rendered = textOf(screen);

		for (const item of SHOP_ITEMS.slice(0, SHOP_PAGE_SIZE)) {
			expect(rendered).toContain(item.name);
			expect(rendered).toContain(item.description);
		}
	});

	it("stays well inside the component budget on every section", () => {
		for (const section of SHOP_SECTIONS) {
			const built = shopScreen({ section }, RICH, OWNER).components[0]!.toJSON();
			expect(JSON.stringify(built).length).toBeLessThan(30_000);
			expect(buttonsOf(shopScreen({ section }, RICH, OWNER)).length).toBeLessThanOrEqual(20);
		}
	});

	it("carries the page through the custom ID", () => {
		const second = shopScreen({ section: "pets", page: 1 }, RICH, OWNER);
		expect(textOf(second)).toContain("Page 2 of");
	});
});

describe("Discord's component limits", () => {
	const RARITIES = [undefined, "common", "uncommon", "rare", "epic", "legendary"] as const;

	function everyCatalogue(): { label: string; screen: ReturnType<typeof shopScreen> }[] {
		const screens: { label: string; screen: ReturnType<typeof shopScreen> }[] = [];

		for (const section of SHOP_SECTIONS) {
			for (const rarity of section === "pets" ? RARITIES : [undefined]) {
				for (const from of [undefined, "balance"] as const) {
					for (const page of [0, 1, 4]) {
						for (const note of [undefined, "Bought something."]) {
							const state: ShopState = {
								section,
								page,
								...(rarity !== undefined ? { rarity } : {}),
								...(from !== undefined ? { from } : {}),
							};

							screens.push({
								label: JSON.stringify({ ...state, note: note !== undefined }),
								screen: shopScreen(state, RICH, OWNER, note),
							});
						}
					}
				}
			}
		}

		return screens;
	}

	/** Discord rejects a message containing an action row with more than five buttons. */
	it("keeps every action row within Discord's button limit", () => {
		const offenders = everyCatalogue()
			.map(({ label, screen }) => ({ label, sizes: actionRowSizes(screen).filter((size) => size < 1 || size > 5) }))
			.filter(({ sizes }) => sizes.length > 0);

		expect(offenders).toEqual([]);
	});

	it("keeps every section reachable from every catalogue", () => {
		const stranded = everyCatalogue().filter(({ screen }) => {
			const reachable = new Set(
				idsOf(screen)
					.map((id) => parseCustomId(id))
					.filter((parsed) => parsed.id === SHOP_ID && parsed.action === "nav")
					.map((parsed) => decodeShopState(parsed.args).section),
			);

			return SHOP_SECTIONS.some((section) => !reachable.has(section));
		});

		expect(stranded.map(({ label }) => label)).toEqual([]);
	});

	it("keeps every rendered screen within Discord's 40-component limit", () => {
		const oversized = everyCatalogue()
			.map(({ label, screen }) => ({ label, count: componentCount(screen) }))
			.filter(({ count }) => count > 40);

		expect(oversized).toEqual([]);
	});
});

describe("the detail screen", () => {
	const item = SHOP_ITEMS[0]!;

	it("disables buying when the item cannot be afforded, and says why", () => {
		const poor = shopScreen({ section: "items", selectedId: item.id }, BROKE, OWNER);

		expect(buttonsOf(poor)[0]?.disabled).toBe(true);
		expect(textOf(poor)).toContain("cannot afford");
	});

	/** A stale ID should show the catalogue rather than an empty detail view. */
	it("falls back to the catalogue when the selection no longer exists", () => {
		const stale = shopScreen({ section: "items", selectedId: "no_such_item" }, RICH, OWNER);
		expect(idsOf(stale).filter((id) => parseCustomId(id).action === "nav").length).toBeGreaterThan(0);
	});
});

describe("pet rarity colours", () => {
	/** A buy is always green; the rarity is named in the entry, and only the filter tabs wear its colour. */
	it("keeps every Buy green and names the rarity in the entry, colouring only the tabs", () => {
		const rare = shopScreen({ section: "pets", rarity: "rare" }, RICH, OWNER);
		const buys = buttonsOf(rare).filter((entry) => String(entry.custom_id).includes(":buy:"));

		expect(buys.length).toBeGreaterThan(0);
		expect(buys.every((entry) => entry.style === ButtonStyle.Success && entry.emoji === undefined)).toBe(true);
		expect(textOf(rare)).toContain("**Rare**");
		expect(buttonsOf(rare).find((entry) => entry.label === "Rare")).toMatchObject({ style: ButtonStyle.Primary });
		const tabs = buttonsOf(rare).filter((entry) => entry.label === "Legendary");
		expect(tabs[0]).toMatchObject({ style: ButtonStyle.Danger, emoji: { name: "⭐" } });
	});

	it("leaves everything that is not a pet green", () => {
		const buys = buttonsOf(shopScreen({ section: "items" }, RICH, OWNER)).filter((entry) =>
			String(entry.custom_id).includes(":buy:"),
		);

		expect(buys.every((entry) => entry.style === ButtonStyle.Success)).toBe(true);
		expect(rarityLook("Common").style).toBe(ButtonStyle.Secondary);
	});
});

describe("custom ID uniqueness", () => {
	/** Discord rejects the entire message when two components share a custom ID, disabled ones included. */
	it("has no duplicate IDs on any page of any section", () => {
		const clashing = SHOP_SECTIONS.flatMap((section) =>
			[0, 1, 2, 20]
				.filter((page) => duplicateIds(shopScreen({ section, page }, RICH, OWNER)).length > 0)
				.map((page) => `${section} page ${String(page)}`),
		);

		expect(clashing).toEqual([]);
	});

	it("has no duplicate IDs on the pet rarity tabs", () => {
		for (const rarity of ["common", "uncommon", "rare", "epic", "legendary"] as const) {
			expect(duplicateIds(shopScreen({ section: "pets", rarity, page: 1 }, RICH, OWNER))).toEqual([]);
		}
	});

	it("has no duplicate IDs when a house is owned", () => {
		const owner: Balances = { ...RICH, ownsHouse: true, houseId: HOUSES[0]!.id };
		expect(duplicateIds(shopScreen({ section: "houses" }, owner, OWNER))).toEqual([]);
	});
});

describe("a shop opened from the balance panel", () => {
	const fromBalance: ShopState = { section: "items", from: "balance" };

	/** Every tab, page, rarity and Back press re-renders the shop, so each has to carry the way back with it. */
	it("keeps the way back through every button the shop draws", () => {
		for (const section of SHOP_SECTIONS) {
			const screen = shopScreen({ section, from: "balance" }, RICH, OWNER);
			const shopIds = idsOf(screen).filter((id) => parseCustomId(id).id === SHOP_ID);

			expect(shopIds.length).toBeGreaterThan(0);
			for (const id of shopIds) expect(decodeShopState(parseCustomId(id).args).from).toBe("balance");
		}

		const detail = shopScreen({ ...fromBalance, selectedId: SHOP_ITEMS[0]!.id }, BROKE, OWNER);
		for (const id of idsOf(detail)) expect(decodeShopState(parseCustomId(id).args).from).toBe("balance");
	});

	/** Discord caps a Components V2 message at 40 components, and the pets tab is the fullest screen. */
	it("still fits Discord's component limit with the extra button", () => {
		const pets = shopScreen({ section: "pets", from: "balance" }, RICH, OWNER);
		let count = 0;
		const walk = (node: unknown): void => {
			if (node === null || typeof node !== "object") return;
			const record = node as Record<string, unknown>;
			if (typeof record.type === "number") count += 1;
			for (const value of Object.values(record)) {
				if (Array.isArray(value)) value.forEach(walk);
				else if (value !== null && typeof value === "object") walk(value);
			}
		};
		pets.components.forEach((component) => walk(component.toJSON()));

		expect(count).toBeLessThanOrEqual(40);
	});
});
