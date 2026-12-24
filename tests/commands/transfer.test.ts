import transferCommand from "@commands/economy/transfer.command";
import { DAY_MS, ECONOMY } from "@config/constants";
import { lookAtAccount, transfer } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { dailySend } from "@lib/economy";
import { DEFAULT_TUNING } from "@testify/shared";
import { createMockClient, createMockGuild, createMockInteraction } from "@tests/helpers/mocks";

jest.mock("@database/repositories/economyRepository", () => ({
	lookAtAccount: jest.fn(),
	transfer: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@database/repositories/tuningRepository", () => ({ getTuning: jest.fn() }));

const user = { id: "100000000000000002", username: "kit", bot: false };
const NOW = Date.UTC(2026, 11, 24, 12);

function sending(amount: string, { days = 30, sent = 0, here = true, limit = 100_000 } = {}) {
	jest.mocked(getTuning).mockResolvedValue({ ...DEFAULT_TUNING, newAccountSend: limit });
	jest.mocked(lookAtAccount).mockResolvedValue({
		wallet: 500_000,
		opened: true,
		createdAt: new Date(Date.now() - days * DAY_MS),
		sent: { day: new Date().toISOString().slice(0, 10), total: sent },
	} as never);
	const guild = createMockGuild({
		members: { fetch: () => (here ? Promise.resolve({ id: user.id }) : Promise.reject(new Error("Unknown Member"))) },
	} as never);
	const interaction = createMockInteraction({ options: { user, amount } as never, overrides: { guild } });
	return transferCommand.run?.(interaction, createMockClient());
}

beforeEach(() => jest.mocked(transfer).mockClear());

describe("/transfer", () => {
	it("lets an account past its first week send anything it has", async () => {
		await sending("500000");
		expect(transfer).toHaveBeenCalledWith(expect.any(String), expect.any(String), user.id, 500_000, undefined);
	});

	it("holds an account in its first week to what is left of the day", async () => {
		await expect(sending("100001", { days: 2 })).rejects.toThrow(/new/);
		await expect(sending("20001", { days: 2, sent: 80_000 })).rejects.toThrow(/20,000/);
		expect(transfer).not.toHaveBeenCalled();

		await sending("20000", { days: 2, sent: 80_000 });
		expect(transfer).toHaveBeenCalledTimes(1);
	});

	it("holds a new account to the server's own limit, or to none where that is 0", async () => {
		await expect(sending("501", { days: 2, limit: 500 })).rejects.toThrow(/new/);
		await sending("500000", { days: 2, limit: 0 });
		expect(transfer).toHaveBeenCalledWith(expect.any(String), expect.any(String), user.id, 500_000, undefined);
	});

	it("pays nobody who is not in the server", async () => {
		await expect(sending("10", { here: false })).rejects.toThrow(/in this server/);
		expect(transfer).not.toHaveBeenCalled();
	});
});

describe("dailySend", () => {
	it("starts again each day, and is over once the account is a week old", () => {
		const createdAt = new Date(NOW - DAY_MS);
		const left = (day: string) => dailySend({ createdAt, sent: { day, total: 4_000 } }, 5_000, NOW)?.left;

		expect([left("2026-12-24"), left("2026-12-23")]).toEqual([1_000, 5_000]);
		expect(dailySend({ createdAt: new Date(NOW - ECONOMY.newAccountMs) }, 5_000, NOW)).toBeNull();
		expect(dailySend({}, 5_000, NOW)).toBeNull();
	});
});
