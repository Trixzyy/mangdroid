import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import modmail from "@buttons/modmail";
import { getStaffSettings } from "@database/repositories/staffRepository";
import { findSuspension } from "@database/repositories/staffRequestRepository";
import { closeModmail } from "@lib/modmail";
import { DEFAULT_STAFF } from "@testify/shared";
import { mockCollection } from "@tests/helpers/mocks";

jest.mock("@database/repositories/staffRepository", () => ({ getStaffSettings: jest.fn() }));
jest.mock("@database/repositories/staffRequestRepository", () => ({
	findSuspension: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@lib/modmail", () => ({
	...jest.requireActual<object>("@lib/modmail"),
	closeModmail: jest.fn(() => Promise.resolve(null)),
}));

const HELPERS = "300000000000000001";
const MODERATORS = "300000000000000002";

async function close(roleIds: string[], holds: bigint[] = []): Promise<void> {
	const guild = { id: "900000000000000001", ownerId: "100000000000000009" };
	const permissions = new PermissionsBitField(holds);
	const user = { id: "100000000000000003", username: "rook" };
	const roles = { cache: mockCollection(roleIds.map((id) => [id, { id }])) };
	const interaction = {
		guild,
		user,
		member: { id: user.id, guild, permissions, roles },
		memberPermissions: permissions,
		inCachedGuild: () => true,
		isButton: () => true,
		deferUpdate: jest.fn(() => Promise.resolve()),
		followUp: jest.fn(() => Promise.resolve()),
	};
	const context = { client: { featuresOff: new Set() }, action: "close", args: ["c".repeat(24)] };
	await modmail.run(interaction as never, context as never);
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getStaffSettings).mockResolvedValue({
		...DEFAULT_STAFF,
		enabled: true,
		levels: { ...DEFAULT_STAFF.levels, helper: [HELPERS], moderator: [MODERATORS] },
	});
});

describe("closing mod mail from its thread", () => {
	it("takes a staff level that may manage messages, or the permission itself", async () => {
		await close([MODERATORS]);
		await close([], [PermissionFlagsBits.ManageMessages]);

		expect(closeModmail).toHaveBeenCalledTimes(2);
	});

	it("refuses a level below it, and somebody suspended", async () => {
		await expect(close([HELPERS])).rejects.toThrow(/can manage messages/);
		jest.mocked(findSuspension).mockResolvedValueOnce({ userId: "100000000000000003" } as never);
		await expect(close([MODERATORS])).rejects.toThrow(/suspended/i);

		expect(closeModmail).not.toHaveBeenCalled();
	});
});
