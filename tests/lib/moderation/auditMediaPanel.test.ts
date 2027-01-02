import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import auditMedia, { pickedChange } from "@buttons/auditMedia";
import { UserFacingError } from "@core/errors";
import { getAuditLogConfig } from "@database/repositories/auditLogRepository";
import {
	applyAuditMedia,
	auditMediaPanel,
	type AuditMediaPanelState,
	keepLabel,
	readAuditMedia,
} from "@lib/moderation";
import { AUDIT_MEDIA_DEFAULTS, type AuditMediaResponse } from "@testify/shared";
import { buttonsOf, idsOf, textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/auditLogRepository", () => ({
	getAuditIgnored: jest.fn(() => Promise.resolve([])),
	getAuditLogConfig: jest.fn(),
}));
jest.mock("@lib/moderation", () => ({
	...jest.requireActual<object>("@lib/moderation"),
	applyAuditMedia: jest.fn(),
	readAuditMedia: jest.fn(),
}));

const OWNER = "100000000000000001";
const LOG = "400000000000000009";
const CURRENT: AuditMediaResponse = { available: true, media: AUDIT_MEDIA_DEFAULTS, uploadMb: 10, hostAllows: true };

function state(overrides: Partial<AuditMediaPanelState> = {}): AuditMediaPanelState {
	return { ...CURRENT, logChannelId: LOG, ...overrides };
}

describe("the media copies panel", () => {
	it("says what is kept and where, and warns who will see it", () => {
		const panel = auditMediaPanel(state({ media: { ...AUDIT_MEDIA_DEFAULTS, enabled: true, maxMb: 50 } }), OWNER);
		const words = textOf(panel);

		expect(words).toContain("images, gifs and voice messages up to 10 MB are kept for 1 hour");
		expect(words).toContain(`<#${LOG}>`);
		expect(words).toContain("Everyone who can see the log channel will see re-posted copies");
		expect(buttonsOf(panel).find((item) => item.label === "Turn off")).toBeDefined();
	});

	/** Copies hang off the audit log, so without one nothing can be switched on or changed. */
	it("cannot be turned on without an audit log, or when the host has turned copies off", () => {
		const noLog = auditMediaPanel(state({ available: false }), OWNER);
		const noHost = auditMediaPanel(state({ hostAllows: false }), OWNER);

		expect(textOf(noLog)).toContain("Turn audit logging on first");
		expect(buttonsOf(noLog).find((item) => item.label === "Turn on")?.disabled).toBe(true);
		expect(buttonsOf(noHost).find((item) => item.label === "Turn on")?.disabled).toBe(true);
		expect(textOf(noHost)).toContain("host has turned media copies off");
	});

	it("shows the channel list only when a mode needs one, and puts the presser last in every id", () => {
		const all = auditMediaPanel(state(), OWNER);
		const only = auditMediaPanel(state({ media: { ...AUDIT_MEDIA_DEFAULTS, channelMode: "only" } }), OWNER);

		expect(idsOf(all).some((id) => id.startsWith("auditmedia:channels"))).toBe(false);
		expect(idsOf(only).some((id) => id.startsWith("auditmedia:channels"))).toBe(true);
		expect(textOf(only)).toContain("Keep copies from");
		expect(idsOf(only).every((id) => !id.startsWith("auditmedia") || id.endsWith(`:${OWNER}`))).toBe(true);
	});

	it("names how long a copy is kept", () => {
		expect([15, 60, 360, 1_440].map(keepLabel)).toEqual(["15 minutes", "1 hour", "6 hours", "24 hours"]);
	});

	it("reads a pick as a change only when the panel offered it", () => {
		expect([
			pickedChange("kinds", ["image", "virus"]),
			pickedChange("kinds", ["virus"]),
			pickedChange("size", ["25"]),
			pickedChange("size", ["500"]),
			pickedChange("keep", ["360"]),
			pickedChange("keep", ["7"]),
			pickedChange("mode", ["except"]),
			pickedChange("mode", ["sometimes"]),
			pickedChange("channels", ["1", "2"]),
			pickedChange("other", []),
		]).toEqual([
			{ kinds: ["image"] },
			null,
			{ maxMb: 25 },
			null,
			{ keepMinutes: 360 },
			null,
			{ channelMode: "except" },
			null,
			{ channelIds: ["1", "2"] },
			null,
		]);
	});
});

function pressed(kind: "button" | "select", values: string[] = [], permissions = [PermissionFlagsBits.ManageGuild]) {
	return {
		guild: { id: "900000000000000001", members: { me: null }, channels: { cache: new Map() } },
		user: { id: OWNER },
		memberPermissions: new PermissionsBitField(permissions),
		inCachedGuild: () => true,
		isMessageComponent: () => true,
		isAnySelectMenu: () => kind === "select",
		isModalSubmit: () => false,
		values,
		update: jest.fn((_panel: unknown) => Promise.resolve()),
	};
}

const context = (action: string) => ({ client: { env: { DASHBOARD_ENABLED: false } } as never, action, args: [OWNER] });

describe("pressing the media copies panel", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		jest.mocked(readAuditMedia).mockResolvedValue(CURRENT);
		jest.mocked(getAuditLogConfig).mockResolvedValue({ channelId: LOG, enabledLogs: ["all"], routes: [] } as never);
	});

	it("refuses anybody without Manage Server, before anything changes", async () => {
		await expect(auditMedia.run(pressed("button", [], []) as never, context("toggle"))).rejects.toThrow(
			UserFacingError,
		);
		expect(applyAuditMedia).not.toHaveBeenCalled();
	});

	it("turns copies on from what is stored now, and saves each pick", async () => {
		await auditMedia.run(pressed("button") as never, context("toggle"));
		await auditMedia.run(pressed("select", ["1440"]) as never, context("keep"));

		expect(applyAuditMedia).toHaveBeenNthCalledWith(1, expect.anything(), "900000000000000001", {
			...AUDIT_MEDIA_DEFAULTS,
			enabled: true,
		});
		expect(applyAuditMedia).toHaveBeenNthCalledWith(2, expect.anything(), "900000000000000001", {
			...AUDIT_MEDIA_DEFAULTS,
			keepMinutes: 1_440,
		});
	});

	it("changes nothing on opening, without an audit log, or when the host turned copies off", async () => {
		await auditMedia.run(pressed("button") as never, context("open"));
		jest.mocked(readAuditMedia).mockResolvedValue({ ...CURRENT, available: false });
		await auditMedia.run(pressed("button") as never, context("toggle"));
		jest.mocked(readAuditMedia).mockResolvedValue({ ...CURRENT, hostAllows: false });
		await auditMedia.run(pressed("button") as never, context("toggle"));

		expect(applyAuditMedia).not.toHaveBeenCalled();
	});

	it("goes back to the audit log panel", async () => {
		const press = pressed("button");
		await auditMedia.run(press as never, context("back"));
		jest.mocked(getAuditLogConfig).mockResolvedValueOnce(null);
		await auditMedia.run(press as never, context("back"));

		expect(textOf(press.update.mock.calls[0]?.[0] as never)).toContain("Posting in <#");
		expect(textOf(press.update.mock.calls[1]?.[0] as never)).toContain("This is off. Choose a channel");
	});
});
