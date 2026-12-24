import { ChannelType, GuildExplicitContentFilter, GuildNSFWLevel, GuildVerificationLevel } from "discord.js";
import { defineCommand, inGuild } from "@core/command";
import { icon } from "@core/emoji";
import { embed, reply } from "@lib/discord";
import { discordTime, escapeMarkdown, formatNumber, titleCase, truncate } from "@lib/format";

const TEXT_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum];
const VOICE_TYPES = [ChannelType.GuildVoice, ChannelType.GuildStageVoice];
const THREAD_TYPES = [ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.AnnouncementThread];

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

		const builder = embed({
			category: "info",
			title: escapeMarkdown(guild.name),
			description: guild.description ?? "No description set.",
			fields: [
				{
					name: "General",
					value: [
						`${icon("clock")} **Created** ${discordTime(guild.createdAt, "R")}`,
						`${icon("hash")} **ID** ${guild.id}`,
						`${icon("crown")} **Owner** <@${guild.ownerId}>`,
						`${icon("globe")} **Language** ${localeName(guild.preferredLocale)}`,
						`${icon("globe")} **Vanity URL** ${guild.vanityURLCode ?? "None"}`,
					].join("\n"),
				},
				{
					name: "Security",
					value: [
						`${icon("shield")} **Explicit filter** ${titleCase(GuildExplicitContentFilter[guild.explicitContentFilter])}`,
						`${icon("shield")} **NSFW level** ${titleCase(GuildNSFWLevel[guild.nsfwLevel])}`,
						`${icon("lock")} **Verification** ${titleCase(GuildVerificationLevel[guild.verificationLevel])}`,
					].join("\n"),
					inline: true,
				},
				{
					name: `Members (${formatNumber(guild.memberCount)})`,
					value: [
						`${icon("community")} **People** ${formatNumber(humans)}`,
						`${icon("chart")} **Bots** ${formatNumber(bots)}`,
					].join("\n"),
					inline: true,
				},
				{
					name: "Boosts",
					value: [
						`${icon("levelup")} **Tier** ${guild.premiumTier}`,
						`${icon("star")} **Boosts** ${guild.premiumSubscriptionCount ?? 0}`,
					].join("\n"),
					inline: true,
				},
				{
					name: `Channels (${guild.channels.cache.size})`,
					value: [
						`${icon("chat")} **Text** ${count(TEXT_TYPES)}`,
						`${icon("volume_up")} **Voice** ${count(VOICE_TYPES)}`,
						`${icon("chat")} **Threads** ${count(THREAD_TYPES)}`,
						`${icon("book")} **Categories** ${count([ChannelType.GuildCategory])}`,
					].join("\n"),
					inline: true,
				},
				{
					name: `Emojis & stickers (${guild.emojis.cache.size + guild.stickers.cache.size})`,
					value: [
						`${icon("image")} **Animated** ${guild.emojis.cache.filter((emoji) => emoji.animated).size}`,
						`${icon("image")} **Static** ${guild.emojis.cache.filter((emoji) => !emoji.animated).size}`,
						`${icon("tag")} **Stickers** ${guild.stickers.cache.size}`,
					].join("\n"),
					inline: true,
				},
				{
					name: "Features",
					value: truncate(guild.features.map((feature) => `- ${titleCase(feature)}`).join("\n") || "None", 1_000),
					inline: true,
				},
				{
					name: `Roles (${roles.size})`,
					value: truncate(roles.map((role) => role.toString()).join(" ") || "None", 1_000),
				},
			],
			footer: `${guild.name} • ${guild.id}`,
			...(guild.iconURL() !== null ? { thumbnail: guild.iconURL({ size: 1024 })! } : {}),
			...(guild.bannerURL() !== null ? { image: guild.bannerURL({ size: 1024 })! } : {}),
		});

		await reply(interaction, { embeds: [builder] });
	},
});

function localeName(locale: string): string {
	try {
		return new Intl.DisplayNames(["en"], { type: "language" }).of(locale) ?? locale;
	} catch {
		return locale;
	}
}
