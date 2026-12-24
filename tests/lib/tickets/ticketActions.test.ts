import { type Guild, PermissionsBitField } from "discord.js";
import {
	countOpenTickets,
	getTicketSetup,
	saveTicketSetup,
	saveTranscriptSettings,
} from "@database/repositories/ticketRepository";
import {
	applyTickets,
	applyTranscriptSettings,
	normaliseTicketSetup,
	publishTicketPanel,
	transcriptDelivery,
	transcriptSettingsOf,
	transcriptSettingsFields,
} from "@lib/tickets/ticketActions.util";
import { TRANSCRIPT_DEFAULTS } from "@testify/shared";

jest.mock("@database/repositories/ticketRepository", () => ({
	countOpenTickets: jest.fn(() => Promise.resolve(0)),
	getTicketSetup: jest.fn(() => Promise.resolve(null)),
	saveTicketSetup: jest.fn(() => Promise.resolve({})),
	saveTranscriptSettings: jest.fn(() => Promise.resolve()),
}));

const GUILD = "900000000000000001";
const PANEL = "400000000000000001";
const EVERYONE = "900000000000000001";

const stored = jest.mocked(getTicketSetup);
const saved = jest.mocked(saveTicketSetup);
const counted = jest.mocked(countOpenTickets);

const send = jest.fn();

const edit = jest.fn();

function guildWith(sendable = true, existing: unknown = null): Guild {
	return {
		id: GUILD,
		client: { env: { DASHBOARD_ENABLED: false } },
		channels: {
			fetch: jest.fn().mockResolvedValue({
				isSendable: () => sendable,
				isTextBased: () => true,
				isThread: () => false,
				guild: { members: { me: {} } },
				permissionsFor: () => new PermissionsBitField(PermissionsBitField.All),
				send,
				messages: { fetch: jest.fn().mockResolvedValue(existing) },
			}),
		},
		roles: {
			everyone: { id: EVERYONE },
			cache: new Map([
				["300000000000000003", { id: "300000000000000003", mentionable: true }],
				["300000000000000004", { id: "300000000000000004", mentionable: false }],
			]),
		},
	} as unknown as Guild;
}

function configured(overrides: Record<string, unknown> = {}): void {
	stored.mockResolvedValue({
		guildId: GUILD,
		channelId: PANEL,
		categoryId: "400000000000000005",
		transcriptChannelId: "400000000000000002",
		handlerRoleId: "300000000000000003",
		everyoneRoleId: EVERYONE,
		description: "Press the button",
		buttonLabel: "Create ticket",
		buttonEmoji: "🎫",
		messageId: "500000000000000001",
		createdAt: new Date(),
		updatedAt: new Date(),
		...overrides,
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	stored.mockResolvedValue(null);
	counted.mockResolvedValue(0);
	send.mockResolvedValue({ id: "500000000000000009" });
	edit.mockResolvedValue({});
});

describe("normaliseTicketSetup", () => {
	/** `messageId` was added after the first records were written, so it is absent rather than null on those. */
	it("treats a record written before messageId existed as unposted", () => {
		const settings = normaliseTicketSetup({ channelId: PANEL, description: "hi", buttonLabel: "Go" } as never);

		expect(settings.posted).toBe(false);
		expect(settings.enabled).toBe(true);
	});

	/** An empty id reached the form as a choice, so a blank picker still counted as filled in. */
	it("reads an empty stored id as nothing chosen", () => {
		const settings = normaliseTicketSetup({ channelId: "", categoryId: "", transcriptChannelId: PANEL } as never);

		expect(settings).toMatchObject({ panelChannelId: null, categoryId: null, transcriptChannelId: PANEL });
	});
});

describe("publishTicketPanel", () => {
	it("refuses before a channel is chosen", async () => {
		await expect(publishTicketPanel(guildWith(), normaliseTicketSetup(null))).rejects.toThrow(/channel/i);
	});

	/** A channel the bot lost access to would otherwise fail as a 500 rather than as advice. */
	it("says so when the channel cannot be posted in", async () => {
		const settings = { ...normaliseTicketSetup(null), panelChannelId: PANEL };

		await expect(publishTicketPanel(guildWith(false), settings)).rejects.toThrow(/cannot post/i);
	});

	/** Posting again on a server that already has a panel would otherwise leave two buttons in the channel. */
	it("edits the panel already there rather than leaving a second one", async () => {
		const settings = { ...normaliseTicketSetup(null), panelChannelId: PANEL };
		const already = { id: "500000000000000001", edit };

		await expect(publishTicketPanel(guildWith(true, already), settings, "500000000000000001")).resolves.toBe(
			"500000000000000001",
		);
		expect(edit).toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
	});

	/** A panel somebody deleted by hand has to come back rather than failing the whole save. */
	it("posts a fresh one when the stored message is gone", async () => {
		const settings = { ...normaliseTicketSetup(null), panelChannelId: PANEL };

		await expect(publishTicketPanel(guildWith(true, null), settings, "500000000000000001")).resolves.toBe(
			"500000000000000009",
		);
		expect(send).toHaveBeenCalled();
	});
});

describe("applyTickets", () => {
	const complete = {
		panelChannelId: PANEL,
		categoryId: "400000000000000005",
		transcriptChannelId: "400000000000000002",
		staffRoleId: "300000000000000003",
	};

	it("refuses until all four destinations are chosen", async () => {
		const result = await applyTickets(guildWith(), { panelChannelId: PANEL }, EVERYONE, true);

		expect(result).toEqual({ problem: expect.stringMatching(/category/i) });
		expect(saved).not.toHaveBeenCalled();
	});

	it("keeps the fields the patch did not mention", async () => {
		configured();

		await applyTickets(guildWith(), { buttonLabel: "Get help" }, EVERYONE, true);

		expect(saved).toHaveBeenCalledWith(GUILD, expect.objectContaining({ buttonLabel: "Get help", channelId: PANEL }));
	});

	/** Editing the wording of a system somebody had turned off opened tickets again through the panel still in Discord. */
	it("leaves tickets off while their wording is edited, and turns them on once the panel is posted", async () => {
		configured({ enabled: false });

		await applyTickets(guildWith(), { description: "New words" }, EVERYONE, true);
		expect(saved).toHaveBeenLastCalledWith(GUILD, expect.objectContaining({ enabled: false }));

		await applyTickets(guildWith(), { publish: true }, EVERYONE, true);
		expect(saved).toHaveBeenLastCalledWith(GUILD, expect.objectContaining({ enabled: true }));
	});

	/** Choosing a channel does not post the panel. */
	it("does not post the panel just because a channel was chosen", async () => {
		await applyTickets(guildWith(), complete, EVERYONE, true);

		expect(send).not.toHaveBeenCalled();
		expect(saved).toHaveBeenCalled();
	});

	/** It is pinged as each ticket opens, so Manage Server alone could otherwise ping a role nobody may ping. */
	it("takes a staff role members cannot ping only from somebody with Mention Everyone, and never @everyone", async () => {
		const quiet = { ...complete, staffRoleId: "300000000000000004" };

		expect(await applyTickets(guildWith(), quiet, EVERYONE, false)).toEqual({
			problem: expect.stringMatching(/Mention Everyone/),
		});
		expect(await applyTickets(guildWith(), { ...complete, staffRoleId: EVERYONE }, EVERYONE, true)).toEqual({
			problem: expect.stringMatching(/@everyone/),
		});
		expect(saved).not.toHaveBeenCalled();

		await applyTickets(guildWith(), quiet, EVERYONE, true);
		configured({ handlerRoleId: "300000000000000004" });
		await applyTickets(guildWith(), quiet, EVERYONE, false);
		expect(saved).toHaveBeenCalledTimes(2);
	});

	/** A panel posted in the old channel is not the panel in the new one, so its id cannot carry over. */
	it("forgets the posted message when the channel changes", async () => {
		configured();

		await applyTickets(guildWith(), { panelChannelId: "400000000000000007" }, EVERYONE, true);

		expect(saved).toHaveBeenCalledWith(GUILD, expect.objectContaining({ messageId: null }));
	});
});

describe("transcript settings", () => {
	/** A server set up before hosted transcripts existed has none of the fields, and must read as the defaults. */
	it("reads a setup with no transcript fields as the defaults, hosted only where the dashboard is on", () => {
		expect(transcriptSettingsOf(null, true)).toEqual({ mode: "hosted", ...TRANSCRIPT_DEFAULTS });
		expect(transcriptSettingsOf(null, false).mode).toBe("file");
		expect(transcriptSettingsOf({ keepDays: 7, transcriptMode: "nonsense" } as never, true)).toMatchObject({
			mode: "hosted",
			keepDays: TRANSCRIPT_DEFAULTS.keepDays,
		});
	});

	it("delivers a file whenever the dashboard is off, whatever the mode says", () => {
		const settings = transcriptSettingsOf(null, true);
		expect(transcriptDelivery({ ...settings, mode: "hosted" }, true)).toEqual({ hosted: true, file: false });
		expect(transcriptDelivery({ ...settings, mode: "both" }, true)).toEqual({ hosted: true, file: true });
		expect(transcriptDelivery({ ...settings, mode: "file" }, true)).toEqual({ hosted: false, file: true });
		expect(transcriptDelivery({ ...settings, mode: "hosted" }, false)).toEqual({ hosted: false, file: true });
	});

	it("says who can read a hosted one, and when the dashboard being off makes it a file", () => {
		const settings = { ...transcriptSettingsOf(null, true), membersCanView: true };
		expect(JSON.stringify(transcriptSettingsFields(settings, true))).toMatch(/Staff, the opener, people added/);
		expect(JSON.stringify(transcriptSettingsFields(settings, false))).toMatch(/dashboard is off/);
	});

	it("saves only the transcript fields, keeping what the change did not mention, and refuses before setup", async () => {
		const guild = { id: GUILD, client: { env: { DASHBOARD_ENABLED: true } } } as unknown as Guild;
		await expect(applyTranscriptSettings(guild, { keepDays: 30 })).rejects.toThrow(/not set up/);

		configured({ copyImages: false });
		const next = await applyTranscriptSettings(guild, { keepDays: 30 });

		expect(next).toMatchObject({ keepDays: 30, copyImages: false, mode: "hosted" });
		expect(jest.mocked(saveTranscriptSettings)).toHaveBeenCalledWith(
			GUILD,
			expect.objectContaining({ keepDays: 30, copyImages: false, transcriptMode: "hosted" }),
		);
	});
});
