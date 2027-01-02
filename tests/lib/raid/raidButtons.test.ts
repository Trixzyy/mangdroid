import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import raidButton from "@buttons/raid";
import { UserFacingError } from "@core/errors";
import { getStaffSettings } from "@database/repositories/staffRepository";
import { applyRaidSettings, raidPanel, readRaidOverview } from "@lib/raid";
import { DEFAULT_RAID, type RaidOverview, DEFAULT_STAFF } from "@testify/shared";
import { buttonsOf, textOf } from "@tests/helpers/containers";

jest.mock("@database/repositories/staffRepository", () => ({ getStaffSettings: jest.fn(() => Promise.resolve(null)) }));
jest.mock("@database/repositories/staffRequestRepository", () => ({
	findSuspension: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@lib/settings/settingsReaders.util", () => ({ SETTING_READERS: {} }));
jest.mock("@lib/raid", () => ({
	...jest.requireActual<object>("@lib/raid"),
	applyRaidSettings: jest.fn(),
	readRaidOverview: jest.fn(),
}));
jest.mock("@lib/discord", () => ({
	...jest.requireActual<object>("@lib/discord"),
	pickedChannelId: jest.fn(() => Promise.resolve("400000000000000009")),
}));

const STAFF = new PermissionsBitField([PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ModerateMembers]);
const OWNER = "100000000000000001";
const CURRENT: RaidOverview = { ...DEFAULT_RAID, canSend: false, canHold: true, canPing: true };

function pressed(
	kind: "button" | "modal" | "channel" | "role",
	options: {
		permissions?: PermissionsBitField;
		typed?: Record<string, string>;
		values?: string[];
		roleIds?: string[];
	} = {},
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
		isChannelSelectMenu: () => kind === "channel",
		isRoleSelectMenu: () => kind === "role",
		isFromMessage: () => true,
		fields: { getTextInputValue: (id: string) => options.typed?.[id] ?? "" },
		update: jest.fn(() => Promise.resolve()),
		showModal: jest.fn(() => Promise.resolve()),
	};
}

const context = (action: string) => ({ client: { featuresOff: new Set() } as never, action, args: [OWNER] });

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(readRaidOverview).mockResolvedValue(CURRENT);
	jest
		.mocked(applyRaidSettings)
		.mockImplementation((_guild, patch) => Promise.resolve({ ...CURRENT, ...patch } as RaidOverview));
});

describe("the raid protection panel", () => {
	it("cannot be turned on with nothing to do, and says when a hold cannot happen", () => {
		expect(buttonsOf(raidPanel(CURRENT, OWNER)).find((button) => button.label === "Turn on")?.disabled).toBe(true);

		const unable = raidPanel({ ...CURRENT, minAccountAgeMinutes: 10080, canHold: false }, OWNER);
		expect(buttonsOf(unable).find((button) => button.label === "Turn on")?.disabled).toBe(false);
		expect(textOf(unable)).toContain("Moderate Members");
		expect(unable.allowedMentions).toEqual({ parse: [] });
	});

	/** A hold is a timeout, so somebody who could not `/mute` must not be able to set one up either. */
	it("refuses anybody without Moderate Members as well as Manage Server, before anything changes", async () => {
		const manager = new PermissionsBitField([PermissionFlagsBits.ManageGuild]);

		await expect(
			raidButton.run(pressed("button", { permissions: manager }) as never, context("toggle")),
		).rejects.toThrow(UserFacingError);
		expect(applyRaidSettings).not.toHaveBeenCalled();
	});

	it("takes a staff level in place of Moderate Members, but never in place of Manage Server", async () => {
		const STAFF = "300000000000000001";
		jest.mocked(getStaffSettings).mockResolvedValue({
			...DEFAULT_STAFF,
			enabled: true,
			levels: { ...DEFAULT_STAFF.levels, helper: [STAFF] },
		});
		const press = (held: bigint[]) =>
			raidButton.run(
				pressed("button", { permissions: new PermissionsBitField(held), roleIds: [STAFF] }) as never,
				context("toggle"),
			);

		await expect(press([])).rejects.toThrow(/Manage Server/);
		expect(applyRaidSettings).not.toHaveBeenCalled();
		await press([PermissionFlagsBits.ManageGuild]);
		expect(applyRaidSettings).toHaveBeenCalled();
		jest.mocked(getStaffSettings).mockResolvedValue(null);
	});

	it("saves a minimum age, a spike, a channel, a role, and clears both pickers", async () => {
		await raidButton.run(pressed("modal", { typed: { age: "7d" } }) as never, context("save-age"));
		expect(applyRaidSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			{ minAccountAgeMinutes: 10080 },
			OWNER,
			false,
		);
		await raidButton.run(pressed("modal", { typed: { age: "1h 30m" } }) as never, context("save-age"));
		expect(applyRaidSettings).toHaveBeenLastCalledWith(expect.anything(), { minAccountAgeMinutes: 90 }, OWNER, false);

		await raidButton.run(pressed("modal", { typed: { joins: "15", minutes: "2" } }) as never, context("save-spike"));
		expect(applyRaidSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			{ spikeJoins: 15, spikeMinutes: 2 },
			OWNER,
			false,
		);

		await raidButton.run(pressed("channel", { values: ["400000000000000009"] }) as never, context("channel"));
		expect(applyRaidSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			{ alertChannelId: "400000000000000009" },
			OWNER,
			false,
		);

		await raidButton.run(pressed("channel") as never, context("channel"));
		expect(applyRaidSettings).toHaveBeenLastCalledWith(expect.anything(), { alertChannelId: null }, OWNER, false);

		await raidButton.run(pressed("role", { values: ["300000000000000001"] }) as never, context("role"));
		expect(applyRaidSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			{ pingRoleId: "300000000000000001" },
			OWNER,
			false,
		);

		const pings = new PermissionsBitField([STAFF, PermissionFlagsBits.MentionEveryone]);
		await raidButton.run(
			pressed("role", { values: ["300000000000000001"], permissions: pings }) as never,
			context("role"),
		);
		expect(applyRaidSettings).toHaveBeenLastCalledWith(
			expect.anything(),
			{ pingRoleId: "300000000000000001" },
			OWNER,
			true,
		);

		await raidButton.run(pressed("role") as never, context("role"));
		expect(applyRaidSettings).toHaveBeenLastCalledWith(expect.anything(), { pingRoleId: null }, OWNER, false);
	});

	it("refuses a minimum age past Discord's longest timeout and a spike out of range", async () => {
		await expect(
			raidButton.run(pressed("modal", { typed: { age: "29d" } }) as never, context("save-age")),
		).rejects.toThrow(/28d/);
		await expect(
			raidButton.run(pressed("modal", { typed: { joins: "1", minutes: "2" } }) as never, context("save-spike")),
		).rejects.toThrow(UserFacingError);
		expect(applyRaidSettings).not.toHaveBeenCalled();
	});
});
