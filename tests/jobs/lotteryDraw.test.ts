import { PermissionsBitField } from "discord.js";
import { type LotteryRecord } from "@database/models/lottery.schema";
import { claimDueDraw, recordDraw } from "@database/repositories/lotteryRepository";
import { runLotteryDraws } from "@jobs/lotteryDraw.util";
import { DELETED_USER_ID, DELETED_USER_NAME } from "@testify/shared";
import { createMockChannel, createMockClient, GUILD_ID } from "@tests/helpers/mocks";

jest.mock("@database/repositories/lotteryRepository", () => ({
	claimDueDraw: jest.fn(),
	recordDraw: jest.fn((_drawn: unknown, draw: { winners: unknown }) => Promise.resolve(draw.winners)),
}));

const claimed = jest.mocked(claimDueDraw);
const recorded = jest.mocked(recordDraw);

/** The prizes of every draw that was recorded, which `recordDraw` pays itself. */
const paid = (): [guildId: string, userId: string, amount: number][] =>
	recorded.mock.calls.flatMap(([{ guildId }, { winners }]) =>
		winners.map(({ userId, prizeAmount }): [string, string, number] => [guildId, userId, prizeAmount]),
	);

function lottery(entries: { userId: string; tickets: number }[], maxWinners: number): LotteryRecord {
	return {
		guildId: GUILD_ID,
		isActive: true,
		isFrozen: false,
		entryFee: 10,
		prizePool: 900,
		basePrizePool: 100,
		maxWinners,
		frequency: "daily",
		nextDrawTime: new Date("2026-11-25T12:00:00.000Z"),
		announcementChannelId: "500000000000000005",
		createdBy: "100000000000000001",
		lastModifiedBy: "100000000000000001",
		entries: entries.map((entry) => ({ ...entry, userTag: entry.userId, enteredAt: new Date() })),
		history: [],
		createdAt: new Date(),
		updatedAt: new Date(),
	};
}

async function draw(record: LotteryRecord): Promise<ReturnType<typeof createMockChannel>> {
	claimed.mockReset();
	claimed.mockResolvedValueOnce(record).mockResolvedValue(null);
	const channel = createMockChannel();
	await runLotteryDraws(createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(channel)) } } as never));
	return channel;
}

const sentBy = (channel: ReturnType<typeof createMockChannel>): string =>
	JSON.stringify(jest.mocked(channel.send).mock.calls);

beforeEach(() => jest.clearAllMocks());

describe("the lottery draw", () => {
	/** One entrant on a three-prize draw was paid a third of the pot, and the other two thirds vanished. */
	it("pays the whole pot when there are fewer entrants than prizes", async () => {
		await draw(lottery([{ userId: "a", tickets: 5 }], 3));

		expect(paid()).toEqual([[GUILD_ID, "a", 900]]);
	});

	it("announces nobody from a lottery that was deleted as it was drawn, whose pot went with it", async () => {
		recorded.mockResolvedValueOnce(null);
		const channel = await draw(lottery([{ userId: "a", tickets: 5 }], 3));
		expect(channel.send).not.toHaveBeenCalled();
	});

	it("names nobody whose data was deleted while they were being drawn", async () => {
		recorded.mockResolvedValueOnce([{ userId: DELETED_USER_ID, userTag: DELETED_USER_NAME, prizeAmount: 900 }]);
		const alone = sentBy(await draw(lottery([{ userId: "77", tickets: 5 }], 1)));
		expect(alone).toContain(`${DELETED_USER_NAME} won`);
		expect(alone).not.toContain("<@77>");

		recorded.mockResolvedValueOnce([
			{ userId: DELETED_USER_ID, userTag: DELETED_USER_NAME, prizeAmount: 450 },
			{ userId: "88", userTag: "b", prizeAmount: 450 },
		]);
		const entries = [
			{ userId: "77", tickets: 5 },
			{ userId: "88", tickets: 5 },
		];
		const several = sentBy(await draw(lottery(entries, 2)));
		expect(several).toContain("<@88>");
		expect(several).not.toContain("<@77>");
	});

	it("splits the pot between different people and never pays one twice", async () => {
		await draw(
			lottery(
				[
					{ userId: "a", tickets: 50 },
					{ userId: "b", tickets: 1 },
					{ userId: "c", tickets: 1 },
				],
				2,
			),
		);

		const winners = paid().map(([, userId]) => userId);
		expect(new Set(winners).size).toBe(2);
		expect(paid().every(([, , amount]) => amount === 450)).toBe(true);
		expect(recorded).toHaveBeenCalledWith(
			expect.objectContaining({ guildId: GUILD_ID, basePrizePool: 100 }),
			expect.objectContaining({ totalTickets: 52, winners: expect.any(Array) as unknown }),
		);
	});

	/** Each ticket was laid out in memory to pick from, so a big enough lottery took the bot down with it. */
	it("draws from hundreds of millions of tickets, and gives a lone rival the second prize", async () => {
		await draw(
			lottery(
				[
					{ userId: "a", tickets: 400_000_000 },
					{ userId: "b", tickets: 1 },
				],
				2,
			),
		);

		expect(new Set(paid().map(([, userId]) => userId))).toEqual(new Set(["a", "b"]));
	});

	it("never picks somebody who holds no tickets", async () => {
		await draw(
			lottery(
				[
					{ userId: "a", tickets: 0 },
					{ userId: "b", tickets: 1 },
				],
				2,
			),
		);

		expect(paid()).toEqual([[GUILD_ID, "b", 900]]);
	});

	it("announces nothing when the draw could not be recorded", async () => {
		recorded.mockRejectedValueOnce(new Error("write refused"));
		const channel = createMockChannel();
		claimed.mockReset();
		claimed.mockResolvedValueOnce(lottery([{ userId: "a", tickets: 5 }], 1)).mockResolvedValue(null);
		const client = createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(channel)) } } as never);
		await expect(runLotteryDraws(client)).rejects.toThrow("write refused");
		expect(channel.send).not.toHaveBeenCalled();
	});

	it.each([
		["may no longer be posted in", () => new PermissionsBitField(), () => Promise.resolve({})],
		[
			"refuses the message",
			() => new PermissionsBitField(PermissionsBitField.All),
			() => Promise.reject(new Error("Discord is having a moment")),
		],
	])("draws the next server's lottery after one whose channel %s", async (_what, permissionsFor, answer) => {
		const channel = createMockChannel({ permissionsFor: jest.fn(permissionsFor), send: jest.fn(answer) as never });
		const due = lottery([{ userId: "a", tickets: 5 }], 1);
		claimed.mockReset();
		claimed
			.mockResolvedValueOnce(due)
			.mockResolvedValueOnce({ ...due, guildId: "2" })
			.mockResolvedValue(null);

		await runLotteryDraws(createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(channel)) } } as never));
		expect(paid().map(([guildId]) => guildId)).toEqual([GUILD_ID, "2"]);
	});

	it("rolls the pot over when nobody entered, and says when the next draw is", async () => {
		const channel = await draw(lottery([], 1));

		expect(paid()).toEqual([]);
		const sent = jest.mocked(channel.send).mock.calls[0]?.[0] as { embeds: { toJSON(): unknown }[] };
		expect(JSON.stringify(sent.embeds[0]?.toJSON())).toContain(
			`<t:${String(Date.parse("2026-11-25T12:00:00.000Z") / 1_000)}:R>`,
		);
	});
});
