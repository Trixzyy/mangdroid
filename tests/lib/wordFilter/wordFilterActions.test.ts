import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { getWordFilter, saveWordFilter } from "@database/repositories/wordFilterRepository";
import { timeoutMember } from "@lib/moderation/sanctions.util";
import { issueWarning } from "@lib/moderation/warnActions.util";
import { syncNativeRule } from "@lib/wordFilter/nativeRule.util";
import { MODERATED_NAME } from "@lib/wordFilter/wordFilter.constants";
import {
	applyWordFilterSettings,
	filterMessage,
	filterName,
	namesChanged,
	needsOf,
	parseWordList,
	readWordFilterSettings,
	tiersFor,
	wordFilterAlert,
	wordList,
} from "@lib/wordFilter/wordFilterActions.util";
import { WORD_FILTER_DEFAULTS, type WordFilterFields } from "@testify/shared";
import { rot13 } from "@tests/fixtures/wordFilterCorpus";
import {
	createMockChannel,
	createMockClient,
	createMockGuild,
	createMockMember,
	createMockMessage,
	createMockUser,
	mockCollection,
} from "@tests/helpers/mocks";

jest.mock("@database/repositories/wordFilterRepository", () => ({
	getWordFilter: jest.fn(),
	saveWordFilter: jest.fn(),
}));
jest.mock("@lib/moderation/warnActions.util", () => ({ issueWarning: jest.fn(() => Promise.resolve({})) }));
jest.mock("@lib/discord/channels.util", () => ({
	missingToPost: jest.fn((channel: { id: string }) => (channel.id === "missing" ? ["SendMessages"] : [])),
}));
jest.mock("@lib/wordFilter/nativeRule.util", () => ({ syncNativeRule: jest.fn(() => Promise.resolve("made")) }));
jest.mock("@lib/moderation/sanctions.util", () => ({ timeoutMember: jest.fn(() => Promise.resolve({})) }));

const SLUR = rot13("avttre");
const ALERTS = "800000000000000008";
const NOBODY = new PermissionsBitField([]);

function fields(changes: Partial<WordFilterFields> = {}): WordFilterFields {
	return { ...WORD_FILTER_DEFAULTS, ...changes };
}

function written(content: string, options: { deletes?: boolean; roles?: string[]; channelId?: string } = {}) {
	const alertChannel = createMockChannel({ id: ALERTS });
	const guild = createMockGuild();
	const me = guild.members.me as unknown as { permissions: PermissionsBitField };
	guild.channels.cache.set(ALERTS, alertChannel);
	const member = createMockMember({
		permissions: NOBODY,
		roles: { cache: mockCollection((options.roles ?? []).map((id) => [id, {}])) },
	} as never);
	const channel = createMockChannel({ id: options.channelId ?? "500000000000000005", parentId: null });
	const message = createMockMessage({
		content,
		overrides: {
			inGuild: () => true,
			guild,
			member,
			channel,
			channelId: channel.id,
			url: "https://discord.com/channels/1/2/3",
			delete: jest.fn(() => (options.deletes === false ? Promise.reject(new Error("Missing")) : Promise.resolve())),
		} as never,
	});
	return { message, alertChannel, channel, me };
}

beforeEach(() => {
	jest.mocked(getWordFilter).mockResolvedValue(fields({ alertChannelId: ALERTS }));
});

describe("wordList", () => {
	it("keeps a phrase beside the same letters run together, and drops a word spelled the same", () => {
		expect(wordList(["badidea", "bad idea", "BAD  idea", "a$$"], 10)).toEqual(["badidea", "bad idea", "a$$"]);
	});
});

describe("tiersFor", () => {
	it("leaves out a switched-off tier, an exempt role or channel, and a thread whose parent is exempt", () => {
		const settings = fields({ profanity: true, profanityExemptChannelIds: ["2"], slursExemptRoleIds: ["9"] });

		expect([...tiersFor(settings, { roleIds: [], channelIds: ["1"] })]).toEqual(["slurs", "profanity"]);
		expect([...tiersFor(settings, { roleIds: [], channelIds: ["thread", "2"] })]).toEqual(["slurs"]);
		expect([...tiersFor(settings, { roleIds: ["9"], channelIds: ["1"] })]).toEqual(["profanity"]);
		expect([...tiersFor(fields({ exemptChannelIds: ["1"] }), { roleIds: [], channelIds: ["1"] })]).toEqual([]);
	});

	it("checks names only against the tiers that ask for it", () => {
		expect([...tiersFor(fields({ profanity: true }), { roleIds: [], channelIds: [] }, true)]).toEqual(["slurs"]);
	});
});

describe("needsOf", () => {
	it("names what the switched-on tiers' actions need, and nothing for a tier that is off", () => {
		expect(needsOf(fields()).sort()).toEqual(["ManageMessages", "ManageNicknames"]);
		expect(needsOf(fields({ slurs: false }))).toEqual([]);
		expect(needsOf(fields({ slursTimeout: 10, slursNames: false, slursActions: [] }))).toEqual(["ModerateMembers"]);
	});
});

describe("readWordFilterSettings", () => {
	it("says which permissions the bot lacks and whether it can post alerts", async () => {
		const guild = createMockGuild();
		(guild.members.me as unknown as { permissions: PermissionsBitField }).permissions = new PermissionsBitField([
			PermissionFlagsBits.ManageMessages,
		]);
		jest.mocked(getWordFilter).mockResolvedValue(fields({ alertChannelId: "missing" }));

		const settings = await readWordFilterSettings(guild);

		expect(settings.botMissing).toEqual(["ManageNicknames"]);
		expect(settings.alertCanSend).toBe(false);
	});
});

describe("word lists", () => {
	it("splits on lines and commas, drops repeats however they are written, and keeps the first spelling", () => {
		expect(parseWordList("one, two\n\nthree ,")).toEqual(["one", "two", "three"]);
		expect(wordList(["Pineapple", "pineapple", "PINEAPPLE", "x", "  kiwi "], 10)).toEqual(["Pineapple", "kiwi"]);
		expect(wordList(["aa", "bb", "cc"], 2)).toEqual(["aa", "bb"]);
	});
});

describe("wordFilterAlert", () => {
	/** An alert is read by staff in another channel, so it must neither ping nor repeat the slur. */
	it("redacts the word, quotes nothing and pings nobody", () => {
		const alert = wordFilterAlert({
			user: { id: "1", username: "someone" },
			where: "in <#2>",
			match: { tier: "slurs", word: SLUR },
			outcomes: ["deleted", "warned"],
		});
		const shown = JSON.stringify(alert);

		expect(alert.allowedMentions).toEqual({ parse: [] });
		expect(shown).not.toContain(SLUR);
		expect(shown).toContain("n*****");
		expect(shown).toContain("Message deleted");
	});
});

describe("filterMessage", () => {
	it("deletes, warns and tells staff for a slur, with the word redacted in the reason", async () => {
		const { message, alertChannel, channel } = written(`you ${[...SLUR].join(" ")}`);

		expect(await filterMessage(message, createMockClient())).toBe(true);
		expect(message.delete).toHaveBeenCalled();
		expect(jest.mocked(issueWarning).mock.calls[0]?.[0].reason).toBe("Word filter: Slurs (n*****)");
		expect(alertChannel.send).toHaveBeenCalledWith(expect.objectContaining({ allowedMentions: { parse: [] } }));
		expect(channel.send).toHaveBeenCalledWith(
			expect.objectContaining({ allowedMentions: { users: [message.author.id] } }),
		);
	});

	/** Ten caught messages in a burst would otherwise be ten warnings, and the warning steps would ban for one outburst. */
	it("warns a member once a minute per tier, however many messages they send", async () => {
		const client = createMockClient();
		await filterMessage(written(SLUR).message, client);
		await filterMessage(written(SLUR).message, client);

		expect(issueWarning).toHaveBeenCalledTimes(1);
	});

	it("times out for the tier's length, and says when the delete failed", async () => {
		jest
			.mocked(getWordFilter)
			.mockResolvedValue(fields({ alertChannelId: ALERTS, slursTimeout: 60, slursActions: ["delete", "alert"] }));
		const { message, alertChannel } = written(SLUR, { deletes: false });

		expect(await filterMessage(message, createMockClient())).toBe(false);
		expect(jest.mocked(timeoutMember).mock.calls[0]?.[3]).toBe(3_600_000);
		expect(JSON.stringify(jest.mocked(alertChannel.send).mock.calls[0])).toContain("Could not delete");
	});

	it("reads the words of a forwarded message as it reads typed ones", async () => {
		const { message } = written("");
		Object.assign(message, { messageSnapshots: new Collection([["9", { content: SLUR }]]) });

		expect(await filterMessage(message, createMockClient())).toBe(true);
		expect(message.delete).toHaveBeenCalled();
	});

	it("leaves alone clean text, an exempt role, a manager and a bot", async () => {
		const client = createMockClient();
		jest.mocked(getWordFilter).mockResolvedValue(fields({ exemptRoleIds: ["9"] }));

		expect(await filterMessage(written("what a lovely cockpit").message, client)).toBe(false);
		expect(await filterMessage(written(SLUR, { roles: ["9"] }).message, client)).toBe(false);

		const manager = written(SLUR).message;
		(manager.member as unknown as { permissions: PermissionsBitField }).permissions = new PermissionsBitField([
			PermissionFlagsBits.ManageGuild,
		]);
		expect(await filterMessage(manager, client)).toBe(false);

		const bot = written(SLUR).message;
		(bot.author as unknown as { bot: boolean }).bot = true;
		expect(await filterMessage(bot, client)).toBe(false);
		expect(issueWarning).not.toHaveBeenCalled();
	});

	it("checks nothing in a server that switched every list off", async () => {
		jest.mocked(getWordFilter).mockResolvedValue(fields({ slurs: false }));

		expect(await filterMessage(written(SLUR).message, createMockClient())).toBe(false);
	});
});

describe("filterName", () => {
	function named(name: string, changes: Record<string, unknown> = {}) {
		const guild = createMockGuild();
		const member = createMockMember({
			guild,
			nickname: name,
			permissions: NOBODY,
			setNickname: jest.fn(() => Promise.resolve()),
			user: createMockUser({ globalName: null }),
			...changes,
		} as never);
		return member;
	}

	it("renames a member whose name holds a slur, and leaves the new name alone", async () => {
		const member = named(`x${SLUR}x`);

		expect(await filterName(member, createMockClient())).toMatchObject({ tier: "slurs" });
		expect(member.setNickname).toHaveBeenCalledWith(MODERATED_NAME, expect.any(String));
		expect(await filterName(named(MODERATED_NAME), createMockClient())).toBeNull();
	});

	it("leaves alone the server's owner, and a name on a list that does not check names", async () => {
		const owner = named(SLUR, { id: "100000000000000001" });
		expect(await filterName(owner, createMockClient())).toBeNull();

		jest.mocked(getWordFilter).mockResolvedValue(fields({ profanity: true }));
		expect(await filterName(named("fuck"), createMockClient())).toBeNull();
	});
});

describe("namesChanged", () => {
	it("is true only when a name a member is shown by changed", () => {
		const user = createMockUser({ globalName: "a" });
		const after = { nickname: "n", user } as never;

		expect(namesChanged({ nickname: "n", user }, after)).toBe(false);
		expect(namesChanged({ nickname: "m", user }, after)).toBe(true);
	});
});

describe("applying a change", () => {
	/** A rule Discord refused must not read as on, or the panel would claim AutoMod blocks what it does not. */
	it("keeps the AutoMod copy in step, and turns the switch back off when Discord refuses the rule", async () => {
		jest.mocked(getWordFilter).mockResolvedValue(fields({ nativeSync: true }));
		const guild = createMockGuild();

		await applyWordFilterSettings(guild, { checkEdits: false }, "1");
		expect(syncNativeRule).not.toHaveBeenCalled();

		await applyWordFilterSettings(guild, { allowWords: ["Scunthorpe"] }, "1");
		expect(syncNativeRule).toHaveBeenCalledTimes(1);

		jest.mocked(syncNativeRule).mockResolvedValueOnce("refused");
		await expect(applyWordFilterSettings(guild as never, { nativeSync: true }, "1")).rejects.toThrow(
			"six keyword rules",
		);
		expect(saveWordFilter).toHaveBeenLastCalledWith(guild.id, { nativeSync: false }, "1");
	});
});
