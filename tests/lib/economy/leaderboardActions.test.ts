import { ButtonStyle, Collection, type Guild } from "discord.js";
import { parseCustomId } from "@core/button";
import { findDressed } from "@database/repositories/economyRepository";
import { getLevelSettings } from "@database/repositories/levelRepository";
import { renderBoardImage } from "@lib/canvas/boardCard.util";
import { type BoardCard } from "@lib/canvas/canvas.types";
import { boardEntries, decorateRows, standingOnBoard } from "@lib/economy/boards.util";
import {
	BOARD_SIZE,
	boardControls,
	boardDescription,
	boardMessage,
	type BoardState,
	boardSubtitle,
} from "@lib/economy/leaderboardActions.util";
import { BOARD_SCOPES, MONEY_SORTS } from "@testify/shared";

jest.mock("@lib/economy/boards.util", () => ({
	SERVER_TOTALS: { sort: "total", scope: "server", guildIds: [] },
	boardEntries: jest.fn(),
	standingOnBoard: jest.fn(),
	decorateRows: jest.fn(),
}));
jest.mock("@database/repositories/economyRepository", () => ({ findDressed: jest.fn(() => Promise.resolve([])) }));
jest.mock("@database/repositories/levelRepository", () => ({ getLevelSettings: jest.fn(() => Promise.resolve(null)) }));
jest.mock("@lib/canvas/boardCard.util", () => ({
	renderBoardImage: jest.fn(() => Promise.resolve({ setDescription: jest.fn() })),
}));

const OWNER = "100000000000000001";
const GUILD = { id: "900000000000000001", name: "Testify HQ" } as unknown as Guild;

const board = (overrides: Partial<BoardState> = {}): BoardState => ({
	kind: "economy",
	sort: "total",
	scope: "server",
	...overrides,
});

describe("the board's words", () => {
	/** The bot-wide board is not this server's, and a subtitle naming the server would say it was. */
	it("says where the board reaches", () => {
		expect(boardSubtitle(board(), "Testify HQ")).toBe("Testify HQ · Ranked by wallet and bank together");
		expect(boardSubtitle(board({ scope: "global", sort: "bank" }), "Testify HQ")).toBe("Every server · Ranked by bank");
	});

	it("describes the picture for anybody who cannot see it", () => {
		const rows = [{ rank: 1, displayName: "Mel", avatarUrl: "", primary: "5,000", secondary: "200 banked" }];

		expect(boardDescription(board(), "Testify HQ", rows, 27, 140)).toContain("You are 27th of 140. 1st: Mel, 5,000");
		expect(boardDescription(board(), "Testify HQ", [], null, 140)).toContain("You are not on it yet.");
	});
});

describe("boardControls", () => {
	/** Each button carries the whole board it leads to, so pressing one never forgets the other choice. */
	it("switches scope and sort while keeping the other, for its owner only", () => {
		const [scopes, sorts] = boardControls(board({ sort: "wallet", scope: "server" }), OWNER).map(
			(built) => built.toJSON().components as { custom_id: string; disabled: boolean; style: number }[],
		);

		expect(scopes?.map((part) => parseCustomId(part.custom_id).args)).toEqual([
			["wallet", "server", OWNER],
			["wallet", "global", OWNER],
		]);
		expect(sorts?.map((part) => parseCustomId(part.custom_id).args)).toEqual([
			["total", "server", OWNER],
			["wallet", "server", OWNER],
			["bank", "server", OWNER],
		]);
	});

	/** The current scope and the current sort both lead to this board, and Discord refused the whole reply. */
	it("never gives two buttons the same id, on any board", () => {
		for (const sort of MONEY_SORTS) {
			for (const scope of BOARD_SCOPES) {
				const ids = boardControls(board({ sort, scope }), OWNER).flatMap((built) =>
					(built.toJSON().components as { custom_id: string }[]).map((part) => part.custom_id),
				);

				expect(new Set(ids).size).toBe(ids.length);
			}
		}
	});

	it("marks the board showing by making it the one that cannot be pressed", () => {
		const [scopes] = boardControls(board({ scope: "global" }), OWNER).map(
			(built) => built.toJSON().components as { disabled: boolean; style: number }[],
		);

		expect(scopes?.map((part) => part.disabled)).toEqual([false, true]);
		expect(scopes?.[1]?.style).toBe(ButtonStyle.Primary);
	});
});

describe("boardMessage", () => {
	const entries = Array.from({ length: BOARD_SIZE }, (_, index) => ({
		userId: String(200 + index),
		primary: 1_000 - index,
		secondary: index,
	}));

	function drawn(): BoardCard {
		return jest.mocked(renderBoardImage).mock.calls.at(-1)![0];
	}

	beforeEach(() => {
		jest.clearAllMocks();
		jest.mocked(getLevelSettings).mockResolvedValue(null);
		jest.mocked(boardEntries).mockResolvedValue({ entries, total: 40 });
		jest.mocked(decorateRows).mockImplementation((_guild, rows, firstRank) =>
			Promise.resolve(
				rows.map((row, index) => ({
					userId: row.userId,
					rank: firstRank + index,
					displayName: `Person ${row.userId}`,
					avatarUrl: null,
					primary: row.primary,
					secondary: row.secondary,
					inGuild: true,
				})),
			),
		);
	});

	it("draws the reader's own row under the top ten when they are further down", async () => {
		jest.mocked(standingOnBoard).mockResolvedValue({ rank: 27, entry: { userId: OWNER, primary: 50, secondary: 5 } });
		await boardMessage(GUILD, board(), OWNER, [GUILD.id]);

		expect(drawn().viewer).toMatchObject({ rank: 27, primary: "50", secondary: "5 banked", you: true });
		expect(drawn().unranked).toBeNull();
	});

	it("gives each row its owner's worn title and colour, the reader's included, from this server alone", async () => {
		jest.mocked(standingOnBoard).mockResolvedValue({ rank: 27, entry: { userId: OWNER, primary: 50, secondary: 5 } });
		jest.mocked(findDressed).mockResolvedValue([
			{ userId: "201", cosmetics: ["leaf"], style: "leaf", title: null },
			{ userId: "202", cosmetics: [], title: "team_player" },
			{ userId: OWNER, cosmetics: ["team_player"], title: "team_player" },
		]);
		await boardMessage(GUILD, board({ scope: "global" }), OWNER, [GUILD.id, "1"]);

		expect(findDressed).toHaveBeenCalledWith(GUILD.id, expect.arrayContaining(["200", OWNER]));
		expect(drawn().rows[1]).toMatchObject({ colour: "#4caf50" });
		expect(drawn().rows[2]).not.toHaveProperty("title");
		expect(drawn().viewer).toMatchObject({ title: "Team Player" });

		jest.mocked(findDressed).mockClear();
		await boardMessage(GUILD, board({ kind: "levels" }), OWNER, [GUILD.id], false);
		expect(findDressed).not.toHaveBeenCalled();
	});

	/** What somebody put on is their own choice, so it has to win over the role staff chose. */
	it("gives a row its owner's role colours on both boards, unless they wear a colour of their own", async () => {
		const roles = new Collection([
			[
				"9",
				{
					id: "9",
					name: "Sunset",
					position: 1,
					colors: { primaryColor: 0xff5fa2, secondaryColor: 0xffb347, tertiaryColor: null },
				},
			],
		]);
		const member = { roles: { cache: roles } };
		const guild = {
			...GUILD,
			members: {
				cache: new Collection([
					["200", member],
					["201", member],
					[OWNER, member],
				]),
			},
		} as unknown as Guild;
		jest.mocked(getLevelSettings).mockResolvedValue({ cardRoleIds: ["9"] } as never);
		jest.mocked(standingOnBoard).mockResolvedValue({ rank: 27, entry: { userId: OWNER, primary: 50, secondary: 5 } });
		jest.mocked(findDressed).mockResolvedValue([{ userId: "201", cosmetics: ["leaf"], style: "leaf", title: null }]);

		for (const kind of ["economy", "levels"] as const) {
			await boardMessage(guild, board({ kind }), OWNER, [GUILD.id]);

			expect(drawn().rows[0]).toMatchObject({ gradient: ["#ff5fa2", "#ffb347"] });
			expect(drawn().rows[1]).toMatchObject({ colour: "#4caf50" });
			expect(drawn().rows[1]).not.toHaveProperty("gradient");
			expect(drawn().rows[2]).not.toHaveProperty("gradient");
			expect(drawn().viewer).toMatchObject({ gradient: ["#ff5fa2", "#ffb347"] });
		}
	});

	/** Somebody already in the top ten would otherwise appear twice. */
	it("marks the reader's row in place when they are in the top ten", async () => {
		jest.mocked(standingOnBoard).mockResolvedValue({ rank: 3, entry: { userId: "202", primary: 998, secondary: 2 } });
		await boardMessage(GUILD, board(), "202", [GUILD.id]);

		expect(drawn().viewer).toBeNull();
		expect(
			drawn()
				.rows.filter((row) => row.you === true)
				.map((row) => row.rank),
		).toEqual([3]);
	});

	/** An empty board already says nobody is on it. */
	it("does not add a second note to an empty board", async () => {
		jest.mocked(boardEntries).mockResolvedValue({ entries: [], total: 0 });
		jest.mocked(standingOnBoard).mockResolvedValue(null);
		await boardMessage(GUILD, board(), OWNER, [GUILD.id]);

		expect(drawn().unranked).toBeNull();
	});

	it("puts buttons only on the money board", async () => {
		jest.mocked(standingOnBoard).mockResolvedValue(null);

		expect((await boardMessage(GUILD, board(), OWNER, [GUILD.id])).components).toHaveLength(2);
		expect((await boardMessage(GUILD, board({ kind: "levels" }), OWNER, [GUILD.id])).components).toHaveLength(0);
	});
});
