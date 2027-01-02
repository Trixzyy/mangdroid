import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import ban from "@commands/moderation/ban.command";
import clear from "@commands/moderation/clear.command";
import kick from "@commands/moderation/kick.command";
import lock from "@commands/moderation/lock.command";
import mute from "@commands/moderation/mute.command";
import nickname from "@commands/moderation/nickname.command";
import role from "@commands/moderation/role.command";
import softban from "@commands/moderation/softban.command";
import unban from "@commands/moderation/unban.command";
import unmute from "@commands/moderation/unmute.command";
import warn from "@commands/moderation/warn.command";
import automod from "@commands/settings/automod.command";
import { type Command } from "@core/command";
import { UserFacingError } from "@core/errors";
import { PrefixInteraction } from "@core/prefix";
import { listAutomodRules, removeTimeout } from "@lib/moderation";
import {
	createMockClient,
	createMockGuild,
	createMockInteraction,
	createMockMember,
	createMockMessage,
	createMockUser,
	mockCollection,
} from "@tests/helpers/mocks";

jest.mock("@database/repositories/moderationRepository", () => ({
	createSoftban: jest.fn(() => Promise.resolve()),
	getActiveSoftban: jest.fn(() => Promise.resolve(null)),
	listActiveSoftbans: jest.fn(() => Promise.resolve([])),
}));
jest.mock("@lib/moderation/caseActions.util", () => ({
	...jest.requireActual<object>("@lib/moderation/caseActions.util"),
	recordCase: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@lib/moderation", () => ({
	...jest.requireActual<object>("@lib/moderation"),
	notifyTarget: jest.fn(() => Promise.resolve(false)),
	removeTimeout: jest.fn(() => Promise.resolve({ notified: false, caseNumber: null })),
	banUser: jest.fn(() => Promise.resolve({ notified: false, caseNumber: null })),
	kickMember: jest.fn(() => Promise.resolve({ notified: false, caseNumber: null })),
	timeoutAndSay: jest.fn(() => Promise.resolve({})),
	unbanAndSay: jest.fn(() => Promise.resolve({})),
	issueWarning: jest.fn(() =>
		Promise.resolve({ entry: {}, outcome: { count: 1, step: null, problem: null }, dm: null }),
	),
	listAutomodRules: jest.fn(() =>
		Promise.resolve([
			{ id: "900000000000000001", name: "Blocked words", trigger: "Flagged words" },
			{ id: "900000000000000002", name: "Spam", trigger: "Spam" },
		]),
	),
}));

const TARGET = createMockUser({ id: "300000000000000003", username: "senior" });

/** A moderator ranked below somebody, which Discord itself refuses them for. */
function outranked() {
	const setNickname = jest.fn();
	const above = createMockMember({
		id: TARGET.id,
		user: TARGET,
		roles: { highest: { position: 8 }, cache: mockCollection() },
		setNickname,
	} as never);
	const bot = createMockMember({ id: "700000000000000007", roles: { highest: { position: 20 } } } as never);
	const guild = createMockGuild({ members: { fetch: jest.fn(() => Promise.resolve(above)), me: bot } } as never);
	Object.assign(above, { guild });

	const interaction = createMockInteraction({
		options: { user: TARGET, nickname: "Junior" },
		overrides: { guild, member: createMockMember({ guild, roles: { highest: { position: 3 } } } as never) },
	});
	return { interaction, setNickname };
}

/** `/nickname` and `/unmute` reached people ranked above the moderator, which the dashboard and Discord both refuse. */
it("refuses a member ranked above the moderator before changing anything", async () => {
	const commands: [name: string, command: Command][] = [
		["nickname", nickname],
		["unmute", unmute],
	];

	const reached: string[] = [];
	for (const [name, command] of commands) {
		const { interaction, setNickname } = outranked();
		await expect(command.run?.(interaction, createMockClient())).rejects.toBeInstanceOf(UserFacingError);
		if (setNickname.mock.calls.length > 0 || jest.mocked(removeTimeout).mock.calls.length > 0) reached.push(name);
	}

	expect(reached).toEqual([]);
});

/** With Discord slow, `/warn` warned and answered nobody, so the moderator warned them again. */
it("answers Discord before it acts on anybody, which can take longer than Discord waits", async () => {
	const lib = jest.requireMock<Record<string, jest.Mock>>("@lib/moderation");
	const acts: [Pick<Command, "run" | "defer"> | undefined, string][] = [
		[ban, "banUser"],
		[kick, "kickMember"],
		[mute, "timeoutAndSay"],
		[unmute, "removeTimeout"],
		[unban, "unbanAndSay"],
		[warn.subcommands?.find(({ name }) => name === "create"), "issueWarning"],
	];

	for (const [command, act] of acts) {
		const member = createMockMember({ id: TARGET.id, user: TARGET, roles: { highest: { position: 1 } } } as never);
		const guild = createMockGuild({ members: { fetch: () => Promise.resolve(member), me: null } } as never);
		Object.assign(member, { guild });
		const interaction = createMockInteraction({
			options: { user: TARGET, "user-id": TARGET.id, duration: "1h", reason: "spam" },
			overrides: { guild, member: createMockMember({ guild, roles: { highest: { position: 9 } } } as never) },
		});
		lib[act]?.mockClear();

		await command?.run?.(interaction, createMockClient());

		// A command marked `defer` is answered by the bot before its `run` starts.
		const deferred =
			command?.defer === true ? 0 : (jest.mocked(interaction.deferReply).mock.invocationCallOrder[0] ?? Infinity);
		expect([act, deferred < (lib[act]?.mock.invocationCallOrder[0] ?? 0)]).toEqual([act, true]);
	}
});

/** The hierarchy check refused `/nickname` on yourself, which Discord lets anybody with Change Nickname do. */
it("renames the moderator themselves", async () => {
	const self = createMockUser({ id: "300000000000000009", username: "mod" });
	const setNickname = jest.fn(() => Promise.resolve());
	const member = createMockMember({ id: self.id, user: self, setNickname } as never);
	const guild = createMockGuild({ members: { fetch: jest.fn(() => Promise.resolve(member)) } } as never);
	Object.assign(member, { guild });
	const interaction = createMockInteraction({
		options: { user: self, nickname: "Boss" },
		overrides: { guild, user: self, member },
	});

	await nickname.run?.(interaction, createMockClient());

	expect(setNickname).toHaveBeenCalledWith("Boss", expect.any(String));
});

/** `/automod delete` asked for a rule's ID, which `/automod list` never shows, so no rule could be deleted with it. */
it("offers the server's rules by name when deleting one", async () => {
	const respond = jest.fn();
	const interaction = { guild: {}, options: { getFocused: () => "blocked" }, respond };

	await automod.autocomplete?.(interaction as never, createMockClient());

	expect(listAutomodRules).toHaveBeenCalled();
	expect(respond).toHaveBeenCalledWith([{ name: "Blocked words · Flagged words", value: "900000000000000001" }]);
	expect(automod.subcommands?.find((sub) => sub.name === "delete")?.options?.[0]?.autocomplete).toBe(true);
});

/** Discord refuses the ban itself over an audit log reason past 512 characters, and the typed reason has no cap. */
it("fits a softban's reason within Discord's 512 characters", async () => {
	const ban = jest.fn(() => Promise.resolve());
	const guild = createMockGuild({ members: { fetch: jest.fn(() => Promise.resolve(null)), ban } } as never);
	const interaction = createMockInteraction({
		options: { user: TARGET, duration: "1h", reason: "x".repeat(600) },
		overrides: { guild },
	});

	await softban.subcommands?.find((sub) => sub.name === "add")?.run?.(interaction, createMockClient());

	const sent = (ban.mock.calls[0] as unknown as [string, { reason: string }] | undefined)?.[1].reason ?? "";
	expect([sent.length > 0, sent.length <= 512]).toEqual([true, true]);
});

/** A staff level hands out roles without Manage Roles, so it must never hand out a role that can moderate in turn. */
it("refuses a role that moderates to somebody without Discord's own Manage Roles", async () => {
	const add = jest.fn();
	const target = createMockMember({ id: TARGET.id, user: TARGET, roles: { cache: mockCollection(), add } } as never);
	const bot = createMockMember({ id: "700000000000000007", roles: { highest: { position: 20 } } } as never);
	const staffRole = {
		id: "300000000000000005",
		name: "Mods",
		position: 2,
		managed: false,
		permissions: new PermissionsBitField([PermissionFlagsBits.KickMembers]),
	};
	const guild = createMockGuild({
		members: { fetch: jest.fn(() => Promise.resolve(target)), me: bot },
		roles: { cache: mockCollection([[staffRole.id, staffRole]]) },
	} as never);
	const moderator = createMockMember({
		guild,
		permissions: new PermissionsBitField(),
		roles: { highest: { position: 5 } },
	} as never);
	const interaction = createMockInteraction({
		options: { user: TARGET, role: staffRole as never },
		overrides: { guild, member: moderator },
	});

	await expect(role.subcommands?.[0]?.run?.(interaction, createMockClient())).rejects.toThrow(/Manage Roles/);
	expect(add).not.toHaveBeenCalled();
});

/** Whoever made a temporary voice channel manages it, and `/lock` typed there locked any channel in the server. */
it("changes only a channel the person can manage themselves", async () => {
	const edit = jest.fn(() => Promise.resolve());
	const held = new Map([
		["400000000000000001", [PermissionFlagsBits.ViewChannel]],
		["400000000000000002", [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageChannels]],
	]);
	const channelOf = (id: string) => ({
		id,
		permissionOverwrites: { edit },
		permissionsFor: (who: { id: string }) =>
			new PermissionsBitField(who.id === "700000000000000007" ? PermissionsBitField.All : held.get(id)),
	});
	const guild = createMockGuild({
		channels: { cache: mockCollection([...held.keys()].map((id) => [id, channelOf(id)] as const)) },
		members: { me: createMockMember({ id: "700000000000000007" }) },
	} as never);
	for (const channel of guild.channels.cache.values()) Object.assign(channel, { guild });
	const run = (id: string, here: bigint = PermissionFlagsBits.ManageChannels) =>
		lock.run?.(
			createMockInteraction({
				options: { channel: { id, name: "general" } as never },
				overrides: { guild, member: createMockMember({ guild }), memberPermissions: new PermissionsBitField(here) },
			}),
			createMockClient(),
		);

	await expect(run("400000000000000001")).rejects.toBeInstanceOf(UserFacingError);
	expect(edit).not.toHaveBeenCalled();
	await run("400000000000000002");
	expect(edit).toHaveBeenCalledTimes(1);

	// A staff level opens the command to somebody without the permission anywhere, who then acts wherever they can see.
	await run("400000000000000001", 0n);
	expect(edit).toHaveBeenCalledTimes(2);
});

/** `t?clear 2` counted, then deleted, its own message, so the reply to it failed and nobody was told what went. */
it("clears the messages before a prefix run's own, and still answers it", async () => {
	const older = ["100000000000000013", "100000000000000012", "100000000000000011"];
	const bulkDelete = jest.fn((picked: { id: string }[]) =>
		Promise.resolve(new Map(picked.map((message) => [message.id, message]))),
	);
	const typed = createMockMessage({ overrides: { id: "100000000000000014" } });
	const history = [typed.id, ...older].map((id) => ({ id, pinned: false, author: { id: "1" } }));
	Object.assign(typed.channel, {
		guild: typed.guild,
		messages: { fetch: jest.fn(() => Promise.resolve(new Map(history.map((message) => [message.id, message])))) },
		bulkDelete,
	});

	await clear.run?.(new PrefixInteraction(typed, clear, ["2"]), createMockClient());

	const picked = (bulkDelete.mock.calls[0] as unknown as [{ id: string }[]])[0].map((message) => message.id);
	expect(picked).toEqual(older.slice(0, 2));
	expect(typed.reply).toHaveBeenCalledWith(expect.objectContaining({ failIfNotExists: false }));
});
