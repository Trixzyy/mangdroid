import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import wordFilterButton from "@buttons/wordFilter";
import { parseCustomId } from "@core/button";
import { UserFacingError } from "@core/errors";
import { applyWordFilterSettings, readWordFilterSettings } from "@lib/wordFilter/wordFilterActions.util";
import { nextTimeout, tierSummary, wordFilterPanel } from "@lib/wordFilter/wordFilterPanel.util";
import { tierSettings, WORD_FILTER_DEFAULTS, WORD_TIMEOUT_MINUTES, type WordFilterSettings } from "@testify/shared";
import { componentCount, customIdsOf, textOf } from "@tests/helpers/containers";

jest.mock("@lib/settings/settingsReaders.util", () => ({ SETTING_READERS: {} }));
jest.mock("@lib/wordFilter/wordFilterActions.util", () => ({
	...jest.requireActual<object>("@lib/wordFilter/wordFilterActions.util"),
	applyWordFilterSettings: jest.fn(),
	readWordFilterSettings: jest.fn(),
}));

const OWNER = "100000000000000001";
const CURRENT: WordFilterSettings = { ...WORD_FILTER_DEFAULTS, botMissing: [], alertCanSend: true };
const STAFF = new PermissionsBitField([PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ModerateMembers]);

describe("wordFilterPanel", () => {
	/** Discord refuses a V2 message past 40 components, and every press is routed by the last argument. */
	it("fits Discord's limit on every tab, and every control belongs to whoever opened it", () => {
		for (const tab of ["general", "slurs", "custom", "profanity"] as const) {
			const panel = wordFilterPanel({ ...CURRENT, botMissing: ["ManageMessages"], alertCanSend: false }, OWNER, tab);

			expect(componentCount(panel)).toBeLessThanOrEqual(40);
			expect(customIdsOf(panel).filter((id) => parseCustomId(id).args.at(-1) !== OWNER)).toEqual([]);
		}
	});

	it("says what each list does, and warns about a missing permission", () => {
		const panel = wordFilterPanel({ ...CURRENT, botMissing: ["ManageMessages"] }, OWNER);

		expect(textOf(panel)).toContain("On — deletes, warns, tells staff, checks names");
		expect(textOf(panel)).toContain("Manage Messages, to delete messages");
		expect(tierSummary(tierSettings({ ...CURRENT, profanity: true, profanityActions: [] }, "profanity"))).toBe(
			"On, but does nothing yet",
		);
	});

	it("cycles a timeout through every length and back to none", () => {
		const seen: (number | null)[] = [];
		let current: (typeof WORD_TIMEOUT_MINUTES)[number] | null = null;
		for (let step = 0; step <= WORD_TIMEOUT_MINUTES.length; step += 1) {
			current = nextTimeout(current, WORD_TIMEOUT_MINUTES);
			seen.push(current);
		}

		expect(seen).toEqual([...WORD_TIMEOUT_MINUTES, null]);
	});
});

function pressed(
	kind: "button" | "modal" | "role" | "channel",
	options: { permissions?: PermissionsBitField; typed?: string; values?: string[] } = {},
) {
	return {
		guild: { id: "900000000000000001" },
		user: { id: OWNER },
		memberPermissions: options.permissions ?? STAFF,
		values: options.values ?? [],
		isButton: () => kind === "button",
		isModalSubmit: () => kind === "modal",
		isRoleSelectMenu: () => kind === "role",
		isChannelSelectMenu: () => kind === "channel",
		isFromMessage: () => true,
		fields: { getTextInputValue: () => options.typed ?? "" },
		update: jest.fn(() => Promise.resolve()),
		showModal: jest.fn(() => Promise.resolve()),
	};
}

const context = (action: string, ...args: string[]) => ({ client: {} as never, action, args: [...args, OWNER] });

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(readWordFilterSettings).mockResolvedValue(CURRENT);
	jest
		.mocked(applyWordFilterSettings)
		.mockImplementation((_guild, patch) => Promise.resolve({ ...CURRENT, ...patch } as WordFilterSettings));
});

describe("the word filter panel's buttons", () => {
	/** The filter can time members out, so Manage Server alone must not be able to arrange that. */
	it("refuses anybody without Manage Server and Moderate Members, before anything changes", async () => {
		for (const held of [[], [PermissionFlagsBits.ManageGuild]]) {
			const interaction = pressed("button", { permissions: new PermissionsBitField(held) });
			await expect(wordFilterButton.run(interaction as never, context("toggle", "slurs"))).rejects.toThrow(
				UserFacingError,
			);
		}
		expect(applyWordFilterSettings).not.toHaveBeenCalled();
	});

	it("switches a list's actions, timeout, names and the list itself", async () => {
		await wordFilterButton.run(pressed("button") as never, context("warn", "slurs"));
		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			{ slursActions: ["delete", "alert"] },
			OWNER,
		);

		await wordFilterButton.run(pressed("button") as never, context("timeout", "profanity"));
		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(expect.anything(), { profanityTimeout: 5 }, OWNER);

		await wordFilterButton.run(pressed("button") as never, context("names", "custom"));
		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(expect.anything(), { customNames: true }, OWNER);

		await wordFilterButton.run(pressed("button") as never, context("toggle", "slurs"));
		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(expect.anything(), { slurs: false }, OWNER);
	});

	it("saves typed words, and switches custom words off when the list is emptied", async () => {
		await wordFilterButton.run(pressed("modal", { typed: "one\ntwo" }) as never, context("save-words"));
		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(expect.anything(), { customWords: ["one", "two"] }, OWNER);

		await wordFilterButton.run(pressed("modal", { typed: "" }) as never, context("save-words"));
		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			{ customWords: [], custom: false },
			OWNER,
		);
	});

	it("keeps exempt roles and channels for one list or for every list", async () => {
		await wordFilterButton.run(pressed("role", { values: ["9"] }) as never, context("roles", "general"));
		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(expect.anything(), { exemptRoleIds: ["9"] }, OWNER);

		await wordFilterButton.run(pressed("channel", { values: ["8"] }) as never, context("channels", "slurs"));
		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			{ slursExemptChannelIds: ["8"] },
			OWNER,
		);

		await wordFilterButton.run(pressed("channel") as never, context("alert"));
		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(expect.anything(), { alertChannelId: null }, OWNER);
	});

	it("opens a tab and a word form without writing anything", async () => {
		const tab = pressed("button");
		await wordFilterButton.run(tab as never, context("tab", "custom"));
		const form = pressed("button");
		await wordFilterButton.run(form as never, context("allow"));

		expect(tab.update).toHaveBeenCalled();
		expect(form.showModal).toHaveBeenCalled();
		expect(applyWordFilterSettings).not.toHaveBeenCalled();
	});
});
