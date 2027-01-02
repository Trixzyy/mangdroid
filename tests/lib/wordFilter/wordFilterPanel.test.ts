import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import wordFilterButton from "@buttons/wordFilter";
import { parseCustomId } from "@core/button";
import { UserFacingError } from "@core/errors";
import { getStaffSettings } from "@database/repositories/staffRepository";
import { applyWordFilterSettings, readWordFilterSettings } from "@lib/wordFilter/wordFilterActions.util";
import { nextTimeout, rulesSummary, wordFilterPanel } from "@lib/wordFilter/wordFilterPanel.util";
import {
	WORD_FILTER_DEFAULTS,
	WORD_FILTER_NEEDS,
	WORD_TIMEOUT_MINUTES,
	type WordFilterSettings,
	DEFAULT_STAFF,
} from "@testify/shared";
import { componentCount, idsOf, textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/staffRepository", () => ({ getStaffSettings: jest.fn(() => Promise.resolve(null)) }));
jest.mock("@database/repositories/staffRequestRepository", () => ({
	findSuspension: jest.fn(() => Promise.resolve(null)),
}));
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
		for (const tab of ["general", "rules", "apart", "slurs", "custom", "profanity"] as const) {
			const panel = wordFilterPanel(
				{ ...CURRENT, botMissing: [...WORD_FILTER_NEEDS], alertCanSend: false },
				OWNER,
				tab,
				"A note.",
			);

			expect(componentCount(panel)).toBeLessThanOrEqual(40);
			expect(idsOf(panel).filter((id) => parseCustomId(id).args.at(-1) !== OWNER)).toEqual([]);
		}
	});

	it("says once what happens while the lists agree, and warns about a missing permission", () => {
		const panel = wordFilterPanel({ ...CURRENT, botMissing: ["ManageMessages"] }, OWNER);

		expect(textOf(panel)).toContain("Deletes, warns, tells staff, checks names");
		expect(textOf(panel)).toContain("Manage Messages, to delete messages");
		expect(rulesSummary({ actions: [], timeoutMinutes: null, names: false })).toBe("nothing yet");
	});

	/** One set of rules over lists that differ would hide what a server chose for one of them. */
	it("shows lists that differ one by one, even when the shared page is asked for", () => {
		const panel = wordFilterPanel({ ...CURRENT, profanity: true }, OWNER, "rules");

		expect(textOf(panel)).toContain("Each list has its own rules.");
		expect(textOf(panel)).toContain("On — deletes, warns, tells staff, checks names");
		expect(idsOf(panel).some((id) => parseCustomId(id).action === "alike")).toBe(true);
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
	options: { permissions?: PermissionsBitField; typed?: string; values?: string[]; roleIds?: string[] } = {},
) {
	const guild = { id: "900000000000000001", ownerId: "100000000000000099" };
	const permissions = options.permissions ?? STAFF;
	const cache = new Map((options.roleIds ?? []).map((id) => [id, { id }]));
	return {
		guild,
		member: { id: OWNER, guild, permissions, roles: { cache } },
		user: { id: OWNER },
		memberPermissions: permissions,
		inCachedGuild: () => true,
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

const context = (action: string, ...args: string[]) => ({
	client: { featuresOff: new Set() } as never,
	action,
	args: [...args, OWNER],
});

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

	it("takes a staff level in place of Moderate Members, but never in place of Manage Server", async () => {
		const STAFF = "300000000000000001";
		jest.mocked(getStaffSettings).mockResolvedValue({
			...DEFAULT_STAFF,
			enabled: true,
			levels: { ...DEFAULT_STAFF.levels, helper: [STAFF] },
		});
		const press = (held: bigint[]) =>
			wordFilterButton.run(
				pressed("button", { permissions: new PermissionsBitField(held), roleIds: [STAFF] }) as never,
				context("toggle", "slurs"),
			);

		await expect(press([])).rejects.toThrow(/Manage Server/);
		expect(applyWordFilterSettings).not.toHaveBeenCalled();
		await press([PermissionFlagsBits.ManageGuild]);
		expect(applyWordFilterSettings).toHaveBeenCalled();
		jest.mocked(getStaffSettings).mockResolvedValue(null);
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

	it("changes every list at once from the shared rules", async () => {
		await wordFilterButton.run(pressed("button") as never, context("warn", "all"));

		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.objectContaining({ slursActions: ["delete", "alert"], profanityActions: ["delete", "alert"] }),
			OWNER,
		);
	});

	/** A panel left open must not flatten lists somebody has set apart since it was drawn. */
	it("changes nothing from an old shared panel once the lists differ", async () => {
		jest.mocked(readWordFilterSettings).mockResolvedValue({ ...CURRENT, profanity: true });
		const interaction = pressed("button");
		await wordFilterButton.run(interaction as never, context("warn", "all"));

		expect(applyWordFilterSettings).not.toHaveBeenCalled();
		expect(interaction.update).toHaveBeenCalled();
	});

	it("switches a list on beside the others, and handles lists alike when asked", async () => {
		await wordFilterButton.run(pressed("button") as never, context("list", "profanity"));
		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.objectContaining({ profanity: true, profanityActions: ["delete", "warn", "alert"] }),
			OWNER,
		);

		jest.mocked(readWordFilterSettings).mockResolvedValue({ ...CURRENT, profanity: true });
		await wordFilterButton.run(pressed("button") as never, context("alike"));
		expect(applyWordFilterSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.objectContaining({ profanityNames: true, exemptRoleIds: [] }),
			OWNER,
		);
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
