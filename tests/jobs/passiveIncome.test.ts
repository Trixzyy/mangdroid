import { DAY_MS, HOUR_MS } from "@config/constants";
import { incomeEarners, payHourlyIncome } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { payPassiveIncome } from "@jobs/passiveIncome.util";
import { createMockClient, GUILD_ID } from "@tests/helpers/mocks";

jest.mock("@database/repositories/economyRepository", () => ({
	incomeEarners: jest.fn(),
	payHourlyIncome: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ passiveRate: 100 })),
}));
jest.mock("@lib/economy/shop.util", () => ({
	...jest.requireActual<object>("@lib/economy/shop.util"),
	findHouse: jest.fn(() => ({ income: 100 })),
	findBusiness: jest.fn(() => ({ income: 25 })),
}));

const HOUR = 493_000;
const NOW = HOUR * HOUR_MS + 30_000;

const house = { houseId: "hut", name: "Hut", emoji: "🛖" };
const stall = { businessId: "stall", name: "Stall", emoji: "🏪" };

describe("passive income", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	/** A stored record can lack either field, and reading through one that was missing threw out of the whole job. */
	it("pays each owner their house and businesses for this clock hour, whichever of them the record holds", async () => {
		// `for await` reads a plain array as well as a cursor.
		const accounts = [
			{ guildId: GUILD_ID, userId: "a", house, businesses: [stall], incomeHour: HOUR - 1 },
			{ guildId: GUILD_ID, userId: "b", businesses: [stall, stall] },
			{ guildId: GUILD_ID, userId: "c", house },
			{ guildId: GUILD_ID, userId: "d", house: null, businesses: [] },
		];
		jest.mocked(incomeEarners).mockReturnValue(accounts as never);

		await payPassiveIncome(createMockClient(), NOW);

		expect(incomeEarners).toHaveBeenCalledWith(HOUR, new Date(NOW - DAY_MS));
		expect(jest.mocked(payHourlyIncome).mock.calls).toEqual([
			[GUILD_ID, "a", HOUR - 1, HOUR, 125],
			[GUILD_ID, "b", undefined, HOUR, 50],
			[GUILD_ID, "c", undefined, HOUR, 100],
			[GUILD_ID, "d", undefined, HOUR, 0],
		]);
	});

	/** The job is asked every minute; the hour used to be counted from start-up, so a bot restarted within the hour never paid. */
	it("passes once per clock hour, and again once the next hour begins", async () => {
		jest.mocked(incomeEarners).mockReturnValue([] as never);

		await payPassiveIncome(createMockClient(), NOW);
		await payPassiveIncome(createMockClient(), NOW + 20 * 60_000);
		expect(incomeEarners).toHaveBeenCalledTimes(1);

		await payPassiveIncome(createMockClient(), NOW + HOUR_MS);
		expect(incomeEarners).toHaveBeenLastCalledWith(HOUR + 1, expect.any(Date));
	});

	it("tries the hour again on the next minute when a pass fails partway", async () => {
		jest.mocked(incomeEarners).mockReturnValue([{ guildId: GUILD_ID, userId: "a", house }] as never);
		jest.mocked(payHourlyIncome).mockRejectedValueOnce(new Error("database away"));

		await expect(payPassiveIncome(createMockClient(), NOW)).rejects.toThrow("database away");
		await payPassiveIncome(createMockClient(), NOW + 60_000);

		expect(payHourlyIncome).toHaveBeenCalledTimes(2);
	});

	it("pays at the server's passive income rate", async () => {
		jest.mocked(getTuning).mockResolvedValueOnce({ passiveRate: 50 } as never);
		jest.mocked(incomeEarners).mockReturnValue([{ guildId: GUILD_ID, userId: "a", house }] as never);

		await payPassiveIncome(createMockClient(), NOW + 5 * HOUR_MS);

		expect(jest.mocked(payHourlyIncome).mock.calls).toEqual([[GUILD_ID, "a", undefined, HOUR + 5, 50]]);
	});

	/** One old pet record with no feeding date threw out of every pass, so nobody after it was ever paid. */
	it("pays everybody else when one record cannot be read, and says so once", async () => {
		const client = createMockClient();
		const warn = jest.spyOn(client.logger, "warn");
		const broken = {
			guildId: GUILD_ID,
			userId: "a",
			get house(): never {
				throw new Error("unreadable");
			},
		};
		jest.mocked(incomeEarners).mockReturnValue([broken, { guildId: GUILD_ID, userId: "b", house }] as never);

		await payPassiveIncome(client, NOW + 2 * HOUR_MS);

		expect(jest.mocked(payHourlyIncome).mock.calls).toEqual([[GUILD_ID, "b", undefined, HOUR + 2, 100]]);
		expect(warn).toHaveBeenCalledTimes(1);
	});
});
