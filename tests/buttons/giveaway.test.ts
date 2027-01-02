import { MessageFlags, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import giveaway from "@buttons/giveaway";
import giveawayEdit from "@buttons/giveawayEdit";
import {
	changeGiveaway,
	enterGiveaway,
	extendGiveaway,
	giveawayPanel,
	leaveGiveaway,
	requireGiveaway,
} from "@lib/giveaways";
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
	unavailableKinds: jest.fn(() => Promise.resolve([])),
	requireGiveaway: jest.fn(),
	giveawayPanel: jest.fn(() => Promise.resolve({ components: [] })),
}));

const ID = "a".repeat(24);
const question = { kind: "question" as const, question: "Code word?", answers: ["mango"] };
const level = { kind: "level" as const, count: 5 };
const stored = {
	id: ID,
	prize: "Nitro",
	winnerCount: 1,
	endAt: new Date(),
	hostedBy: null,
	status: "running",
	requirements: [level, question],
	anyRequirement: false,
} as never;

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(requireGiveaway).mockResolvedValue(stored);
});

const press = (permissions: bigint[] = []) => ({
	guild: { id: "900000000000000001" },
	user: { id: USER_ID },
	locale: "en-GB",
	memberPermissions: new PermissionsBitField(permissions),
	inCachedGuild: () => true,
	member: { id: USER_ID },
	isButton: () => true,
	isStringSelectMenu: () => false,
	isRoleSelectMenu: () => false,
	isModalSubmit: () => false,
	reply: jest.fn(() => Promise.resolve()),
	update: jest.fn(() => Promise.resolve()),
	deferUpdate: jest.fn(() => Promise.resolve()),
	editReply: jest.fn(() => Promise.resolve()),
	showModal: jest.fn(() => Promise.resolve()),
});

const submit = (fields: Record<string, string>, permissions: bigint[] = []) => ({
	...press(permissions),
	isButton: () => false,
	isModalSubmit: () => true,
	isFromMessage: () => true,
	fields: { getTextInputValue: (name: string) => fields[name] ?? "" },
});

const pick = (values: string[], kind: "string" | "role") => ({
	...press([PermissionFlagsBits.ManageGuild]),
	isButton: () => false,
	isStringSelectMenu: () => kind === "string",
	isRoleSelectMenu: () => kind === "role",
	values,
});

const context = (action: string, args: string[] = [ID]) => ({ client: createMockClient(), action, args });

describe("the button on the post", () => {
	it("tells whoever pressed that they are in, where only they can see it, and never touches the post", async () => {
		jest.mocked(enterGiveaway).mockResolvedValue({ kind: "entered", giveaway: stored, held: null });
		const interaction = press();

		await giveaway.run(interaction as never, context("enter"));

		expect(interaction.reply).toHaveBeenCalledWith(
			expect.objectContaining({ flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral }),
		);
		expect(interaction.update).not.toHaveBeenCalled();
	});

	it("changes that private answer when they leave or come back", async () => {
		jest.mocked(leaveGiveaway).mockResolvedValue({ outcome: { kind: "left", giveaway: stored }, reactionStays: false });
		jest.mocked(enterGiveaway).mockResolvedValue({ kind: "entered", giveaway: stored, held: null });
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

describe("a giveaway that asks for something", () => {
	it("asks the question, and enters with what was typed", async () => {
		jest.mocked(enterGiveaway).mockResolvedValueOnce({ kind: "ask", giveaway: stored, question });
		const pressed = press();
		await giveaway.run(pressed as never, context("enter"));
		expect(JSON.stringify(pressed.showModal.mock.calls)).toContain("Code word?");
		expect(pressed.reply).not.toHaveBeenCalled();

		jest.mocked(enterGiveaway).mockResolvedValueOnce({ kind: "entered", giveaway: stored, held: null });
		const answered = submit({ answer: "mango" });
		await giveaway.run(answered as never, context("answer"));
		expect(jest.mocked(enterGiveaway).mock.lastCall?.[4]).toMatchObject({ answer: "mango" });
		// The form was opened from the giveaway's own post, which is everybody's.
		expect(answered.update).not.toHaveBeenCalled();
		expect(answered.reply).toHaveBeenCalledTimes(1);
	});

	it("refuses a wrong answer", async () => {
		jest.mocked(enterGiveaway).mockResolvedValue({ kind: "wrong" });

		await expect(giveaway.run(submit({ answer: "pear" }) as never, context("answer"))).rejects.toThrow(
			/not the answer/,
		);
	});

	it("says to wait, not that an answer was wrong, when nothing was typed yet", async () => {
		jest.mocked(enterGiveaway).mockResolvedValue({ kind: "wait" });

		await expect(giveaway.run(press() as never, context("enter"))).rejects.toThrow(/Wait half a minute/);
	});

	it("says what is missing where only they can see it", async () => {
		const progress = [{ requirement: level, met: false, have: 2 }];
		jest.mocked(enterGiveaway).mockResolvedValue({ kind: "short", giveaway: stored, progress });
		const interaction = press();

		await giveaway.run(interaction as never, context("enter"));

		expect(interaction.reply).toHaveBeenCalledWith(
			expect.objectContaining({ flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral }),
		);
		expect(JSON.stringify(interaction.reply.mock.calls)).toContain("you are at 2");
	});
});

describe("choosing who can enter", () => {
	const staff = [PermissionFlagsBits.ManageGuild];
	const saved = () => jest.mocked(changeGiveaway).mock.lastCall?.[3];

	it("opens a form for a kind with a number, and saves it beside the ones already there", async () => {
		const picked = { ...pick(["messages"], "string"), showModal: jest.fn(() => Promise.resolve()) };
		await giveawayEdit.run(picked as never, context("need-pick", [ID, USER_ID]));
		expect(picked.showModal).toHaveBeenCalledTimes(1);
		expect(changeGiveaway).not.toHaveBeenCalled();

		const form = submit({ count: "40", days: "14" }, staff);
		await giveawayEdit.run(form as never, context("need-save", [ID, "messages", USER_ID]));
		expect(saved()).toEqual({ requirements: [level, { kind: "messages", count: 40, days: 14 }, question] });
	});

	it("saves a kind with nothing to fill in at once, and takes one off again", async () => {
		await giveawayEdit.run(pick(["booster"], "string") as never, context("need-pick", [ID, USER_ID]));
		expect(saved()).toEqual({ requirements: [level, { kind: "booster" }, question] });

		await giveawayEdit.run(pick(["level"], "string") as never, context("need-drop", [ID, USER_ID]));
		expect(saved()).toEqual({ requirements: [question] });
	});

	it("stops asking for a role once the last one is taken out", async () => {
		const role = "300000000000000001";
		await giveawayEdit.run(pick([role], "role") as never, context("need-roles", [ID, "roles", USER_ID]));
		expect(saved()).toEqual({ requirements: [level, { kind: "roles", roleIds: [role], all: false }, question] });

		await giveawayEdit.run(pick([], "role") as never, context("need-roles", [ID, "roles", USER_ID]));
		expect(saved()).toEqual({ requirements: [level, question] });
	});

	it("switches between any one and all", async () => {
		await giveawayEdit.run(press(staff) as never, context("needs-any", [ID, USER_ID]));
		expect(saved()).toEqual({ anyRequirement: true });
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
