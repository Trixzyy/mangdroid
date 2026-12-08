import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import antiNukeButton from "@buttons/antiNuke";
import staffButton from "@buttons/staff";
import { parseCustomId } from "@core/button";
import { UserFacingError } from "@core/errors";
import { antiNukePanel, applyAntiNukeSettings, readAntiNukeOverview, standDown, tierLine } from "@lib/antiNuke";
import { readStaffOverview } from "@lib/staff";
import { type AntiNukeOverview, DEFAULT_ANTI_NUKE, DEFAULT_STAFF } from "@testify/shared";
import { buttonsOf, idsOf, textOf } from "@tests/helpers/containers";

jest.mock("@lib/antiNuke", () => ({
	...jest.requireActual<object>("@lib/antiNuke"),
	applyAntiNukeSettings: jest.fn(),
	readAntiNukeOverview: jest.fn(),
	readAntiNukeHealth: jest.fn(() =>
		Promise.resolve({
			worst: "warn",
			checks: [{ key: "alerts", level: "warn", roleIds: [], permissions: [], hidden: [] }],
		}),
	),
	standDown: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@lib/staff", () => ({ ...jest.requireActual<object>("@lib/staff"), readStaffOverview: jest.fn() }));

const OWNER = "100000000000000001";
const FRIEND = "100000000000000002";
const MODS = "300000000000000002";
const ADMIN = new PermissionsBitField([PermissionFlagsBits.Administrator]);
const CURRENT: AntiNukeOverview = { ...DEFAULT_ANTI_NUKE, botMissing: [], incidents: [], alarmUntil: null };

function pressed(
	kind: "button" | "string" | "channel" | "mentionable",
	options: {
		permissions?: PermissionsBitField;
		values?: string[];
		users?: [string, { bot: boolean }][];
		roles?: string[];
	} = {},
) {
	return {
		guild: { id: "900000000000000001" },
		user: { id: OWNER },
		memberPermissions: options.permissions ?? ADMIN,
		values: options.values ?? [],
		users: new Collection(options.users ?? []),
		roles: new Collection((options.roles ?? []).map((id) => [id, { id }])),
		isButton: () => kind === "button",
		isStringSelectMenu: () => kind === "string",
		isChannelSelectMenu: () => kind === "channel",
		isMentionableSelectMenu: () => kind === "mentionable",
		isRoleSelectMenu: () => false,
		isModalSubmit: () => false,
		isFromMessage: () => true,
		update: jest.fn((_message: unknown) => Promise.resolve()),
	};
}

const context = (action: string) => ({ client: {} as never, action, args: [OWNER] });

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(readAntiNukeOverview).mockResolvedValue(CURRENT);
	jest
		.mocked(applyAntiNukeSettings)
		.mockImplementation((_guild, patch) => Promise.resolve({ ...CURRENT, ...patch } as AntiNukeOverview));
	jest.mocked(readStaffOverview).mockResolvedValue({ ...DEFAULT_STAFF, aboveBot: [], stillHolding: [], suspended: [] });
});

describe("the anti-nuke panel", () => {
	it("belongs to whoever opened it, pings nobody and says what is missing", () => {
		const panel = antiNukePanel({ ...CURRENT, botMissing: ["ViewAuditLog"], trustedRoleIds: [MODS] }, OWNER);
		for (const id of idsOf(panel)) expect(parseCustomId(id).args.at(-1)).toBe(OWNER);
		expect(panel.allowedMentions).toEqual({ parse: [] });
		expect(textOf(panel)).toContain("ViewAuditLog");
		expect(textOf(panel)).toContain(`<@&${MODS}>`);
		expect(tierLine("strict")).toContain("28 days");
	});

	/** Trusting somebody lets them tear the server down unchecked, so Manage Server alone is not enough. */
	it("refuses anybody without Administrator before anything changes", async () => {
		const manager = new PermissionsBitField([PermissionFlagsBits.ManageGuild]);
		await expect(
			antiNukeButton.run(pressed("button", { permissions: manager }) as never, context("toggle")),
		).rejects.toThrow(UserFacingError);
		expect(applyAntiNukeSettings).not.toHaveBeenCalled();
	});

	it("switches, sets the tier, the channel and the trusted list, leaving bots off it", async () => {
		await antiNukeButton.run(pressed("button") as never, context("toggle"));
		expect(applyAntiNukeSettings).toHaveBeenLastCalledWith(expect.anything(), { enabled: false }, OWNER);

		await antiNukeButton.run(pressed("button") as never, context("autoundo"));
		expect(applyAntiNukeSettings).toHaveBeenLastCalledWith(expect.anything(), { autoUndo: true }, OWNER);

		await antiNukeButton.run(pressed("string", { values: ["strict"] }) as never, context("tier"));
		expect(applyAntiNukeSettings).toHaveBeenLastCalledWith(expect.anything(), { tier: "strict" }, OWNER);

		await antiNukeButton.run(pressed("string", { values: ["nuclear"] }) as never, context("tier"));
		expect(applyAntiNukeSettings).toHaveBeenCalledTimes(3);

		await antiNukeButton.run(pressed("channel", { values: [] }) as never, context("channel"));
		expect(applyAntiNukeSettings).toHaveBeenLastCalledWith(expect.anything(), { alertChannelId: null }, OWNER);

		await antiNukeButton.run(
			pressed("mentionable", {
				users: [
					[FRIEND, { bot: false }],
					["100000000000000003", { bot: true }],
				],
				roles: [MODS],
			}) as never,
			context("trusted"),
		);
		expect(applyAntiNukeSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			{ trustedUserIds: [FRIEND], trustedRoleIds: [MODS] },
			OWNER,
		);
	});

	it("shows a raised alarm and stands it down from the panel", async () => {
		const raised = antiNukePanel({ ...CURRENT, alarmUntil: "2026-12-06T13:00:00.000Z" }, OWNER);
		expect(textOf(raised)).toContain("Server-wide alarm");
		expect(idsOf(raised).some((id) => id.includes(":calm:"))).toBe(true);
		expect(idsOf(antiNukePanel(CURRENT, OWNER)).some((id) => id.includes(":calm:"))).toBe(false);

		const interaction = pressed("button");
		await antiNukeButton.run(interaction as never, context("calm"));
		expect(standDown).toHaveBeenCalled();
		expect(applyAntiNukeSettings).not.toHaveBeenCalled();
	});

	it("is reached from the staff panel and leads back to it", async () => {
		const fromStaff = pressed("button");
		await staffButton.run(fromStaff as never, context("antinuke"));
		expect(textOf(fromStaff.update.mock.calls[0]?.[0] as never)).toContain("Anti-nuke");

		const back = pressed("button");
		await antiNukeButton.run(back as never, context("back"));
		expect(buttonsOf(back.update.mock.calls[0]?.[0] as never).some((button) => button.label === "Anti-nuke")).toBe(
			true,
		);
	});

	it("opens the health check and returns to the settings", async () => {
		const health = pressed("button");
		await antiNukeButton.run(health as never, context("health"));
		expect(textOf(health.update.mock.calls[0]?.[0] as never)).toContain("only reach the owner");

		const settings = pressed("button");
		await antiNukeButton.run(settings as never, context("settings"));
		expect(
			buttonsOf(settings.update.mock.calls[0]?.[0] as never).some((button) => button.label === "Health check"),
		).toBe(true);
	});
});
