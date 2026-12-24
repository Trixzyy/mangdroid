import {
	type ActionRowBuilder,
	ButtonStyle,
	Collection,
	type EmbedBuilder,
	type GuildMember,
	type MessageActionRowComponentBuilder,
	type Role,
	type User,
} from "discord.js";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { groupsOf, iconFact, linesOf } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { embed } from "@lib/discord/embeds.util";
import { discordTime, escapeMarkdown } from "@lib/format/format.util";

const ROLES_SHOWN = 20;

export function avatarEmbed(user: User): EmbedBuilder {
	const url = user.displayAvatarURL({ size: 1024 });
	return embed({
		category: "info",
		icon: "image",
		title: `${escapeMarkdown(user.username)}'s avatar`,
		url,
		image: url,
	});
}

export async function bannerEmbed(user: User): Promise<EmbedBuilder> {
	const fetched = await user.fetch(true);
	const url = fetched.bannerURL({ size: 1024 });

	if (url === null || url === undefined) {
		return embed({
			category: "info",
			icon: "image",
			title: `${escapeMarkdown(user.username)}'s banner`,
			description: "This user does not have a banner.",
		});
	}

	return embed({
		category: "info",
		icon: "image",
		title: `${escapeMarkdown(user.username)}'s banner`,
		url,
		image: url,
	});
}

/** How long ago, with the day beside it. */
function when(at: Date): string {
	return `${discordTime(at, "R")} · ${discordTime(at, "D")}`;
}

export function userInfoEmbed(user: User, member: GuildMember | null): EmbedBuilder {
	// The @everyone role shares the server's id, and every member holds it.
	const roles = (member?.roles.cache.filter((role) => role.id !== member.guild.id) ?? new Collection<string, Role>())
		.sort((a, b) => b.position - a.position)
		.map((role) => role.toString());
	const hidden = roles.length - ROLES_SHOWN;

	const description = groupsOf(
		linesOf(
			`${user.toString()} · ${escapeMarkdown(user.username)}${user.bot ? " · **Bot**" : ""}`,
			// A nickname is whatever its member typed, a link included, and this card is the bot vouching for it.
			iconFact("pencil", "Nickname", member?.nickname ? escapeMarkdown(member.nickname) : null),
		),
		linesOf(
			iconFact("community", "Joined", member?.joinedAt ? when(member.joinedAt) : null),
			iconFact("clock", "Account made", when(user.createdAt)),
			iconFact("star", "Boosting since", member?.premiumSince ? when(member.premiumSince) : null),
		),
		roles.length > 0 &&
			`### ${icon("tag")} Roles (${String(roles.length)})\n${roles.slice(0, ROLES_SHOWN).join(" ")}${hidden > 0 ? ` and ${String(hidden)} more` : ""}`,
	);

	return embed({
		category: "info",
		icon: "community",
		title: escapeMarkdown(user.displayName),
		description,
		thumbnail: user.displayAvatarURL({ size: 512 }),
		footer: `User ID: ${user.id}`,
	});
}

const VIEWS = { info: "User info", avatar: "Avatar", banner: "Banner" } as const;

/** The three views of one person, with the one on show lit and out of reach. */
export function userInfoControls(
	shown: keyof typeof VIEWS,
	targetId: string,
	ownerId: string,
): ActionRowBuilder<MessageActionRowComponentBuilder> {
	return row(
		...(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((view) =>
			button({
				id: customId("userinfo", view, targetId, ownerId),
				label: VIEWS[view],
				style: view === shown ? ButtonStyle.Primary : ButtonStyle.Secondary,
				disabled: view === shown,
			}),
		),
	);
}
