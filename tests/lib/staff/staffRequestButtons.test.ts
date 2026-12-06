import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import staffRequest from "@buttons/staffRequest";
import { checkOpenControl } from "@core/checks";
import {
	decideStaffRequest,
	findStaffRequest,
	findSuspension,
	liftSuspension,
	type StaffRequest,
} from "@database/repositories/staffRequestRepository";
import { countStrike, readStaffSettings, runApprovedRequest, staffRequestPost, suspensionPost } from "@lib/staff";
import { DEFAULT_STAFF } from "@testify/shared";
import { textOf } from "@tests/helpers/containers";
import { mockCollection } from "@tests/helpers/mocks";

jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/staffRequestRepository", () => ({
	decideStaffRequest: jest.fn(),
	findStaffRequest: jest.fn(),
	findSuspension: jest.fn(),
	liftSuspension: jest.fn(() => Promise.resolve(true)),
}));
jest.mock("@lib/staff", () => ({
	...jest.requireActual<object>("@lib/staff"),
	countStrike: jest.fn(() => Promise.resolve(false)),
	readStaffSettings: jest.fn(),
	runApprovedRequest: jest.fn(() => Promise.resolve({ ok: true, lines: ["Banned kit"] })),
}));

const GUILD = "900000000000000001";
const SENIORS = "300000000000000003";
const ID = "64b000000000000000000001";
const REQUEST: StaffRequest = {
	id: ID,
	guildId: GUILD,
	requesterId: "100000000000000003",
	requesterName: "rook",
	level: "senior",
	action: "ban",
	command: "ban",
	subcommand: null,
	args: { user: "100000000000000002" },
	summary: "/ban\nuser: @kit (100000000000000002)",
	status: "pending",
	decidedBy: null,
	decidedByName: null,
	channelId: "200000000000000001",
	messageId: "500000000000000001",
	expiresAt: new Date(Date.now() + 60_000),
	createdAt: new Date(),
};

function pressed(userId: string, roleIds: string[], permissions: bigint[] = []) {
	const member = {
		id: userId,
		guild: { ownerId: "100000000000000009" },
		permissions: new PermissionsBitField(permissions),
		roles: { cache: mockCollection(roleIds.map((id) => [id, { id }])) },
	};
	return {
		guild: { id: GUILD, members: { fetch: jest.fn(() => Promise.resolve(member)) } },
		user: { id: userId, username: `user${userId.slice(-1)}` },
		memberPermissions: new PermissionsBitField(permissions),
		isButton: () => true,
		deferUpdate: jest.fn(() => Promise.resolve()),
		editReply: jest.fn(() => Promise.resolve()),
	};
}

const context = (action: string, ...args: string[]) => ({ client: {} as never, action, args });

beforeEach(() => {
	jest.mocked(checkOpenControl).mockResolvedValue(null);
	jest.mocked(findStaffRequest).mockResolvedValue(REQUEST);
	jest.mocked(readStaffSettings).mockResolvedValue({
		...DEFAULT_STAFF,
		enabled: true,
		levels: { ...DEFAULT_STAFF.levels, senior: [SENIORS] },
	});
});

describe("the buttons on an approval request", () => {
	/** Approving your own request would make the limit a formality. */
	it("refuses the requester and somebody below their level, and decides nothing", async () => {
		await expect(
			staffRequest.run(pressed(REQUEST.requesterId, [SENIORS]) as never, context("approve", ID)),
		).rejects.toThrow(/somebody else/i);
		await expect(staffRequest.run(pressed("100000000000000011", []) as never, context("approve", ID))).rejects.toThrow(
			/their level or above/,
		);
		expect(decideStaffRequest).not.toHaveBeenCalled();
	});

	it("runs an approved request and shows what it did, with no buttons left", async () => {
		jest.mocked(decideStaffRequest).mockResolvedValue({ ...REQUEST, status: "approved" });
		const press = pressed("100000000000000012", [SENIORS]);

		await staffRequest.run(press as never, context("approve", ID));

		expect(runApprovedRequest).toHaveBeenCalled();
		expect(press.editReply).toHaveBeenCalledWith(
			staffRequestPost(
				{ ...REQUEST, status: "approved" },
				{ kind: "approved", by: "user2", ok: true, lines: ["Banned kit"] },
			),
		);
	});

	it("counts a refusal against the requester and does not run it", async () => {
		jest.mocked(runApprovedRequest).mockClear();
		jest.mocked(decideStaffRequest).mockResolvedValue({ ...REQUEST, status: "denied" });

		await staffRequest.run(pressed("100000000000000012", [SENIORS]) as never, context("deny", ID));

		expect(countStrike).toHaveBeenCalled();
		expect(runApprovedRequest).not.toHaveBeenCalled();
	});

	it("says so when somebody else decided first", async () => {
		jest.mocked(decideStaffRequest).mockResolvedValue(null);
		await expect(
			staffRequest.run(pressed("100000000000000012", [SENIORS]) as never, context("approve", ID)),
		).rejects.toThrow(/a moment ago/);
	});

	it("lets only Administrator lift a suspension", async () => {
		const standing = { userId: REQUEST.requesterId, username: "rook", reason: "Too many.", createdAt: new Date() };
		jest.mocked(findSuspension).mockResolvedValue(standing);

		await expect(
			staffRequest.run(pressed("100000000000000012", [SENIORS]) as never, context("lift", REQUEST.requesterId)),
		).rejects.toThrow(/Administrator/);
		expect(liftSuspension).not.toHaveBeenCalled();

		const admin = pressed("100000000000000013", [], [PermissionFlagsBits.Administrator]);
		await staffRequest.run(admin as never, context("lift", REQUEST.requesterId));
		expect(admin.editReply).toHaveBeenCalledWith(suspensionPost(standing, { by: "user3" }));
	});
});

describe("the request post", () => {
	it("offers Approve and Refuse while it waits, pings nobody, and drops the buttons once decided", () => {
		const waiting = staffRequestPost(REQUEST, { kind: "pending" });
		expect(waiting.allowedMentions).toEqual({ parse: [] });
		expect(JSON.stringify(waiting.components)).toContain(`staffreq:approve:${ID}`);

		const expired = staffRequestPost(REQUEST, { kind: "expired" });
		expect(JSON.stringify(expired.components)).not.toContain("staffreq:");
		expect(textOf(expired.components[0] as never)).toContain("Expired");
	});
});
