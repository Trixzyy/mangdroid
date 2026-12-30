import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import userInfo from "@commands/info/userInfo.command";
import { type TestifyClient } from "@core/client";
import { loadEverything } from "@core/loader";
import { createLogger } from "@core/logger";
import { parseMessage, PrefixInteraction } from "@core/prefix";
import { createMockInteraction, createMockMessage } from "@tests/helpers/mocks";

const client = {
	commands: new Collection(),
	aliases: new Collection(),
	buttons: new Collection(),
	contextMenus: new Collection(),
	messageHandlers: [],
	logger: createLogger("fatal", false),
	on: () => undefined,
	once: () => undefined,
} as unknown as TestifyClient;
loadEverything(client);

/** Reads a typed command the way the prefix handler does, down to the subcommand it lands on. */
function typed(content: string): { command: string; subcommand: string | null; input: PrefixInteraction } {
	const parsed = parseMessage(content, "t?", "1");
	if (parsed === null) throw new Error("Not a command.");
	const [name = "", sub] = (client.aliases.get(parsed.name) ?? parsed.name).split(" ");
	const command = client.commands.get(name);
	if (command === undefined) throw new Error(`Nothing answers ${content}.`);

	const args = sub === undefined ? parsed.args : [sub, ...parsed.args];
	const input = new PrefixInteraction(createMockMessage(), command, args, parsed.name);
	const subcommand = command.subcommands === undefined ? null : input.options.getSubcommand();
	return { command: name, subcommand, input };
}

describe("the commands folded into others", () => {
	it.each([
		["t?avatar", "user-info", null],
		["t?pfp", "user-info", null],
		["t?permissions", "user-info", null],
		["t?member-count pie", "server-info", null],
		["t?bug-report", "feedback", "bug"],
		["t?suggest", "feedback", "idea"],
		["t?bot-notifications", "bot", "notices"],
		["t?notices", "bot", "notices"],
		["t?verify edit", "verify", "setup"],
	])("still answer %s", (content, command, subcommand) => {
		expect(typed(content)).toMatchObject({ command, subcommand });
	});

	it("read what followed the old name", () => {
		const { input } = typed("t?bot-stats-channel remove");
		expect(input.options.getString("action")).toBe("remove");
		expect(typed('t?bug-report "Deposit broke" I pressed it').input.options.getString("details")).toBe("I pressed it");
	});

	/** Anybody may run the rest of `/bot`, so a gate lost in the fold would let a member post in any channel. */
	it("keep Manage Server on the statistics channel", () => {
		const part = client.commands.get("bot")?.subcommands?.find((sub) => sub.name === "stats-channel");
		expect(part?.permissions).toEqual([PermissionFlagsBits.ManageGuild]);
	});
});

describe("/user-info", () => {
	const user = {
		id: "100000000000000009",
		username: "someone",
		globalName: null,
		displayName: "Someone",
		bot: false,
		createdAt: new Date("2020-01-01T00:00:00Z"),
		displayAvatarURL: () => "https://cdn.discordapp.com/avatar.png",
		flags: null,
	};

	async function controlsFor(
		typedAs?: string,
		guild: object | null = null,
	): Promise<{ disabled: boolean; custom_id: string }[]> {
		const interaction = createMockInteraction({ overrides: { typedAs, guild, user } as never });
		await userInfo.run?.(interaction, client);
		const [payload] = (interaction.reply as jest.Mock).mock.calls[0] as [{ components: { toJSON(): never }[] }];
		const [controls] = payload.components.map(
			(line) => line.toJSON() as { components: { disabled: boolean; custom_id: string }[] },
		);
		return controls?.components ?? [];
	}

	const shownFor = async (typedAs?: string, guild?: object) =>
		(await controlsFor(typedAs, guild)).find((button) => button.disabled);

	const member = {
		displayName: "Someone",
		nickname: null,
		joinedAt: null,
		premiumSince: null,
		user,
		guild: { id: "1" },
		roles: { cache: new Collection() },
		permissions: new PermissionsBitField(PermissionFlagsBits.SendMessages),
	};
	const server = { id: "1", members: { fetch: () => Promise.resolve(member) } };

	it("opens on the picture when typed as /avatar was, and on the facts otherwise", async () => {
		expect((await shownFor("pfp"))?.custom_id).toMatch(/^userinfo:avatar:/);
		expect((await shownFor("whois"))?.custom_id).toMatch(/^userinfo:info:/);
		expect((await shownFor())?.custom_id).toMatch(/^userinfo:info:/);
	});

	it("opens on the permissions when typed as /permissions was, for a member of the server only", async () => {
		expect((await shownFor("permissions", server))?.custom_id).toMatch(/^userinfo:permissions:/);
		await expect(controlsFor("permissions")).rejects.toThrow("not in this server");
	});

	it("offers the permissions only where the person is a member", async () => {
		expect(await controlsFor(undefined, server)).toHaveLength(4);
		expect(await controlsFor()).toHaveLength(3);
	});
});
