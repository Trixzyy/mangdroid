import {
	type APIInteractionGuildMember,
	ButtonStyle,
	type Guild,
	type GuildMember,
	PermissionFlagsBits,
} from "discord.js";
import { type BotLanguage } from "@config/languages";
import { theme } from "@config/theme";
import { customId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { iconData } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { forgetVerified, getVerifyConfig } from "@database/repositories/verificationRepository";
import { requirePostable } from "@lib/discord/channels.util";
import { button, row } from "@lib/discord/components.util";
import { embed } from "@lib/discord/embeds.util";
import { pickProblem } from "@lib/roles/roleReach.util";
import { type VerifyConfig } from "@lib/settings/settings.types";
import { type VerifyRejoin } from "@testify/shared";

/** What the Discord panel and the dashboard both do to verification, so neither can drift from the other. */

/** Discord refuses a role at or above the bot's own, and says nothing until the moment it has to grant it. */
export function roleTooHigh(guild: Guild, roleId: string | null): boolean {
	if (roleId === null) return false;

	const role = guild.roles.cache.get(roleId);
	const me = guild.members.me;
	if (role === undefined || me === null) return false;

	return role.managed || role.position >= me.roles.highest.position;
}

/** Posts the public panel, or edits the one already there, and answers with the message it left behind. */
export async function publishVerifyPanel(
	guild: Guild,
	config: VerifyConfig,
	language: BotLanguage = "en",
): Promise<string> {
	if (config.channelId === null) throw new UserFacingError("Pick a channel first.");

	const channel = await guild.channels.fetch(config.channelId).catch(() => null);
	if (channel?.isSendable() !== true || !channel.isTextBased()) {
		throw new UserFacingError("I cannot post in that channel any more. Pick another one.");
	}
	// Access can be taken away after the channel was picked, and Discord would refuse the post with "Missing Access".
	requirePostable(channel, language, [PermissionFlagsBits.EmbedLinks]);

	const icon = guild.iconURL();
	const payload = {
		embeds: [
			embed({
				category: "settings",
				title: `${theme.plainEmoji.verify} Verification`,
				description: config.message,
				...(icon === null ? {} : { thumbnail: icon }),
			}),
		],
		components: [
			row(
				button({
					id: customId("verify", "start"),
					label: "Verify",
					emoji: iconData("unlock"),
					style: ButtonStyle.Success,
				}),
			),
		],
	};

	if (config.messageId !== null) {
		const existing = await channel.messages.fetch(config.messageId).catch(() => null);
		if (existing !== null) {
			await existing.edit(payload);
			return existing.id;
		}
	}

	return (await channel.send(payload)).id;
}

export type VerifyStep = "verified" | "regrant" | "verify";

/** The role is what says somebody is verified; the record only lets a server hand it straight back to someone returning. */
export function verifyStepFor(holdsRole: boolean, recorded: boolean, rejoin: VerifyRejoin): VerifyStep {
	if (holdsRole) return "verified";
	return recorded && rejoin === "regrant" ? "regrant" : "verify";
}

/** Whether an interaction's member holds a role, whichever shape Discord sent the member in. */
export function memberHoldsRole(member: GuildMember | APIInteractionGuildMember | null, roleId: string): boolean {
	if (member === null) return false;
	return Array.isArray(member.roles) ? member.roles.includes(roleId) : member.roles.cache.has(roleId);
}

/** Gives a returning member the verified role back, when the server chose that and they verified before. */
export async function regrantOnJoin(client: TestifyClient, member: GuildMember): Promise<void> {
	const config = await getVerifyConfig(member.guild.id);
	if (config?.rejoin !== "regrant" || !config.verifiedIds.includes(member.id)) return;

	const problem = pickProblem(member.guild.roles.cache.get(config.roleId), member.guild);
	if (problem !== null) {
		client.logger.warn(
			{ guildId: member.guild.id, roleId: config.roleId },
			`[VERIFY] Could not give a returning member the verified role back. ${problem} Choose another with /verify.`,
		);
		return;
	}

	await member.roles.add(config.roleId, "Verified before, and the server gives the role back on return");
}

/** With "again", the record says nothing once they have gone, so it goes with them; "regrant" needs it kept. */
export async function forgetVerifiedLeaver(guildId: string, userId: string): Promise<void> {
	const config = await getVerifyConfig(guildId);
	if (config === null || config.rejoin === "regrant") return;

	await forgetVerified(guildId, userId);
}
