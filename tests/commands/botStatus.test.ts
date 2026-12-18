import bot, { statusFields } from "@commands/info/bot.command";
import { createMockClient, createMockInteraction } from "@tests/helpers/mocks";

const NOW = Date.UTC(2026, 11, 18, 12, 0, 0);

function valueOf(fields: { name: string; value: string }[], name: string): string | undefined {
	return fields.find((field) => field.name === name)?.value;
}

describe("/bot status", () => {
	it("reads latency and both uptimes from the running client", () => {
		const client = createMockClient({ ws: { ping: 87.4 }, uptime: 90_000, startedAt: NOW - 3_600_000 } as never);

		const fields = statusFields(client, 123, NOW);

		expect(valueOf(fields, "Gateway latency")).toBe("87ms");
		expect(valueOf(fields, "Round trip")).toBe("123ms");
		expect(valueOf(fields, "Process uptime")).toMatch(/1 hour/);
		expect(valueOf(fields, "Gateway uptime")).toMatch(/1 minute/);
		expect(valueOf(fields, "Started")).toBe(`<t:${String(Math.floor((NOW - 3_600_000) / 1000))}:R>`);
	});

	/** discord.js reports -1 before the first heartbeat, and /ping used to print that as 0ms. */
	it("says a figure was not measured rather than inventing one", () => {
		const client = createMockClient({ ws: { ping: -1 }, uptime: null } as never);

		const fields = statusFields(client, null, NOW);

		expect(valueOf(fields, "Gateway latency")).toBe("Not measured yet");
		expect(valueOf(fields, "Round trip")).toBe("Not measured");
		expect(valueOf(fields, "Gateway uptime")).toBe("Not connected");
	});

	it("measures the round trip by answering first, then edits the answer with the figures", async () => {
		const interaction = createMockInteraction({ subcommand: "status" });
		const status = bot.subcommands?.find((sub) => sub.name === "status");

		await status?.run(interaction, createMockClient());

		expect(interaction.reply).toHaveBeenCalled();
		const edited = JSON.stringify(jest.mocked(interaction.editReply).mock.calls.at(-1));
		expect(edited).toContain("Gateway latency");
		expect(edited).toContain("Round trip");
	});

	/** `/ping` and `/bot uptime` were folded into this, so their prefix forms have to keep working. */
	it("keeps t?ping, t?latency and t?uptime, and drops the separate uptime subcommand", () => {
		const names = bot.subcommands?.map((sub) => sub.name);
		expect(names).toEqual(["info", "status", "specs"]);
		expect(bot.subcommands?.find((sub) => sub.name === "status")?.aliases).toEqual(["ping", "latency", "uptime"]);
	});
});
