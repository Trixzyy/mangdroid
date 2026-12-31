import { MessageFlags, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import giveaway from "@buttons/giveaway";
import giveawayEdit from "@buttons/giveawayEdit";
import { changeGiveaway, enterGiveaway, extendGiveaway, giveawayPanel, leaveGiveaway } from "@lib/giveaways";
import { createMockClient, USER_ID } from "@tests/helpers/mocks";

jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@lib/giveaways", () => ({
	...jest.requireActual<object>("@lib/giveaways"),
	enterGiveaway: jest.fn(),
	leaveGiveaway: jest.fn(),
	changeGiveaway: jest.fn(),
	extendGiveaway: jest.fn(),
	requireGiveaway: jest.fn(() => Promise.resolve({ id: "a".repeat(24) })),
	giveawayPanel: jest.fn(() => Promise.resolve({ components: [] })),
}));

const ID = "a".repeat(24);
const stored = { id: ID, prize: "Nitro", winnerCount: 1, endAt: new Date(), hostedBy: null } as never;

const press = (permissions: bigint[] = []) => ({
	guild: { id: "900000000000000001" },
	user: { id: USER_ID },
	locale: "en-GB",
	memberPermissions: new PermissionsBitField(permissions),
	isButton: () => true,
	isModalSubmit: () => false,
	reply: jest.fn(() => Promise.resolve()),
	update: jest.fn(() => Promise.resolve()),
	deferUpdate: jest.fn(() => Promise.resolve()),
	editReply: jest.fn(() => Promise.resolve()),
});

const context = (action: string, args: string[] = [ID]) => ({ client: createMockClient(), action, args });

describe("the button on the post", () => {
	it("tells whoever pressed that they are in, where only they can see it, and never touches the post", async () => {
		jest.mocked(enterGiveaway).mockResolvedValue({ kind: "entered", giveaway: stored });
		const interaction = press();

		await giveaway.run(interaction as never, context("enter"));

		expect(interaction.reply).toHaveBeenCalledWith(
			expect.objectContaining({ flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral }),
		);
		expect(interaction.update).not.toHaveBeenCalled();
	});

	it("changes that private answer when they leave or come back", async () => {
		jest.mocked(leaveGiveaway).mockResolvedValue({ outcome: { kind: "left", giveaway: stored }, reactionStays: false });
		jest.mocked(enterGiveaway).mockResolvedValue({ kind: "entered", giveaway: stored });
		const interaction = press();

		await giveaway.run(interaction as never, context("leave"));
		await giveaway.run(interaction as never, context("rejoin"));

		expect(interaction.update).toHaveBeenCalledTimes(2);
		expect(interaction.reply).not.toHaveBeenCalled();
	});

	it("says it is over rather than that they are in, when it closed first", async () => {
		jest.mocked(enterGiveaway).mockResolvedValue({ kind: "closed" });

		await expect(giveaway.run(press() as never, context("enter"))).rejects.toThrow(/has ended/);
	});
});

describe("the staff panel", () => {
	/** The panel stays open after somebody loses the permission that opened it. */
	it("asks for Manage Server on every press", async () => {
		await expect(giveawayEdit.run(press() as never, context("shift", [ID, "60", USER_ID]))).rejects.toThrow(
			/Manage Server/,
		);
		expect(changeGiveaway).not.toHaveBeenCalled();
		expect(extendGiveaway).not.toHaveBeenCalled();
	});

	it("moves the end by the minutes on the button, and asks before anything final", async () => {
		const staff = [PermissionFlagsBits.ManageGuild];

		await giveawayEdit.run(press(staff) as never, context("shift", [ID, "60", USER_ID]));
		expect(extendGiveaway).toHaveBeenCalledWith(expect.anything(), expect.anything(), ID, 3_600_000);

		await giveawayEdit.run(press(staff) as never, context("delete", [ID, USER_ID]));
		expect(giveawayPanel).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), USER_ID, {
			note: undefined,
			confirming: "delete",
		});
	});
});
