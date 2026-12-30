import { MessageFlags } from "discord.js";
import { describeWithMongo } from "../helpers/mongo";
import panel from "@buttons/economyStats";
import beg from "@commands/economy/beg.command";
import work from "@commands/economy/work.command";
import { setDisabled } from "@database/repositories/commandToggleRepository";
import { findAccount } from "@database/repositories/economyRepository";
import { createMockClient, createMockGuild, createMockUser, GUILD_ID, USER_ID } from "@tests/helpers/mocks";

describeWithMongo("a button on /economy today", () => {
	const client = createMockClient({ commands: new Map([work, beg].map((one) => [one.name, one])) as never });

	async function press(action: string, ...args: string[]) {
		const interaction = {
			id: "1",
			user: createMockUser(),
			member: null,
			memberPermissions: null,
			guild: createMockGuild(),
			guildId: GUILD_ID,
			channel: null,
			channelId: "3",
			client,
			locale: "en-GB",
			message: { id: "panel" },
			isButton: () => true,
			update: jest.fn(),
			deferUpdate: jest.fn(),
			followUp: jest.fn((_options: { flags: number; embeds: { data: { description?: string } }[] }) =>
				Promise.resolve({ id: "answer" }),
			),
			editReply: jest.fn(),
		};
		await panel.run(interaction as never, { client, action, args: [...args, USER_ID] });
		return interaction;
	}

	it("runs the command, answers privately and redraws the panel it sits on", async () => {
		const pressed = await press("run", "work");
		expect((await findAccount(GUILD_ID, USER_ID))?.worked).toBe(1);
		expect(pressed.followUp).toHaveBeenCalledTimes(1);
		const [answer] = pressed.followUp.mock.calls[0]!;
		expect(answer.flags & MessageFlags.Ephemeral).toBeTruthy();
		expect(answer.embeds[0]?.data.description).toContain("You earned");
		expect(pressed.editReply).toHaveBeenCalledTimes(1);
		expect(pressed.editReply.mock.calls[0]).not.toEqual([expect.objectContaining({ message: "answer" })]);
	});

	it("is told to wait by an old panel, as the command would, and is paid once", async () => {
		await press("run", "work");
		const again = await press("run", "work");
		expect(again.followUp.mock.calls[0]![0].embeds[0]?.data.description).toContain("still tired");
		expect((await findAccount(GUILD_ID, USER_ID))?.worked).toBe(1);
	});

	it("runs nothing the server switched off, nor a command the panel has no button for", async () => {
		await setDisabled(GUILD_ID, ["work"], null);
		const refused = await press("run", "work");
		expect(refused.followUp).toHaveBeenCalledTimes(1);
		expect(await findAccount(GUILD_ID, USER_ID)).toBeNull();
		await press("run", "rob");
		await press("run", "constructor");
		expect(await findAccount(GUILD_ID, USER_ID)).toBeNull();
	});

	it("opens today from a cooldowns button on an older message", async () => {
		expect((await press("cooldowns")).update).toHaveBeenCalledTimes(1);
	});
});
