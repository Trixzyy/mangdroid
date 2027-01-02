import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import helpCommand from "@commands/info/help.command";
import roleInfo from "@commands/info/roleInfo.command";
import { defineCommand } from "@core/command";
import { textOf } from "@tests/helpers/containers";
import { createMockClient, createMockGuild, createMockInteraction, createMockRole } from "@tests/helpers/mocks";

jest.mock("@database/repositories/prefixRepository", () => ({ getPrefix: () => Promise.resolve("!") }));

/** The bot meets members as they speak, so the role's own list said 0 for a role a whole server held. */
it("/role-info counts everybody holding the role, not only the members the bot has met", async () => {
	const role = createMockRole({
		id: "9",
		colors: { primaryColor: 0 } as never,
		createdAt: new Date(),
		permissions: new PermissionsBitField(PermissionFlagsBits.ManageGuildExpressions),
	});
	const fetchMemberCounts = () => Promise.resolve(new Collection([["9", 1_234]]));
	const guild = createMockGuild({ roles: { cache: new Collection([["9", role]]), fetchMemberCounts } } as never);
	const interaction = createMockInteraction({ options: { role }, overrides: { guild } });

	await roleInfo.run?.(interaction, createMockClient());

	expect(textOf(interaction.sent[0] as never)).toContain("**1,234** members have");
});

/** The help centre leaves the bot owner's commands out, and typing one's name showed it to anybody. */
it("/help names an owner's command only to an owner", async () => {
	const secret = defineCommand({ name: "secret", description: "d", category: "owner", run: jest.fn() });
	const client = createMockClient({ commands: new Collection([["secret", secret]]) });
	const interaction = createMockInteraction({ options: { query: "secret" } });
	const respond = jest.fn(() => Promise.resolve());

	await expect(helpCommand.run?.(interaction, client)).rejects.toThrow(/Nothing matches/);
	await helpCommand.autocomplete?.({ options: { getFocused: () => "sec" }, respond } as never, client);

	expect(respond).toHaveBeenCalledWith([]);
});
