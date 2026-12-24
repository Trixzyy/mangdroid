import { type APIEmbed } from "discord.js";
import minecraft from "@commands/community/subcommands/minecraft.command";
import { fetchJson } from "@lib/infra";
import { createMockClient, createMockInteraction } from "@tests/helpers/mocks";

jest.mock("@lib/infra", () => ({ ...jest.requireActual<object>("@lib/infra"), fetchJson: jest.fn() }));

async function lookUp(status: object): Promise<APIEmbed> {
	jest.mocked(fetchJson).mockResolvedValueOnce(status);
	const interaction = createMockInteraction({ options: { address: "play.example.net" } });
	await minecraft.run?.(interaction, createMockClient());

	const [options] = jest.mocked(interaction.reply).mock.calls[0] as unknown as [{ embeds: { toJSON(): APIEmbed }[] }];
	return options.embeds[0]!.toJSON();
}

/** The server's owner writes its message of the day, its name and its version, and none of them is the bot's to vouch for. */
describe("/minecraft", () => {
	it("answers for a server with an empty message of the day and no name", async () => {
		const shown = await lookUp({ online: true, hostname: "", version: "", motd: { clean: [] } });

		expect(shown.description).toContain("players online");
		expect(shown.description).toContain("**Address** play.example.net:25565");
		expect(shown.description).not.toMatch(/Version|Unknown|>/);
	});

	it("shows a link in the message of the day as text", async () => {
		const shown = await lookUp({ online: true, motd: { clean: ["[Claim your reward](https://phish.example)"] } });

		expect(shown.description).toContain("> \\[Claim your reward](https://phish.example)");
	});
});
