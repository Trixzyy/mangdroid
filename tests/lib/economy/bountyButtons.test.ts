import { MessageFlags } from "discord.js";
import bounty from "@buttons/bounty";
import { checkOpenControl } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { getTuning } from "@database/repositories/tuningRepository";
import { callOffRaid, joinRaidAs, lockRaid, playRaid, redrawRaid, startRaid } from "@lib/economy/bountyActions.util";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ robbing: true, bounties: true })),
}));
jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@lib/economy/bountyActions.util", () => ({
	...jest.requireActual<object>("@lib/economy/bountyActions.util"),
	callOffRaid: jest.fn(() => Promise.resolve(true)),
	joinRaidAs: jest.fn(),
	lockRaid: jest.fn(() => Promise.resolve(true)),
	playRaid: jest.fn(() => Promise.resolve()),
	redrawRaid: jest.fn(() => Promise.resolve()),
	startRaid: jest.fn(() => Promise.resolve()),
}));

const GUILD = "900000000000000001";
const TARGET = "100000000000000009";
const LEADER = "100000000000000001";
const OTHER = "100000000000000002";
const client = {} as never;

function press(userId: string, action: string, args: string[]) {
	const interaction = {
		user: { id: userId },
		channelId: "400000000000000001",
		isButton: () => true,
		deferUpdate: jest.fn(() => Promise.resolve()),
		followUp: jest.fn(() => Promise.resolve()),
		deleteReply: jest.fn(() => Promise.resolve()),
	};
	return { interaction, run: bounty.run(interaction as never, { client, action, args }) };
}

beforeEach(() => {
	jest.clearAllMocks();
});

describe("the raid's buttons", () => {
	it("lets only the target use a Vault Lock", async () => {
		await expect(press(OTHER, "lock", [GUILD, TARGET]).run).rejects.toThrow("Only the member being raided");
		expect(lockRaid).not.toHaveBeenCalled();

		await press(TARGET, "lock", [GUILD, TARGET]).run;
		expect(lockRaid).toHaveBeenCalledWith(client, GUILD, TARGET);
	});

	it("lets only the leader start or call off the raid", async () => {
		await expect(press(OTHER, "start", [GUILD, TARGET, LEADER]).run).rejects.toThrow(UserFacingError);
		await press(LEADER, "start", [GUILD, TARGET, LEADER]).run;
		await press(LEADER, "calloff", [GUILD, TARGET, LEADER]).run;

		expect(playRaid).toHaveBeenCalledWith(client, GUILD, TARGET);
		expect(callOffRaid).toHaveBeenCalledWith(client, GUILD, TARGET, "Whoever led it called it off.");
	});

	it("opens a raid led by whoever presses the Wanted post, unless bounties were switched off", async () => {
		const { interaction, run } = press(OTHER, "open", [GUILD, TARGET]);
		await run;
		expect(interaction.deleteReply).toHaveBeenCalled();
		expect(startRaid).toHaveBeenCalledWith(
			client,
			{ guildId: GUILD, channelId: "400000000000000001", leaderId: OTHER, targetId: TARGET },
			expect.any(Function),
		);

		jest.mocked(getTuning).mockResolvedValueOnce({ robbing: true, bounties: false } as never);
		await expect(press(OTHER, "open", [GUILD, TARGET]).run).rejects.toThrow("Bounties are turned off");
		expect(startRaid).toHaveBeenCalledTimes(1);
	});

	it("tells a raider privately they are in, and redraws the crew", async () => {
		jest.mocked(joinRaidAs).mockResolvedValue({ kind: "joined", stake: 1200 });
		const { interaction, run } = press(OTHER, "join", [GUILD, TARGET]);
		await run;

		expect(interaction.followUp).toHaveBeenCalledWith(
			expect.objectContaining({ flags: MessageFlags.Ephemeral, content: expect.stringContaining("1,200") as never }),
		);
		expect(redrawRaid).toHaveBeenCalledWith(client, GUILD, TARGET);
	});

	it("refuses a join that did not get in, and one after bounties were switched off", async () => {
		jest.mocked(joinRaidAs).mockResolvedValue({ kind: "poster" });
		await expect(press(OTHER, "join", [GUILD, TARGET]).run).rejects.toThrow("you cannot raid them");

		jest.mocked(getTuning).mockResolvedValueOnce({ robbing: false, bounties: true } as never);
		await expect(press(OTHER, "join", [GUILD, TARGET]).run).rejects.toThrow("Robbing is turned off");
		expect(redrawRaid).not.toHaveBeenCalled();
	});

	it("refuses a press the open-control gate refuses, and one with no raid", async () => {
		jest.mocked(checkOpenControl).mockResolvedValueOnce({ key: "paused" } as never);
		await expect(press(OTHER, "join", [GUILD, TARGET]).run).rejects.toThrow(UserFacingError);
		await expect(press(OTHER, "join", []).run).rejects.toThrow("already finished");
	});
});
