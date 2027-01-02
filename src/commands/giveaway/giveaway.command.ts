import { PermissionFlagsBits } from "discord.js";
import { type CommandInput, type CommandOption, defineCommand, inGuild, textChannelOption } from "@core/command";
import { UserFacingError } from "@core/errors";
import { readerLanguage } from "@core/language";
import { type StoredGiveaway } from "@database/repositories/giveawayRepository";
import { reply, requirePostable, successEmbed } from "@lib/discord";
import { giftFrom, giftLabel, giftName, giftNamed, giftSuggestions, giftValue, giftWords } from "@lib/economy";
import { discordTime, escapeMarkdown, truncate } from "@lib/format";
import {
	deleteGiveaway,
	endGiveaway,
	GIVEAWAY_COMMAND,
	giveawayFrom,
	giveawayPanel,
	lengthFrom,
	listGiveaways,
	requirementsScreen,
	rerollGiveaway,
	startGiveaway,
	unavailableKinds,
} from "@lib/giveaways";
import { recordStaffChange } from "@lib/settings";
import {
	COUNT_KINDS,
	type Gift,
	GIVEAWAY_LIMITS,
	type GiveawayRequirement,
	type GiveawayStatus,
	REQUIREMENT_LIMITS,
	WINDOW_KINDS,
} from "@testify/shared";

const WHICH: CommandOption = {
	name: "giveaway",
	description: "Pick the giveaway, or paste a link to its message.",
	type: "string",
	required: true,
	autocomplete: true,
};

async function giveawayHere(interaction: CommandInput): Promise<StoredGiveaway> {
	return giveawayFrom(inGuild(interaction).id, interaction.options.getString("giveaway", true));
}

const prizeOf = (giveaway: Pick<StoredGiveaway, "prize">): string => `**${escapeMarkdown(giveaway.prize)}**`;

const giverOf = (interaction: CommandInput): { mayGive: boolean } => ({
	mayGive: interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) === true,
});

/** Marks words picked as words, so a prize that shares a pet's name can still be one staff hand over. */
const OWN_WORDS = "words:";

/** The words as typed come first, so pressing Enter never picks what only looks like them, unless they name a gift in full. */
function prizeChoices(typed: string, offered: boolean): { name: string; value: string }[] {
	const words = typed.trim();
	const named = offered ? giftNamed(words) : null;
	const gifts = (offered ? giftSuggestions(words) : []).map((gift) => ({
		name: `${giftLabel(gift)} · I hand it over`,
		value: giftValue(gift),
	}));
	if (words === "") return gifts.slice(0, 25);
	if (named === null) return [{ name: truncate(words, 100), value: truncate(words, 100) }, ...gifts].slice(0, 25);

	const first = { name: `${giftLabel(named)} · I hand it over`, value: giftValue(named) };
	return [
		first,
		{ name: `${truncate(words, 70)} · you hand it over`, value: `${OWN_WORDS}${truncate(words, 90)}` },
		...gifts.filter(({ value }) => value !== first.value),
	].slice(0, 25);
}

/**
 * What the prize as sent stands for. Typing `bob` once gave away a word where a pet was meant, so a name in full is the
 * thing itself. An item is not, because a laptop can also be a real one.
 */
function prizeFrom(sent: string, mayGive: boolean): { prize: string; gift: Gift | null; note: string } {
	const own = sent.startsWith(OWN_WORDS);
	const words = own ? sent.slice(OWN_WORDS.length) : sent;
	const named = own ? null : giftNamed(words);
	const gift = own ? null : (giftFrom(words) ?? (mayGive && named?.kind !== "item" ? named : null));
	if (gift !== null) {
		return {
			prize: giftName(gift) ?? words,
			gift,
			note: `Whoever wins gets ${giftWords(gift)} from me by itself.`,
		};
	}
	const instead =
		named === null
			? ""
			: ` For me to hand over ${giftWords(named)}, ${mayGive ? "pick it from the list that appears as you type the prize" : "an administrator has to start the giveaway"}.`;
	return { prize: words, gift, note: `You hand this prize over yourself.${instead}` };
}

/** Which ones a subcommand can act on; the rest take any. */
const OFFERED: Record<string, readonly GiveawayStatus[]> = { end: ["running"], reroll: ["ended"] };

const WORDS: Record<GiveawayStatus, string> = {
	draft: "not posted yet",
	scheduled: "scheduled",
	running: "running",
	ended: "ended",
	failed: "could not start",
};

/** The requirements common enough to have an option of their own; `choose-entry` opens all of them. */
function requirementsFrom({ options }: CommandInput): GiveawayRequirement[] {
	const level = options.getInteger("needs-level");
	const messages = options.getInteger("needs-messages");
	const role = options.getRole("needs-role");
	return [
		...(level === null ? [] : [{ kind: "level" as const, count: level }]),
		...(messages === null
			? []
			: [{ kind: "messages" as const, count: messages, days: REQUIREMENT_LIMITS.maxWindowDays }]),
		...(role === null ? [] : [{ kind: "roles" as const, roleIds: [role.id], all: false }]),
	];
}

export default defineCommand({
	name: GIVEAWAY_COMMAND,
	description: "Runs giveaways.",
	category: "giveaway",
	private: true,
	guildOnly: true,
	permissions: [PermissionFlagsBits.ManageGuild],
	subcommands: [
		{
			name: "start",
			description: "Start a giveaway now, or schedule one for later.",
			options: [
				{
					name: "prize",
					description: "Type anything, or pick a title, colour, pet, item or mesos for me to hand over.",
					type: "string",
					required: true,
					autocomplete: true,
					maxLength: GIVEAWAY_LIMITS.maxPrize,
				},
				{ name: "duration", description: "How long it runs, for example 1h or 3d.", type: "string", required: true },
				{
					name: "winners",
					description: "How many winners to draw. 1 unless you say.",
					type: "integer",
					min: GIVEAWAY_LIMITS.minWinners,
					max: GIVEAWAY_LIMITS.maxWinners,
				},
				{
					name: "channel",
					description: "Where to post it. Defaults to this channel.",
					type: "channel",
				},
				{
					name: "starts-in",
					description: "Schedule it for later, for example 2h or 3d. It starts now unless you say.",
					type: "string",
				},
				{
					name: "details",
					description: "Anything else to say about it, such as how the prize is handed over.",
					type: "string",
					maxLength: GIVEAWAY_LIMITS.maxDescription,
				},
				{
					name: "needs-level",
					description: "Only members at this level or higher can enter.",
					type: "integer",
					min: 1,
					max: COUNT_KINDS.level.max,
				},
				{
					name: "needs-messages",
					description: "Only members who sent this many messages here in the last 30 days can enter.",
					type: "integer",
					min: 1,
					max: WINDOW_KINDS.messages.max,
				},
				{ name: "needs-role", description: "Only members with this role can enter.", type: "role" },
				{
					name: "choose-entry",
					description: "Pick from every requirement, such as invites or a question, before it is posted.",
					type: "boolean",
				},
			],
			async run(interaction, client) {
				const guild = inGuild(interaction);

				const channel = textChannelOption(interaction, "channel") ?? interaction.channel;
				if (!channel?.isTextBased() || !("guild" in channel)) {
					throw new UserFacingError("Pick a text channel in this server.");
				}
				requirePostable(channel, readerLanguage(interaction));

				const giver = giverOf(interaction);
				const { prize, gift, note } = prizeFrom(
					interaction.options.getString("prize", true),
					giver.mayGive && !client.featuresOff.has("economy"),
				);
				const startsIn = interaction.options.getString("starts-in");
				const giveaway = await startGiveaway(
					client,
					guild,
					{
						channelId: channel.id,
						prize,
						description: interaction.options.getString("details") ?? "",
						winnerCount: interaction.options.getInteger("winners") ?? 1,
						durationMs: lengthFrom(interaction.options.getString("duration", true)),
						startAt: startsIn === null ? null : new Date(Date.now() + lengthFrom(startsIn)),
						hostedBy: interaction.user.id,
						gift,
						requirements: requirementsFrom(interaction),
						draft: interaction.options.getBoolean("choose-entry") === true,
					},
					giver,
				);
				if (gift !== null) {
					await recordStaffChange(guild, interaction.user, {
						action: startsIn === null ? "giveaway.start" : "giveaway.schedule",
						summary: `${startsIn === null ? "Started" : "Scheduled"} a giveaway that hands over ${giftName(gift) ?? ""} to ${String(giveaway.winnerCount)} winners`,
					});
				}

				if (interaction.options.getBoolean("choose-entry") === true) {
					const unavailable = await unavailableKinds(client, guild.id);
					await reply(
						interaction,
						requirementsScreen(
							giveaway,
							unavailable,
							interaction.user.id,
							startsIn === null
								? `It is not posted yet. Press **Back**, then **Start now**, once you are done. ${note}`
								: `It is scheduled, and posted ${discordTime(giveaway.startAt, "R")} with what you choose here. ${note}`,
						),
					);
					return;
				}
				if (giveaway.status !== "running" || giveaway.endAt === null) {
					await reply(
						interaction,
						await giveawayPanel(client, giveaway, interaction.user.id, { note: `Scheduled. ${note}` }),
					);
					return;
				}
				await reply(interaction, {
					embeds: [
						successEmbed(
							`The giveaway for ${prizeOf(giveaway)} is up in ${channel.toString()}. It ends ${discordTime(giveaway.endAt, "R")}. Change it any time with \`/giveaway edit\`.\n${note}`,
						),
					],
				});
			},
		},
		{
			name: "edit",
			description: "Change a giveaway's prize, details, winners, time or who can enter, even while it runs.",
			options: [WHICH],
			async run(interaction, client) {
				await reply(interaction, await giveawayPanel(client, await giveawayHere(interaction), interaction.user.id));
			},
		},
		{
			name: "end",
			description: "End a running giveaway early and draw the winners.",
			options: [WHICH],
			async run(interaction, client) {
				const giveaway = await giveawayHere(interaction);
				const drawn = await endGiveaway(client, inGuild(interaction).id, giveaway.id);

				await reply(interaction, {
					embeds: [
						successEmbed(
							drawn === null
								? `The giveaway for ${prizeOf(giveaway)} is being drawn right now.`
								: `Ended the giveaway for ${prizeOf(giveaway)} and drew the winners.`,
						),
					],
				});
			},
		},
		{
			name: "reroll",
			description: "Draw new winners for a finished giveaway.",
			options: [
				WHICH,
				{
					name: "replace",
					description: "Draw somebody new in place of this winner alone. Every winner is redrawn unless you say.",
					type: "user",
				},
			],
			async run(interaction, client) {
				const giveaway = await giveawayHere(interaction);
				const replacing = interaction.options.getUser("replace")?.id ?? null;
				await rerollGiveaway(client, inGuild(interaction), giveaway.id, replacing, giverOf(interaction));
				if (giveaway.gift !== null) {
					await recordStaffChange(inGuild(interaction), interaction.user, {
						action: "giveaway.reroll",
						summary: `Drew new winners for ${giveaway.prize}, who get ${giftName(giveaway.gift) ?? ""} too`,
					});
				}

				await reply(interaction, {
					embeds: [
						successEmbed(
							replacing === null
								? `Drew new winners for ${prizeOf(giveaway)}.`
								: `Drew somebody new for ${prizeOf(giveaway)} in place of <@${replacing}>.`,
						),
					],
				});
			},
		},
		{
			name: "delete",
			description: "Deletes a giveaway and its message, without drawing anybody.",
			options: [WHICH],
			async run(interaction, client) {
				const giveaway = await giveawayHere(interaction);
				await deleteGiveaway(client, inGuild(interaction).id, giveaway.id);

				await reply(interaction, { embeds: [successEmbed(`Deleted the giveaway for ${prizeOf(giveaway)}.`)] });
			},
		},
	],

	async autocomplete(interaction, client) {
		const guildId = interaction.guildId;
		if (guildId === null) {
			await interaction.respond([]);
			return;
		}

		if (interaction.options.getSubcommand(false) === "start") {
			const offered =
				!client.featuresOff.has("economy") &&
				interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) === true;
			await interaction.respond(prizeChoices(interaction.options.getFocused(), offered));
			return;
		}

		const statuses = OFFERED[interaction.options.getSubcommand(false) ?? ""];
		const typed = interaction.options.getFocused().trim().toLowerCase();
		const offered = (await listGiveaways(client, guildId))
			.filter((row) => statuses?.includes(row.status) ?? true)
			.filter((row) => row.prize.toLowerCase().includes(typed) || row.messageId?.startsWith(typed) === true)
			.slice(0, 25);

		await interaction.respond(
			offered.map((row) => ({
				name: `${truncate(row.prize, 80)} · ${WORDS[row.status]}`,
				value: row.id,
			})),
		);
	},
});
