import { ChannelType, GuildExplicitContentFilter, GuildNSFWLevel, GuildVerificationLevel } from "discord.js";
import { defineCommand, inGuild } from "@core/command";
import { card, fact, iconFact, reply, withoutPings } from "@lib/discord";
import { capitalise, discordTime, escapeMarkdown, formatNumber, titleCase } from "@lib/format";
import { readMemberCounts } from "@lib/info";

const TEXT_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum];
const VOICE_TYPES = [ChannelType.GuildVoice, ChannelType.GuildStageVoice];
const THREAD_TYPES = [ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.AnnouncementThread];

/** The highest roles shown; the rest are counted, since a list cut mid-mention reads as a raw ID. */
const ROLES_SHOWN = 20;

const FILTER_TEXT: Record<GuildExplicitContentFilter, string> = {
	[GuildExplicitContentFilter.Disabled]: "nobody",
	[GuildExplicitContentFilter.MembersWithoutRoles]: "members without a role",
	[GuildExplicitContentFilter.AllMembers]: "everybody",
};

const NSFW_TEXT: Record<GuildNSFWLevel, string> = {
	[GuildNSFWLevel.Default]: "Not reviewed",
	[GuildNSFWLevel.Explicit]: "Explicit",
	[GuildNSFWLevel.Safe]: "Safe",
	[GuildNSFWLevel.AgeRestricted]: "18 and over",
};

export default defineCommand({
	name: "server-info",
	description: "Displays information about this server.",
	category: "info",
	private: true,
	aliases: ["server", "guildinfo", "member-count"],
	guildOnly: true,

	async run(interaction) {
		const guild = inGuild(interaction);

		await interaction.deferReply();
		const { total, people, bots, joinedDay, joinedWeek } = await readMemberCounts(guild);

		const count = (types: ChannelType[]): number =>
			guild.channels.cache.filter((channel) => types.includes(channel.type)).size;

		const roles = guild.roles.cache.filter((role) => role.name !== "@everyone").sort((a, b) => b.position - a.position);

		const icon = guild.iconURL({ size: 1024 });
		const banner = guild.bannerURL({ size: 1024 });
		const name = escapeMarkdown(guild.name);
		const boosts = guild.premiumSubscriptionCount ?? 0;
		const emojis = guild.emojis.cache.size;
		const [text, voice, categories, threads] = [
			count(TEXT_TYPES),
			count(VOICE_TYPES),
			count([ChannelType.GuildCategory]),
			count(THREAD_TYPES),
		];
		const animated = guild.emojis.cache.filter((emoji) => emoji.animated).size;

		await reply(
			interaction,
			withoutPings(
				card({
					category: "info",
					icon: "home",
					title: name,
					headline: [guild.description],
					thumbnail: icon === null ? undefined : { url: icon, description: `${guild.name}'s icon` },
					sections: [
						{
							lines: [
								iconFact("crown", "Owner", `<@${guild.ownerId}>`),
								iconFact(
									"clock",
									"Created",
									`${discordTime(guild.createdAt, "D")} · ${discordTime(guild.createdAt, "R")}`,
								),
								iconFact("globe", "Language", localeName(guild.preferredLocale)),
								iconFact(
									"mail",
									"Own link",
									guild.vanityURLCode === null ? "None" : `discord.gg/${guild.vanityURLCode}`,
								),
							],
						},
						{
							lines: [
								iconFact(
									"community",
									"Members",
									`${formatNumber(total)} · ${formatNumber(people)} people, ${formatNumber(bots)} bots`,
								),
								iconFact(
									"plus",
									"Joined",
									`${formatNumber(joinedDay)} in the last 24 hours, ${formatNumber(joinedWeek)} in the last 7 days`,
								),
								iconFact("star", "Boosts", `${formatNumber(boosts)} · level ${String(guild.premiumTier)}`),
								iconFact(
									"chat",
									"Channels",
									`${formatNumber(text)} text, ${formatNumber(voice)} voice, in ${formatNumber(categories)} ${categories === 1 ? "category" : "categories"}`,
								),
								iconFact("reply", "Open threads", formatNumber(threads)),
								iconFact(
									"image",
									"Emojis",
									`${formatNumber(emojis - animated)} still, ${formatNumber(animated)} animated`,
								),
								iconFact("tag", "Stickers", formatNumber(guild.stickers.cache.size)),
							],
						},
						{
							icon: "shield",
							title: "Safety",
							lines: [
								fact("Verification", titleCase(GuildVerificationLevel[guild.verificationLevel])),
								fact("Scans pictures from", FILTER_TEXT[guild.explicitContentFilter]),
								fact("Age rating", NSFW_TEXT[guild.nsfwLevel]),
							],
						},
						{
							icon: "check",
							title: "Switched on",
							lines: [guild.features.map(featureName).join(" · ")],
						},
						{
							icon: "tag",
							title: `Roles (${formatNumber(roles.size)})`,
							lines: [rolesLine(roles.map((role) => role.toString()))],
						},
					],
					image: banner === null ? undefined : { url: banner, description: `${guild.name}'s banner` },
					hint: `Server ID ${guild.id}`,
				}),
			),
		);
	},
});

function localeName(locale: string): string {
	try {
		return new Intl.DisplayNames(["en"], { type: "language" }).of(locale) ?? locale;
	} catch {
		return locale;
	}
}

/** Discord's own names for the few whose code name says something else. */
const FEATURE_NAMES: Partial<Record<string, string>> = {
	NEWS: "Announcement channels",
	AUTO_MODERATION: "AutoMod",
	COMMUNITY: "Community",
	WELCOME_SCREEN_ENABLED: "Welcome screen",
	INVITE_SPLASH: "Invite background",
	VANITY_URL: "Own link",
	MEMBER_VERIFICATION_GATE_ENABLED: "Rules screening",
	PREVIEW_ENABLED: "Preview before joining",
};

function featureName(feature: string): string {
	return FEATURE_NAMES[feature] ?? capitalise(feature.replaceAll("_", " ").toLowerCase());
}

function rolesLine(roles: readonly string[]): string {
	const hidden = roles.length - ROLES_SHOWN;
	return roles.slice(0, ROLES_SHOWN).join(" ") + (hidden > 0 ? ` and ${formatNumber(hidden)} more` : "");
}
