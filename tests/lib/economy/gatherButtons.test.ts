import { MessageFlags } from "discord.js";
import gather from "@buttons/gather";
import inventory from "@buttons/inventory";
import { lookAtAccount } from "@database/repositories/economyRepository";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { finishScout, sellBag, sellStack, useItem } from "@lib/economy/gatherActions.util";
import { componentCount, idsOf, textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ paceRate: 100, gatherRate: 100 })),
}));
jest.mock("@database/repositories/economyRepository", () => ({
	lookAtAccount: jest.fn(),
}));
jest.mock("@lib/economy/gatherActions.util", () => ({
	...jest.requireActual<object>("@lib/economy/gatherActions.util"),
	finishScout: jest.fn(),
	sellBag: jest.fn(),
	sellStack: jest.fn(),
	useItem: jest.fn(),
}));

const OWNER = "100000000000000001";
const client = {} as never;
const ACCOUNT = { wallet: 0, inventory: [], bag: [{ itemId: "tuna", quantity: 1 }], bait: 0 };

function pressed() {
	return {
		guild: { id: "900000000000000001" },
		user: { id: OWNER, username: "kermit" },
		isButton: () => true,
		update: jest.fn(() => Promise.resolve()),
	};
}

const sent = (interaction: ReturnType<typeof pressed>): ContainerMessage =>
	(interaction.update.mock.calls as unknown as [ContainerMessage][])[0]![0];

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(lookAtAccount).mockResolvedValue(ACCOUNT as never);
});

describe("the bag's buttons", () => {
	it("sells a stack, then redraws the bag with what it paid", async () => {
		jest.mocked(sellStack).mockResolvedValue({ sold: 3, coins: 180, note: "" });
		const interaction = pressed();

		await gather.run(interaction as never, { client, action: "sell", args: ["sardine", "0", OWNER] });

		expect(sellStack).toHaveBeenCalledWith("900000000000000001", OWNER, "sardine");
		expect(sent(interaction).flags & MessageFlags.IsComponentsV2).toBeTruthy();
		expect(textOf(sent(interaction))).toContain("Sold 3 for **180 mesos**");
	});

	it("sells everything with Sell all, and says when there was nothing", async () => {
		jest.mocked(sellBag).mockResolvedValue({ sold: 0, coins: 0, note: "" });
		const interaction = pressed();

		await gather.run(interaction as never, { client, action: "sellall", args: [OWNER] });

		expect(textOf(sent(interaction))).toContain("Nothing left to sell");
	});

	it("turns the page", async () => {
		const interaction = pressed();
		await gather.run(interaction as never, { client, action: "page", args: ["1", OWNER] });
		expect(interaction.update).toHaveBeenCalled();
	});
});

describe("a scouting choice", () => {
	it("goes to the place pressed, for the trip it was offered with", async () => {
		jest.mocked(finishScout).mockResolvedValue({
			place: { id: "park", name: "the park", emoji: "🌳", risk: "safe" },
			coins: 50,
		});
		const interaction = pressed();

		await gather.run(interaction as never, { client, action: "go", args: ["park", "1800000000000", OWNER] });

		expect(finishScout).toHaveBeenCalledWith(
			"900000000000000001",
			OWNER,
			"park",
			new Date(1_800_000_000_000),
			expect.any(Function),
		);
		expect(textOf(sent(interaction))).toContain("found **50** mesos");
	});

	it("offers the title a trip won, and nothing after an ordinary one", async () => {
		const place = { id: "plantation", name: "Mango's Plantation", emoji: "🥭", risk: "secret" as const };
		const go = async (titles?: string[]) => {
			jest.mocked(finishScout).mockResolvedValue({ place, coins: 5, ...(titles === undefined ? {} : { titles }) });
			const interaction = pressed();
			await gather.run(interaction as never, { client, action: "go", args: ["x", "1800000000000", OWNER] });
			return idsOf(sent(interaction));
		};
		expect(await go(["uninvited_guest", "stash_finder"])).toEqual([
			`shop:put-on:uninvited_guest:${OWNER}`,
			`shop:put-on:stash_finder:${OWNER}`,
		]);
		expect(await go()).toEqual([]);
	});

	/** The answer is private, so finding the plantation also says one line in the channel, which pings nobody. */
	it("tells the channel when somebody finds the plantation, and nobody about an ordinary trip", async () => {
		const send = jest.fn(() => Promise.resolve());
		const channel = { isSendable: () => true, isDMBased: () => true, send };
		const place = { id: "plantation", name: "Mango's Plantation", emoji: "🥭", risk: "secret" as const };
		const go = async () => {
			const interaction = {
				...pressed(),
				channel,
				user: { id: OWNER, username: "kermit", displayName: "Ker*mit @everyone" },
			};
			await gather.run(interaction as never, { client, action: "go", args: ["x", "1800000000000", OWNER] });
			return interaction;
		};

		jest.mocked(finishScout).mockResolvedValue({ place, coins: 0, visit: { kind: "robbed", amount: 4321 } });
		const interaction = await go();
		expect(textOf(sent(interaction))).toContain("Mango's Plantation");
		expect(send).toHaveBeenCalledTimes(1);
		expect(send).toHaveBeenCalledWith({
			content: expect.stringContaining("Ker\\*mit"),
			allowedMentions: { parse: [] },
		});
		expect(JSON.stringify(send.mock.calls)).not.toContain("4,321");

		jest.mocked(finishScout).mockResolvedValue({ place: { ...place, risk: "safe" }, coins: 5 });
		await go();
		expect(send).toHaveBeenCalledTimes(1);
	});

	it("flips between the bag and the collection", async () => {
		const open = pressed();
		await gather.run(open as never, { client, action: "log", args: [OWNER] });
		expect(textOf(sent(open))).toContain("Your collection");

		const back = pressed();
		await gather.run(back as never, { client, action: "bag", args: [OWNER] });
		expect(textOf(sent(back))).toContain("Your bag");
	});

	it("refuses a trip with no time on it", async () => {
		await expect(
			gather.run(pressed() as never, { client, action: "go", args: ["park", "soon", OWNER] }),
		).rejects.toThrow(/expired/);
	});
});

describe("the inventory's tool button", () => {
	it("casts with the rod and shows the catch on the inventory", async () => {
		jest.mocked(useItem).mockResolvedValue({ note: "🐟 You caught **Sardine**" });
		const interaction = pressed();

		await inventory.run(interaction as never, { client, action: "use", args: ["fishing_rod", "0", OWNER] });

		expect(useItem).toHaveBeenCalledWith("900000000000000001", OWNER, "fishing_rod", expect.any(Function));
		expect(textOf(sent(interaction))).toContain("Sardine");
	});

	it("offers the title a cast won, and still fits in one message with a full page", async () => {
		jest.mocked(lookAtAccount).mockResolvedValue({
			...ACCOUNT,
			inventory: Array.from({ length: 12 }, (_, index) => ({
				itemId: `thing_${String(index)}`,
				name: "Thing",
				emoji: "📦",
				quantity: 1,
			})),
		} as never);
		jest.mocked(useItem).mockResolvedValue({ note: "Done", title: "fish_whisperer" });
		const interaction = pressed();

		await inventory.run(interaction as never, { client, action: "use", args: ["fishing_rod", "0", OWNER] });

		expect(idsOf(sent(interaction))).toContain(`shop:put-on:fish_whisperer:${OWNER}`);
		expect(componentCount(sent(interaction))).toBeLessThanOrEqual(40);
	});
});
