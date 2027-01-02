import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import appeal from "@buttons/appeal";
import { checkOpenControl } from "@core/checks";
import { getStaffSettings } from "@database/repositories/staffRepository";
import { findSuspension } from "@database/repositories/staffRequestRepository";
import { decideOnAppeal } from "@lib/appeals";
import { DEFAULT_STAFF } from "@testify/shared";
import { mockCollection } from "@tests/helpers/mocks";

jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/staffRepository", () => ({ getStaffSettings: jest.fn() }));
jest.mock("@database/repositories/staffRequestRepository", () => ({ findSuspension: jest.fn() }));
jest.mock("@lib/appeals", () => ({
	...jest.requireActual<object>("@lib/appeals"),
	decideOnAppeal: jest.fn(() => Promise.resolve()),
}));

const GUILD = "900000000000000001";
const MODERATORS = "300000000000000002";
const SENIORS = "300000000000000003";
const ID = "64b000000000000000000001";

function pressed(roleIds: string[], permissions: bigint[] = [], submitted = false) {
	const guild = { id: GUILD, ownerId: "100000000000000009" };
	return {
		guild,
		user: { id: "100000000000000003", username: "rook" },
		member: {
			id: "100000000000000003",
			guild,
			permissions: new PermissionsBitField(permissions),
			roles: { cache: mockCollection(roleIds.map((id) => [id, { id }])) },
		},
		memberPermissions: new PermissionsBitField(permissions),
		inCachedGuild: () => true,
		isButton: () => !submitted,
		isModalSubmit: () => submitted,
		isFromMessage: () => submitted,
		fields: { getTextInputValue: () => "Spam is spam" },
		showModal: jest.fn(() => Promise.resolve()),
		deferUpdate: jest.fn(() => Promise.resolve()),
	};
}

const press = (interaction: ReturnType<typeof pressed>, off: string[] = []) =>
	appeal.run(
		interaction as never,
		{
			client: { featuresOff: new Set(off) },
			action: interaction.isModalSubmit() ? "refuse-save" : "refuse",
			args: [ID],
		} as never,
	);

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(checkOpenControl).mockResolvedValue(null);
	jest.mocked(findSuspension).mockResolvedValue(null);
	jest.mocked(getStaffSettings).mockResolvedValue({
		...DEFAULT_STAFF,
		enabled: true,
		levels: { ...DEFAULT_STAFF.levels, moderator: [MODERATORS], senior: [SENIORS] },
	});
});

describe("who may decide a ban appeal from its post", () => {
	/** With staff levels on, nobody holds Ban Members, so asking it alone left nobody who could answer. */
	it("lets a level that may unban decide without Ban Members", async () => {
		const button = pressed([SENIORS]);
		await press(button);
		expect(button.showModal).toHaveBeenCalled();

		await press(pressed([SENIORS], [], true));
		expect(decideOnAppeal).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ id: GUILD }),
			ID,
			{ status: "refused", reason: "Spam is spam" },
			expect.objectContaining({ username: "rook" }),
		);
	});

	it("follows the level the server chose for unbanning", async () => {
		await expect(press(pressed([MODERATORS]))).rejects.toThrow(/can unban/);

		jest.mocked(getStaffSettings).mockResolvedValue({
			...DEFAULT_STAFF,
			enabled: true,
			levels: { ...DEFAULT_STAFF.levels, moderator: [MODERATORS] },
			actions: { ...DEFAULT_STAFF.actions, unban: "moderator" },
		});
		const button = pressed([MODERATORS]);
		await press(button);
		expect(button.showModal).toHaveBeenCalled();
	});

	it("still takes Ban Members itself", async () => {
		const button = pressed([], [PermissionFlagsBits.BanMembers]);
		await press(button);
		expect(button.showModal).toHaveBeenCalled();
	});

	it("asks again when the form is sent, so a level lost meanwhile decides nothing", async () => {
		await expect(press(pressed([], [], true))).rejects.toThrow(/can unban/);
		expect(decideOnAppeal).not.toHaveBeenCalled();
	});

	it("counts no level while staff levels are off, for the server or the whole bot", async () => {
		await expect(press(pressed([SENIORS]), ["anti-nuke"])).rejects.toThrow(/can unban/);

		jest.mocked(getStaffSettings).mockResolvedValue({
			...DEFAULT_STAFF,
			levels: { ...DEFAULT_STAFF.levels, senior: [SENIORS] },
		});
		await expect(press(pressed([SENIORS]))).rejects.toThrow(/can unban/);
	});

	it("refuses somebody suspended, whichever way they could unban", async () => {
		jest.mocked(findSuspension).mockResolvedValue({ userId: "1" } as never);

		await expect(press(pressed([SENIORS]))).rejects.toThrow(/suspended/i);
		await expect(press(pressed([], [PermissionFlagsBits.BanMembers], true))).rejects.toThrow(/suspended/i);
		expect(decideOnAppeal).not.toHaveBeenCalled();
	});
});
