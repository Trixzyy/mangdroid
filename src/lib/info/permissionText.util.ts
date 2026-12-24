import { PermissionFlagsBits, type PermissionsBitField } from "discord.js";
import { type IconName } from "@config/icons";
import { icon } from "@core/emoji";
import { groupsOf } from "@lib/discord/card.util";
import { capitalise, humanisePermission } from "@lib/format/format.util";

type Flag = keyof typeof PermissionFlagsBits;

/** Permissions by what they are about, so a reader goes to the group they came for. Anything Discord adds later lands in the last. */
const GROUPS: readonly { icon: IconName; title: string; flags: readonly Flag[] }[] = [
	{
		icon: "settings",
		title: "Running the server",
		flags: [
			"Administrator",
			"ManageGuild",
			"ManageRoles",
			"ManageChannels",
			"ManageWebhooks",
			"ManageGuildExpressions",
			"CreateGuildExpressions",
			"ManageEvents",
			"CreateEvents",
			"ViewAuditLog",
			"ViewGuildInsights",
			"ViewCreatorMonetizationAnalytics",
		],
	},
	{
		icon: "shield",
		title: "Moderating",
		flags: [
			"KickMembers",
			"BanMembers",
			"ModerateMembers",
			"ManageMessages",
			"ManageThreads",
			"ManageNicknames",
			"MuteMembers",
			"DeafenMembers",
			"MoveMembers",
		],
	},
	{
		icon: "volume_up",
		title: "Voice",
		flags: [
			"Connect",
			"Speak",
			"Stream",
			"UseVAD",
			"PrioritySpeaker",
			"RequestToSpeak",
			"UseSoundboard",
			"UseExternalSounds",
			"SetVoiceChannelStatus",
		],
	},
	{ icon: "chat", title: "Chatting and everything else", flags: [] },
];

/** discord.js keeps an old name beside a new one for the same permission, and one of the two is enough. */
const FLAGS = (Object.keys(PermissionFlagsBits) as Flag[]).filter(
	(flag, index, all) =>
		all.findLastIndex((other) => PermissionFlagsBits[other] === PermissionFlagsBits[flag]) === index,
);

const GROUPED = GROUPS.map(({ flags, ...group }) => ({
	...group,
	flags:
		flags.length > 0
			? FLAGS.filter((flag) => flags.includes(flag))
			: FLAGS.filter((flag) => !GROUPS.some((other) => other.flags.includes(flag))),
}));

function named(flags: readonly Flag[]): string {
	return flags.map((flag) => `\`${capitalise(humanisePermission(flag))}\``).join(" ");
}

/** "**9** of 53 permissions", or that an administrator needs none of the others. */
export function permissionCount(permissions: Readonly<PermissionsBitField>): string {
	if (permissions.has(PermissionFlagsBits.Administrator)) return "**Administrator**, which allows everything.";
	const held = FLAGS.filter((flag) => permissions.has(PermissionFlagsBits[flag])).length;
	return `**${String(held)}** of ${String(FLAGS.length)} permissions`;
}

/** One section a group: what is allowed, and with `missing` what is not. An administrator has the rest anyway. */
export function permissionSections(
	permissions: Readonly<PermissionsBitField>,
	{ missing }: { missing: boolean },
): { icon: IconName; title: string; lines: string[] }[] {
	if (permissions.has(PermissionFlagsBits.Administrator)) return [];

	return GROUPED.map(({ flags, ...group }) => {
		const held = flags.filter((flag) => permissions.has(PermissionFlagsBits[flag]));
		const lacking = missing ? flags.filter((flag) => !held.includes(flag)) : [];
		return {
			...group,
			lines: [
				groupsOf(
					held.length > 0 && `${icon("check")} ${named(held)}`,
					lacking.length > 0 && `${icon("cross")} ${named(lacking)}`,
				),
			],
		};
	});
}
