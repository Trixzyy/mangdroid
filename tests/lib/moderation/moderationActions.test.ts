import { DiscordAPIError, type GuildMember, RESTJSONErrorCodes } from "discord.js";
import { type CommandInput } from "@core/command";
import { UserFacingError } from "@core/errors";
import { actionEmbed, assertModeratable, dmEmbed, memberIn, sendNotice } from "@lib/moderation/moderationActions.util";
import {
	BOT_ID,
	createMockGuild,
	createMockInteraction,
	createMockMember,
	createMockUser,
	GUILD_ID,
	OWNER_ID,
	USER_ID,
} from "@tests/helpers/mocks";

/** A member at a given role height, in a guild whose owner and bot are configurable. */
function scene(options: {
	moderatorPosition?: number;
	targetPosition?: number;
	botPosition?: number;
	moderatorId?: string;
	targetId?: string;
	guildOwnerId?: string;
}): { ctx: CommandInput; target: GuildMember } {
	const {
		moderatorPosition = 10,
		targetPosition = 5,
		botPosition = 20,
		moderatorId = USER_ID,
		targetId = "900000000000000009",
		guildOwnerId = OWNER_ID,
	} = options;

	// `asMember()` needs `guild`, or the hierarchy checks are never reached.
	const at = (position: number, id: string, guild: unknown): GuildMember =>
		createMockMember({ id, guild, roles: { highest: { position } } } as never);

	const guild = createMockGuild({ ownerId: guildOwnerId });
	(guild as { members: unknown }).members = { me: at(botPosition, BOT_ID, guild) };

	const target = at(targetPosition, targetId, guild);

	const ctx = createMockInteraction({
		overrides: {
			user: createMockUser({ id: moderatorId }),
			member: at(moderatorPosition, moderatorId, guild),
			guild,
			client: { user: { id: BOT_ID } },
		} as never,
	}) as unknown as CommandInput;

	return { ctx, target };
}

describe("assertModeratable", () => {
	it("refuses self-moderation", () => {
		const { ctx, target } = scene({ targetId: USER_ID });
		expect(() => assertModeratable(ctx, target)).toThrow(UserFacingError);
	});

	it("refuses to moderate the bot itself", () => {
		const { ctx, target } = scene({ targetId: BOT_ID });
		expect(() => assertModeratable(ctx, target)).toThrow(UserFacingError);
	});

	it("refuses to moderate the server owner", () => {
		const { ctx, target } = scene({ targetId: GUILD_ID, guildOwnerId: GUILD_ID });
		expect(() => assertModeratable(ctx, target)).toThrow(/server owner/i);
	});

	it("refuses when the target outranks the moderator", () => {
		const { ctx, target } = scene({ moderatorPosition: 3, targetPosition: 9 });
		expect(() => assertModeratable(ctx, target)).toThrow(UserFacingError);
	});

	it("refuses on an equal role, since Discord will not allow it either", () => {
		const { ctx, target } = scene({ moderatorPosition: 5, targetPosition: 5 });
		expect(() => assertModeratable(ctx, target)).toThrow(UserFacingError);
	});

	/** The owner outranks everyone regardless of where their role sits. */
	it("lets the server owner moderate someone above them", () => {
		const { ctx, target } = scene({ moderatorId: OWNER_ID, moderatorPosition: 1, targetPosition: 9 });
		expect(() => assertModeratable(ctx, target)).not.toThrow();
	});

	/** Skipping this check hands the user Discord's raw API error. */
	it("refuses when the bot itself is not high enough", () => {
		const { ctx, target } = scene({ moderatorPosition: 30, targetPosition: 20, botPosition: 10 });
		expect(() => assertModeratable(ctx, target)).toThrow(UserFacingError);
	});
});

describe("memberIn", () => {
	/** A failed lookup read as "they have left", so a moderator could ban somebody above them while Discord was slow. */
	it("says somebody is not here only when Discord does, or when no ID is that large", async () => {
		const guild = { members: { fetch: jest.fn() } };
		const { UnknownMember, InvalidFormBodyOrContentType } = RESTJSONErrorCodes;
		for (const code of [UnknownMember, InvalidFormBodyOrContentType]) {
			guild.members.fetch.mockRejectedValueOnce(new DiscordAPIError({ code, message: "" }, code, 400, "GET", "", {}));
			await expect(memberIn(guild as never, USER_ID)).resolves.toBeNull();
		}

		guild.members.fetch.mockRejectedValueOnce(new Error("Service Unavailable"));
		await expect(memberIn(guild as never, USER_ID)).rejects.toThrow("Service Unavailable");
	});
});

describe("sendNotice", () => {
	/** Closed DMs are normal, not an error the command should fail on, and the case says which it was. */
	it("says why a message did not arrive rather than throwing", async () => {
		const closed = new DiscordAPIError(
			{ code: RESTJSONErrorCodes.CannotSendMessagesToThisUser, message: "x" },
			RESTJSONErrorCodes.CannotSendMessagesToThisUser,
			403,
			"POST",
			"/channels",
			{},
		);
		const sending = (outcome: Promise<unknown>) => createMockUser({ send: jest.fn(() => outcome) as never });

		const results = await Promise.all([
			sendNotice(sending(Promise.resolve({})), {} as never),
			sendNotice(sending(Promise.reject(closed)), {} as never),
			sendNotice(sending(Promise.reject(new Error("socket hang up"))), {} as never),
		]);
		expect(results).toEqual(["sent", "closed", "failed"]);
	});
});

describe("dmEmbed", () => {
	const base = {
		action: "banned from Test Server",
		icon: "shield" as const,
		guild: createMockGuild(),
		moderator: { username: "mod" },
		reason: "spamming",
	};

	/** The recipient already knows who they are; they need to know where and why. */
	it("names the server and the reason, not the recipient", () => {
		const data = dmEmbed(base).toJSON();

		expect(data.fields?.map(({ name, value }) => [name, value])).toEqual([
			["Server", base.guild.name],
			["Moderator", "mod"],
			["Reason", "> spamming"],
		]);
		expect(data.description).toContain("You were banned from Test Server");
		expect(data.footer?.text).toBe(base.guild.name);
	});
});

describe("actionEmbed", () => {
	const fieldsWith = (told: string): string[] =>
		(
			actionEmbed({
				action: "Member kicked",
				icon: "shield",
				target: createMockUser({ id: "300000000000000003", username: "bob" }),
				moderator: createMockUser({ username: "mod" }),
				reason: "raiding",
				extra: [{ name: "Told by DM", value: told }],
			}).toJSON().fields ?? []
		).map((field) => field.name);

	it("puts the member first, then the short facts, then the reason", () => {
		expect(fieldsWith("Yes")).toEqual(["Member", "Moderator", "Told by DM", "Reason"]);
	});

	it("moves a fact too long for the row below the reason", () => {
		expect(fieldsWith("No: their direct messages are closed to the bot")).toEqual([
			"Member",
			"Moderator",
			"Reason",
			"Told by DM",
		]);
	});
});
