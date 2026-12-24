import { ChannelType, GuildExplicitContentFilter, GuildNSFWLevel, GuildVerificationLevel } from "discord.js";
import { defineCommand, inGuild } from "@core/command";
import { card, fact, factsInline, reply, withoutPings } from "@lib/discord";
import { discordTime, escapeMarkdown, formatNumber, titleCase } from "@lib/format";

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

export default defineCommand({
	name: "server-info",
	description: "Displays information about this server.",
	category: "info",
	private: true,
	aliases: ["server", "guildinfo"],
	guildOnly: true,

	async run(interaction) {
		const guild = inGuild(interaction);

		await interaction.deferReply();
		await guild.members.fetch().catch(() => null);

		const bots = guild.members.cache.filter((member) => member.user.bot).size;
		const humans = guild.memberCount - bots;

		const count = (types: ChannelType[]): number =>
			guild.channels.cache.filter((channel) => types.includes(channel.type)).size;

		const roles = guild.roles.cache.filter((role) => role.name !== "@everyone").sort((a, b) => b.position - a.position);

		const icon = guild.iconURL({ size: 1024 });
		const banner = guild.bannerURL({ size: 1024 });
		const name = escapeMarkdown(guild.name);
		const boosts = guild.premiumSubscriptionCount ?? 0;
		const animated = guild.emojis.cache.filter((emoji) => emoji.animated).size;

		await reply(
			interaction,
			withoutPings(
				card({
					category: "info",
					title: name,
					headline: [
						`**${formatNumber(guild.memberCount)} members**, ${formatNumber(humans)} people and ${formatNumber(bots)} bots`,
						guild.description,
					],
					thumbnail: icon === null ? undefined : { url: icon, description: `${guild.name}'s icon` },
					sections: [
						{
							lines: [
								fact("Owner", `<@${guild.ownerId}>`),
								fact("Created", discordTime(guild.createdAt, "R")),
								fact("Boosts", boosts > 0 && `${formatNumber(boosts)} · level ${String(guild.premiumTier)}`),
								fact("Own link", guild.vanityURLCode !== null && `discord.gg/${guild.vanityURLCode}`),
								fact("Language", localeName(guild.preferredLocale)),
							],
						},
						{
							icon: "chat",
							title: "What is in it",
							lines: [
								factsInline(
									countOf(count(TEXT_TYPES), "text channel"),
									countOf(count(VOICE_TYPES), "voice channel"),
									countOf(count([ChannelType.GuildCategory]), "category", "categories"),
									countOf(count(THREAD_TYPES), "open thread"),
								),
								factsInline(
									countOf(guild.emojis.cache.size, "emoji") + (animated > 0 ? `, ${String(animated)} animated` : ""),
									countOf(guild.stickers.cache.size, "sticker"),
								),
							],
						},
						{
							icon: "shield",
							title: "Safety",
							lines: [
								fact("Verification", titleCase(GuildVerificationLevel[guild.verificationLevel])),
								fact("Filters pictures from", FILTER_TEXT[guild.explicitContentFilter]),
								fact(
									"Age level",
									guild.nsfwLevel !== GuildNSFWLevel.Default && titleCase(GuildNSFWLevel[guild.nsfwLevel]),
								),
							],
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

/** "3 text channels", or nothing for none. */
function countOf(count: number, one: string, many = `${one}s`): string {
	return count === 0 ? "" : `${formatNumber(count)} ${count === 1 ? one : many}`;
}

function rolesLine(roles: readonly string[]): string {
	const hidden = roles.length - ROLES_SHOWN;
	return roles.slice(0, ROLES_SHOWN).join(" ") + (hidden > 0 ? ` and ${formatNumber(hidden)} more` : "");
}
