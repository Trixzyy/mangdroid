import economyClose from "@buttons/economyClose";
import economy from "@commands/economy/economy.command";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "@config/constants";
import { UserFacingError } from "@core/errors";
import { closeAccount, COOLDOWN_FIELDS, findAccount } from "@database/repositories/economyRepository";
import { closeAccountPanel } from "@lib/economy/closeAccount.util";
import { createMockClient, createMockInteraction, GUILD_ID, USER_ID } from "@tests/helpers/mocks";

jest.mock("@database/repositories/economyRepository", () => ({
	...jest.requireActual<object>("@database/repositories/economyRepository"),
	closeAccount: jest.fn(() => Promise.resolve(true)),
	findAccount: jest.fn(),
}));
jest.mock("@database/repositories/tuningRepository", () => ({
	...jest.requireActual<object>("@database/repositories/tuningRepository"),
	getTuning: jest.fn(() => Promise.resolve({ paceRate: 100 })),
}));

const NOW = Date.UTC(2026, 11, 17, 12);
const FIELDS = Object.values(COOLDOWN_FIELDS);

function account(overrides: Record<string, Date | null> = {}) {
	return {
		guildId: GUILD_ID,
		userId: USER_ID,
		wallet: 40,
		bank: 2,
		createdAt: new Date(NOW - 30 * DAY_MS),
		...Object.fromEntries(FIELDS.map((field) => [field, null])),
		...overrides,
	};
}

const holding = (overrides?: Record<string, Date | null>): void => {
	jest.mocked(findAccount).mockResolvedValue(account(overrides) as never);
};

async function ask(): Promise<void> {
	const remove = economy.subcommands?.find((sub) => sub.name === "delete");
	await remove?.run(createMockInteraction({ subcommand: "delete" }), createMockClient());
}

async function press(action: string): Promise<jest.Mock> {
	const update = jest.fn(() => Promise.resolve());
	const interaction = { guildId: GUILD_ID, user: { id: USER_ID }, isButton: () => true, update };
	await economyClose.run(interaction as never, { client: createMockClient(), action, args: [USER_ID] });
	return update;
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
	jest.useRealTimers();
});

/** Closing forgets every cooldown and opening used to pay the starting wallet, so doing both over and over made money. */
describe("closing an economy account", () => {
	it("asks first and closes nothing until the button is pressed", async () => {
		holding();

		await ask();
		expect(closeAccount).not.toHaveBeenCalled();

		await press("yes");
		expect(closeAccount).toHaveBeenCalledWith(expect.objectContaining({ guildId: GUILD_ID, userId: USER_ID }));
	});

	it("leaves the account alone when the question is cancelled", async () => {
		holding();

		const update = await press("cancel");

		expect(closeAccount).not.toHaveBeenCalled();
		expect(JSON.stringify(update.mock.calls[0])).toContain("still open");
	});

	it("refuses an account opened moments ago", async () => {
		holding({ createdAt: new Date(NOW - MINUTE_MS) });

		await expect(ask()).rejects.toBeInstanceOf(UserFacingError);
	});

	it.each(FIELDS)("refuses while %s is still cooling down, on the command and on the press", async (field) => {
		holding({ [field]: new Date(NOW - MINUTE_MS) });

		await expect(ask()).rejects.toBeInstanceOf(UserFacingError);
		await expect(press("yes")).rejects.toBeInstanceOf(UserFacingError);
		expect(closeAccount).not.toHaveBeenCalled();
	});

	it("allows it once a day has passed and nothing is cooling down", async () => {
		holding({ lastDaily: new Date(NOW - DAY_MS - HOUR_MS) });

		await expect(ask()).resolves.toBeUndefined();
	});

	it("says the account is still open when it changed under the press", async () => {
		holding();
		jest.mocked(closeAccount).mockResolvedValueOnce(false);

		await expect(press("yes")).rejects.toThrow("still open");
	});

	it("tells its owner what goes and that a new one starts with nothing", () => {
		const shown = JSON.stringify(closeAccountPanel({ wallet: 40, bank: 2 }, USER_ID));

		expect(shown).toContain("42");
		expect(shown).toContain("starts with nothing");
	});
});
