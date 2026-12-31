import rob from "@buttons/rob";
import { checkOpenControl } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { robMember, takeRevenge } from "@lib/economy/robberyActions.util";

jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@lib/economy/robberyActions.util", () => ({
	...jest.requireActual<object>("@lib/economy/robberyActions.util"),
	robMember: jest.fn(() => Promise.resolve({ embeds: ["robbed"] })),
	takeRevenge: jest.fn(() => Promise.resolve({ embeds: ["back"] })),
}));

const GUILD = "900000000000000001";
const ME = "100000000000000001";
const OTHER = "100000000000000002";
const client = { users: { fetch: jest.fn((id: string) => Promise.resolve({ id })) } } as never;

function press(action: string, args: string[]) {
	const interaction = {
		user: { id: ME },
		guildId: GUILD,
		isButton: () => true,
		deferUpdate: jest.fn(() => Promise.resolve()),
		followUp: jest.fn(() => Promise.resolve()),
		deleteReply: jest.fn(() => Promise.resolve()),
		editReply: jest.fn(() => Promise.resolve()),
	};
	return { interaction, run: rob.run(interaction as never, { client, action, args }) };
}

beforeEach(() => jest.clearAllMocks());

describe("the robbery's buttons", () => {
	it("belong to one member each", () => {
		expect(rob.ownerOnly).toBe(true);
	});

	/** An edit pings nobody, so whoever was robbed would never hear of it. */
	it("answers a choice with a new message and takes the choice away", async () => {
		const { interaction, run } = press("big", [OTHER, ME]);
		await run;
		expect(robMember).toHaveBeenCalledWith({ guildId: GUILD, robber: { id: ME }, target: { id: OTHER } }, "big");
		expect(interaction.followUp).toHaveBeenCalledWith({ embeds: ["robbed"] });
		expect(interaction.deleteReply).toHaveBeenCalled();
	});

	it("goes after the robber for what was stolen, on the robbery's own message", async () => {
		const { interaction, run } = press("back", [OTHER, "1500", "abcd1234", ME]);
		await run;
		expect(takeRevenge).toHaveBeenCalledWith({
			guildId: GUILD,
			victim: { id: ME },
			robber: { id: OTHER },
			stolen: 1500,
			id: "abcd1234",
		});
		expect(interaction.editReply).toHaveBeenCalledWith({ embeds: ["back"] });
		expect(interaction.followUp).not.toHaveBeenCalled();
	});

	it("does nothing for a press the gate refuses, or one it cannot read", async () => {
		jest.mocked(checkOpenControl).mockResolvedValueOnce({ key: "paused" } as never);
		await expect(press("quick", [OTHER, ME]).run).rejects.toThrow(UserFacingError);
		await expect(press("quick", []).run).rejects.toThrow("over");
		await expect(press("back", [OTHER, "x", "id", ME]).run).rejects.toThrow("over");
		await press("nonsense", [OTHER, ME]).run;
		expect(robMember).not.toHaveBeenCalled();
	});
});
