import { ButtonStyle, MessageFlags } from "discord.js";
import { parseCustomId } from "@core/button";
import { SHOP_ID, SHOP_PARTS, SHOP_SECTIONS } from "@lib/economy/economy.constants";
import { type Balances, type ShopState } from "@lib/economy/economy.types";
import { findShopItem, HOUSES, SHOP_ITEMS } from "@lib/economy/shop.util";
import { entriesFor } from "@lib/economy/shopEntries.util";
import {
	amountBought,
	decodeShopState,
	encodeShopState,
	isPetRarity,
	quitConfirmScreen,
	sectionFor,
	SHOP_PAGE_SIZE,
	shopScreen,
} from "@lib/economy/shopScreen.util";
import { mesosText } from "@lib/format/format.util";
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
	it("falls back to the front page for a section it does not recognise", () => {
		expect(decodeShopState(["nonsense", "-", "-"]).section).toBe("home");
	});
});

describe("the words that open a part", () => {
	it("opens the six parts, and still every name from before there were parts", () => {
		expect(SHOP_PARTS.map(sectionFor)).toEqual(["items", "houses", "jobs", "pets", "titles", "roles"]);
		expect(SHOP_SECTIONS.map(sectionFor)).toEqual([...SHOP_SECTIONS]);
		expect(sectionFor("weapons")).toBe("home");
		expect(isPetRarity("mythic")).toBe(false);
	});

	it("still reads the buttons on a shop posted before the parts", () => {
		expect(decodeShopState(["businesses", "-", "restaurant", "0", "bal", "150000", OWNER])).toEqual({
			section: "businesses",
			selectedId: "restaurant",
			from: "balance",
			price: 150_000,
		});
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

	it("says nothing of the secret title until it is theirs", () => {
		expect(idsIn("titles", [])).not.toContain("uninvited_guest");
		expect(idsIn("titles", ["uninvited_guest"])[0]).toBe("uninvited_guest");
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
		expect(jobs({ job: "Cashier" }).map((job) => job.id)).toEqual([
			"delivery_driver",
			"programmer",
			"ranger",
			"mechanic",
			"doctor",
		]);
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

interface Menu {
	custom_id: string;
	options: { value: string; default?: boolean }[];
}

function menusOf(screen: ReturnType<typeof shopScreen>): Menu[] {
	const [body] = screen.components.map((component) => component.toJSON() as { components?: { components?: Menu[] }[] });
	return (body?.components ?? []).flatMap((entry) => entry.components ?? []).filter((entry) => "options" in entry);
}

describe("the front page", () => {
	it("says what each part sells and what is already theirs, and buys nothing", () => {
		const screen = shopScreen(
			{ section: "home" },
			{
				...RICH,
				bank: 500,
				ownsHouse: true,
				houseId: "small_apartment",
				ownedBusinessIds: ["coffee_shop"],
				job: "Programmer",
				shifts: 1,
				hasPet: true,
				petId: "hamster",
				held: { fishing_rod: 1, laptop: 1, padlock: 3, vault_lock: 0 },
				cosmetics: { owned: ["team_player"], worn: ["team_player", "lagoon"] },
			},
			OWNER,
		);
		const shown = textOf(screen);
		for (const line of [
			"Bank **500** mesos",
			"You hold: Fishing Rod, Laptop and 1 more",
			"You own 2 · 170 mesos an hour",
			"You are a Programmer · 1 shift",
			"You have: Fennec",
			"Wearing Team Player and Lagoon",
			"None for sale right now",
		])
			expect(shown).toContain(line);
		expect(buttonsOf(screen)).toEqual([]);
	});

	it("reads well for somebody who has nothing", () => {
		const shown = textOf(shopScreen({ section: "home" }, BROKE, OWNER));
		for (const line of ["You hold nothing yet", "You own none yet", "You have no job yet", "You are wearing none"])
			expect(shown).toContain(line);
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

	/** One menu moves between the parts on every screen; the tabs it replaced were eight buttons under every list. */
	it("offers every part from every screen in one menu, and marks the one that is open", () => {
		for (const { label, screen } of everyCatalogue()) {
			const menus = menusOf(screen).filter((menu) => parseCustomId(menu.custom_id).action === "go");
			expect({ label, menus: menus.length }).toEqual({ label, menus: 1 });
			const values = menus[0]!.options.map((entry) => entry.value);
			expect(values).toEqual(expect.arrayContaining([...SHOP_PARTS]));

			const section = JSON.parse(label).section as string;
			const chosen = menus[0]!.options.filter((entry) => entry.default === true).map((entry) => entry.value);
			if (section === "home") expect(chosen).toEqual([]);
			else expect(chosen.map(sectionFor)).toEqual([{ businesses: "houses", styles: "titles" }[section] ?? section]);
		}
	});

	it("keeps every rendered screen within Discord's 40-component limit", () => {
		const oversized = everyCatalogue()
			.map(({ label, screen }) => ({ label, count: componentCount(screen) }))
			.filter(({ count }) => count > 40);

		expect(oversized).toEqual([]);
	});
});

describe("the detail screen", () => {
	/** As one text the icons touched each other; Discord leaves a gap only between parts. */
	it("gives every fact a part of its own", () => {
		for (const [section, selectedId] of [
			["businesses", "restaurant"],
			["pets", "lion"],
			["jobs", "doctor"],
			["titles", "fruit_picker"],
		] as const) {
			const body = shopScreen({ section, selectedId }, RICH, OWNER).components[0]!.toJSON();
			const texts = (body.components as { type: number; content?: string }[]).flatMap((part) => part.content ?? []);
			expect(texts.length).toBeGreaterThan(2);
			for (const content of texts.slice(1))
				expect(content.split("\n").filter((line) => /^\S+ \*\*[^*]+\*\*$/.test(line))).toHaveLength(1);
		}
	});

	const item = SHOP_ITEMS[0]!;

	it("disables buying when the item cannot be afforded, and says why", () => {
		const poor = shopScreen({ section: "items", selectedId: item.id }, BROKE, OWNER);

		expect(buttonsOf(poor)[0]?.disabled).toBe(true);
		expect(textOf(poor)).toContain("cannot afford");
		expect(textOf(poor)).not.toContain("withdraw");

		const banked = shopScreen({ section: "items", selectedId: item.id }, { ...BROKE, bank: item.price }, OWNER);
		expect(textOf(banked)).toContain("withdraw it first");
	});

	const smoothie = findShopItem("mango_smoothie")!;
	const severalOf = (selectedId: string, balances = RICH): { label?: string; disabled?: boolean }[] =>
		buttonsOf(shopScreen({ section: "items", selectedId }, balances, OWNER)).filter(({ label }) =>
			/^Buy \d+ for/.test(typeof label === "string" ? label : ""),
		);

	it("sells five or ten at once with the whole price on the button, and only what the wallet covers", () => {
		expect(severalOf(smoothie.id).map(({ label }) => label)).toEqual([
			`Buy 5 for ${mesosText(smoothie.price * 5)}`,
			`Buy 10 for ${mesosText(smoothie.price * 10)}`,
		]);
		const five = severalOf(smoothie.id, { ...RICH, wallet: smoothie.price * 5 });
		expect(five.map(({ disabled }) => disabled === true)).toEqual([false, true]);
	});

	it("does not offer several of what one can hold only a few of, or needs once", () => {
		expect(severalOf("vault_lock")).toEqual([]);
		expect(severalOf("laptop")).toEqual([]);
	});

	it("reads how many a button buys, and nothing else as a purchase", () => {
		expect(["buy", "buy-5", "buy-10", "buy-1000", "sell"].map(amountBought)).toEqual([1, 5, 10, null, null]);
	});

	/** A stale ID should show the catalogue rather than an empty detail view. */
	it("falls back to the catalogue when the selection no longer exists", () => {
		const stale = shopScreen({ section: "items", selectedId: "no_such_item" }, RICH, OWNER);
		expect(idsOf(stale).filter((id) => parseCustomId(id).action === "open").length).toBeGreaterThan(0);
	});
});

describe("a list", () => {
	const actions = (screen: ReturnType<typeof shopScreen>) => idsOf(screen).map((id) => parseCustomId(id).action);

	/** One wrong press in a list used to spend the money at once. */
	it("never buys or sells straight away", () => {
		for (const section of SHOP_SECTIONS) {
			const owner: Balances = { ...RICH, ownsHouse: true, houseId: HOUSES[0]!.id, ownedBusinessIds: ["restaurant"] };
			for (const balances of [RICH, BROKE, owner]) {
				const pressed = actions(shopScreen({ section }, balances, OWNER));
				expect(pressed.filter((action) => /^(buy|sell)/.test(action))).toEqual([]);
			}
		}
	});

	it("is green only beside what can be bought now", () => {
		const looks = (balances: Balances) =>
			buttonsOf(shopScreen({ section: "items" }, balances, OWNER))
				.filter((entry) => entry.label === "View")
				.map((entry) => entry.style);
		expect(new Set(looks(RICH))).toEqual(new Set([ButtonStyle.Success]));
		expect(new Set(looks(BROKE))).toEqual(new Set([ButtonStyle.Secondary]));
	});

	it("keeps the page and rarity through a pet's page and back", () => {
		const pet = shopScreen({ section: "pets", rarity: "common", page: 1, selectedId: "hamster" }, RICH, OWNER);
		const back = idsOf(pet).find((id) => parseCustomId(id).action === "nav");
		expect(decodeShopState(parseCustomId(back!).args)).toEqual({ section: "pets", rarity: "common", page: 1 });
	});

	it("filters the pets by the rarity in its menu", () => {
		const menu = menusOf(shopScreen({ section: "pets", rarity: "rare" }, RICH, OWNER)).find(
			(entry) => parseCustomId(entry.custom_id).action === "rarity",
		);
		expect(menu?.options.find((entry) => entry.default === true)?.value).toBe("rare");
		expect(menu?.options).toHaveLength(6);
	});
});

describe("leaving a job", () => {
	it("is offered only to somebody who has one, and warns when it could not be taken again", () => {
		const offered = (job: string) =>
			idsOf(shopScreen({ section: "jobs" }, { ...RICH, job }, OWNER)).some((id) => parseCustomId(id).action === "quit");
		expect(offered("Doctor")).toBe(true);
		expect(offered("Unemployed")).toBe(false);

		const asked = (job: string) => textOf(quitConfirmScreen({ ...RICH, job }, OWNER, { section: "jobs" }));
		expect(asked("Cashier")).toContain("could not come back");
		expect(asked("Doctor")).not.toContain("could not come back");
	});
});

describe("property on a server with its own rate", () => {
	it("shows what it pays there", () => {
		const line = (passiveRate: number) =>
			entriesFor({ section: "houses" }, { ...RICH, passiveRate }).find((entry) => entry.id === "mansion");
		expect(line(100)?.small).toBe("Pays for itself in about 30 days");
		expect(line(50)?.line).toBe("350 mesos an hour");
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

	/** Every menu, page, rarity and Back press re-renders the shop, so each has to carry the way back with it. */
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

	/** Discord caps a Components V2 message at 40 components, and a list of five is the fullest screen. */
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

describe("somebody whose role colours their cards", () => {
	const colours = (balances: Partial<Balances>): string =>
		textOf(shopScreen({ section: "styles" }, { ...RICH, ...balances }, OWNER));

	it("is told which colours show, and how to get the role's back while they wear one", () => {
		expect(colours({ cardRole: "Sunset" })).toContain("show the colours of your **Sunset** role");
		expect(colours({ cardRole: "Sunset", cosmetics: { owned: ["leaf"], worn: ["leaf"] } })).toContain(
			"Take off your colour to show the ones from your **Sunset** role",
		);
		expect(colours({})).not.toContain("role");
	});
});
