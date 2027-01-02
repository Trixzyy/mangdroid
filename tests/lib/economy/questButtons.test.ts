import { MessageFlags } from "discord.js";
import quests from "@buttons/quests";
import { UserFacingError } from "@core/errors";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { claimGoal } from "@lib/economy/goalActions.util";
import { claimQuest, openQuests, takePrestige } from "@lib/economy/questActions.util";
import { idsOf, textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ questRate: 100 })),
}));
jest.mock("@lib/economy/questActions.util", () => ({
	...jest.requireActual<object>("@lib/economy/questActions.util"),
	claimQuest: jest.fn(),
	openQuests: jest.fn(),
	takePrestige: jest.fn(),
}));

jest.mock("@lib/economy/contractActions.util", () => ({
	...jest.requireActual<object>("@lib/economy/contractActions.util"),
	readContracts: jest.fn(() => Promise.resolve({ current: null, last: null })),
}));
jest.mock("@lib/economy/goalActions.util", () => ({
	...jest.requireActual<object>("@lib/economy/goalActions.util"),
	claimGoal: jest.fn(() => Promise.resolve({ reward: 1_000, title: "team_player" })),
	readGoal: jest.fn(() =>
		Promise.resolve({ current: { week: "2026-12-28", trips: 120, target: 100, mine: 12, paid: true }, last: null }),
	),
}));

const OWNER = "100000000000000001";
const GUILD = "900000000000000001";
const client = {} as never;
const ACCOUNT = {
	quests: null,
	achievements: [],
	worked: 0,
	heistSuccess: 0,
	dailyStreak: 0,
	wallet: 0,
	bank: 0,
	house: null,
};

function pressed() {
	return {
		guild: { id: GUILD },
		user: { id: OWNER },
		isButton: () => true,
		update: jest.fn(() => Promise.resolve()),
	};
}

const sent = (interaction: ReturnType<typeof pressed>): ContainerMessage =>
	(interaction.update.mock.calls as unknown as [ContainerMessage][])[0]![0];

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(openQuests).mockResolvedValue({ account: ACCOUNT as never, granted: [], steps: "" });
});

describe("the quests panel's buttons", () => {
	it("claims a quest and says what it and the bonus paid", async () => {
		jest.mocked(claimQuest).mockResolvedValue({ reward: 400, bonus: 500, granted: [{ name: "Questing" } as never] });
		const interaction = pressed();

		await quests.run(interaction as never, { client, action: "claim", args: ["work_2", OWNER] });

		expect(claimQuest).toHaveBeenCalledWith(GUILD, OWNER, "work_2");
		expect(sent(interaction).flags & MessageFlags.IsComponentsV2).toBeTruthy();
		expect(textOf(sent(interaction))).toContain(
			"Claimed 🪙 **400** mesos.\n🥭 Every quest done: **500** mesos bonus.\n🏆 **Questing** earned.",
		);
	});

	it("switches tabs, and reads an unknown one as today", async () => {
		const badges = pressed();
		await quests.run(badges as never, { client, action: "tab", args: ["badges", OWNER] });
		expect(textOf(sent(badges))).toContain("Achievements");

		const unknown = pressed();
		await quests.run(unknown as never, { client, action: "tab", args: ["nope", OWNER] });
		expect(textOf(sent(unknown))).toContain("Today's quests");
	});

	/** Prestige gives up everything, so it takes a second press, and Cancel takes nothing. */
	it("asks before a prestige, takes it on Yes, and does nothing on Cancel", async () => {
		const ask = pressed();
		await quests.run(ask as never, { client, action: "ask", args: [OWNER] });
		expect(textOf(sent(ask))).toContain("This cannot be undone");

		const cancel = pressed();
		await quests.run(cancel as never, { client, action: "cancel", args: [OWNER] });
		expect(textOf(sent(cancel))).not.toContain("This cannot be undone");

		jest.mocked(takePrestige).mockResolvedValue(1);
		const yes = pressed();
		await quests.run(yes as never, { client, action: "yes", args: ["0", OWNER] });
		expect(takePrestige).toHaveBeenCalledWith(GUILD, OWNER, 0);
		expect(textOf(sent(yes))).toContain("You are now prestige **1**");
		expect(takePrestige).toHaveBeenCalledTimes(1);
	});

	const wearIds = (interaction: ReturnType<typeof pressed>) =>
		idsOf(sent(interaction)).filter((id) => id.startsWith("shop:put-on"));

	it("offers the weekly goal's title to wear, unless it is already on", async () => {
		const claim = pressed();
		await quests.run(claim as never, { client, action: "share", args: ["2026-12-28", OWNER] });
		expect(claimGoal).toHaveBeenCalledWith(GUILD, OWNER, "2026-12-28");
		expect(textOf(sent(claim))).toContain("The title **Team Player** is yours.");
		expect(wearIds(claim)).toEqual([`shop:put-on:team_player:${OWNER}`]);

		jest
			.mocked(openQuests)
			.mockResolvedValue({ account: { ...ACCOUNT, title: "team_player" } as never, granted: [], steps: "" });
		const again = pressed();
		await quests.run(again as never, { client, action: "share", args: ["2026-12-28", OWNER] });
		expect(wearIds(again)).toEqual([]);
	});

	it("says nothing of a title to somebody who had it before this share", async () => {
		jest.mocked(claimGoal).mockResolvedValueOnce({ reward: 1_000 });
		const account = { ...ACCOUNT, cosmetics: ["team_player"] } as never;
		jest.mocked(openQuests).mockResolvedValue({ account, granted: [], steps: "" });
		const claim = pressed();
		await quests.run(claim as never, { client, action: "share", args: ["2026-12-28", OWNER] });
		expect(textOf(sent(claim))).toContain("**1,000** mesos");
		expect(textOf(sent(claim))).not.toContain("Team Player");
		expect(wearIds(claim)).toEqual([]);
	});

	it.each([
		[1, "started_over"],
		[2, undefined],
		[10, "ten_times_round"],
	])("offers the title that prestige %i earns", async (reached, title) => {
		jest.mocked(takePrestige).mockResolvedValue(reached);
		const yes = pressed();
		await quests.run(yes as never, { client, action: "yes", args: [String(reached - 1), OWNER] });
		expect(wearIds(yes)).toEqual(title === undefined ? [] : [`shop:put-on:${title}:${OWNER}`]);
	});

	it("refuses a prestige button with no level", async () => {
		await expect(quests.run(pressed() as never, { client, action: "yes", args: ["x", OWNER] })).rejects.toThrow(
			UserFacingError,
		);
	});
});
