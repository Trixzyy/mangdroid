import { expireNextRequest, type StaffRequest } from "@database/repositories/staffRequestRepository";
import { expireStaffRequests } from "@jobs/staffRequests.util";
import { countStrike } from "@lib/staff";
import { createMockClient, mockCollection } from "@tests/helpers/mocks";

jest.mock("@database/repositories/staffRequestRepository", () => ({ expireNextRequest: jest.fn() }));
jest.mock("@lib/staff", () => ({
	...jest.requireActual<object>("@lib/staff"),
	countStrike: jest.fn(() => Promise.resolve(false)),
}));

const GUILD = "900000000000000001";
const CHANNEL = "200000000000000001";

const request: StaffRequest = {
	id: "64b000000000000000000001",
	guildId: GUILD,
	requesterId: "100000000000000003",
	requesterName: "rook",
	level: null,
	action: "kick",
	command: "kick",
	subcommand: null,
	args: {},
	summary: "/kick",
	status: "expired",
	decidedBy: null,
	decidedByName: null,
	channelId: CHANNEL,
	messageId: "500000000000000001",
	expiresAt: new Date(),
	createdAt: new Date(),
};

describe("expiring approval requests", () => {
	/** An unanswered request counts against its requester like a refusal, or ignoring them would be a way round it. */
	it("marks each overdue request on its post and counts it against whoever made it, until none are left", async () => {
		const edit = jest.fn(() => Promise.resolve());
		const guild = {
			id: GUILD,
			channels: { cache: mockCollection([[CHANNEL, { isTextBased: () => true, messages: { edit } }]]) },
		};
		jest
			.mocked(expireNextRequest)
			.mockResolvedValueOnce(request)
			.mockResolvedValueOnce(request)
			.mockResolvedValue(null);

		await expireStaffRequests(createMockClient({ guilds: { cache: mockCollection([[GUILD, guild]]) } as never }));

		expect(edit).toHaveBeenCalledTimes(2);
		expect(edit).toHaveBeenCalledWith(request.messageId, expect.objectContaining({ allowedMentions: { parse: [] } }));
		expect(countStrike).toHaveBeenCalledTimes(2);
	});
});
