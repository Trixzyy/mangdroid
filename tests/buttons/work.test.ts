import work from "@buttons/work";
import { answerTask } from "@lib/economy";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@lib/economy", () => ({
	...jest.requireActual<object>("@lib/economy"),
	answerTask: jest.fn(() => Promise.resolve("You got it.")),
}));

const line = (customId: string): object => ({ components: [{ customId }] });

it("answers in the same card, and takes away only the task's own buttons", async () => {
	const interaction = {
		guild: { id: "1" },
		user: { id: "2" },
		isButton: () => true,
		message: {
			embeds: [{ toJSON: () => ({}), description: "You earned 5.\n\n### On this shift\nWhich?" }],
			components: [line("work:do:abc:0:2"), line("repair:open:2")],
		},
		update: jest.fn(),
	};

	await work.run(interaction as never, { client: createMockClient(), action: "do", args: ["abc", "0", "2"] });

	expect(answerTask).toHaveBeenCalledWith("1", "2", "abc", 0, expect.any(Function));
	const [{ embeds, components }] = interaction.update.mock.calls[0] as [
		{ embeds: { data: { description: string } }[]; components: unknown[] },
	];
	expect(embeds).toHaveLength(1);
	expect(embeds[0]?.data.description).toMatch(/^You earned 5\.\n\n### [^\n]*On this shift\nYou got it\.$/);
	expect(components).toEqual([line("repair:open:2")]);
});
