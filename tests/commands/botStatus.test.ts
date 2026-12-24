import bot, { statusCard } from "@commands/info/bot.command";
import { createMockClient, createMockInteraction } from "@tests/helpers/mocks";

const NOW = Date.UTC(2026, 11, 18, 12, 0, 0);

describe("/bot status", () => {
	it("reads latency and both uptimes from the running client", () => {
		const client = createMockClient({ ws: { ping: 87.4 }, uptime: 90_000, startedAt: NOW - 3_600_000 } as never);

		const lines = JSON.stringify(statusCard(client, 123, NOW));

		expect(lines).toContain("**Answered in 123ms**");
		expect(lines).toContain("**Connection to Discord** 87ms");
		expect(lines).toMatch(/\*\*Up for\*\* 1 hour/);
		expect(lines).toMatch(/\*\*Connected for\*\* 1 minute/);
	});

	/** discord.js reports -1 before the first heartbeat, and /ping used to print that as 0ms. */
	it("says a figure was not measured rather than inventing one", () => {
		const client = createMockClient({ ws: { ping: -1 }, uptime: null } as never);

		const lines = JSON.stringify(statusCard(client, 5, NOW));

		expect(lines).toContain("**Connection to Discord** Not measured yet");
		expect(lines).toContain("Not connected to Discord right now.");
	});

	it("measures the round trip by answering first, then edits the answer with the figures", async () => {
		const interaction = createMockInteraction({ subcommand: "status" });
		const status = bot.subcommands?.find((sub) => sub.name === "status");

		await status?.run(interaction, createMockClient());

		expect(interaction.reply).toHaveBeenCalled();
		const edited = JSON.stringify(jest.mocked(interaction.editReply).mock.calls.at(-1));
		expect(edited).toContain("Connection to Discord");
		expect(edited).toMatch(/Answered in \d+ms/);
	});

	/** `/ping` and `/bot uptime` were folded into this, so their prefix forms have to keep working. */
	it("keeps t?ping, t?latency and t?uptime, and drops the separate uptime subcommand", () => {
		const names = bot.subcommands?.map((sub) => sub.name);
		expect(names).toEqual(["info", "status", "specs", "notices", "stats-channel"]);
		expect(bot.subcommands?.find((sub) => sub.name === "status")?.aliases).toEqual(["ping", "latency", "uptime"]);
	});
});
