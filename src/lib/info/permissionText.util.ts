import { PermissionFlagsBits, type PermissionsBitField } from "discord.js";
import { linesOf } from "@lib/discord/card.util";
import { humanisePermission } from "@lib/format/format.util";

type Flag = keyof typeof PermissionFlagsBits;

/** What changes a server or its members, so what a reader checking on somebody looks for first. */
const STAFF: ReadonlySet<Flag> = new Set<Flag>([
	"KickMembers",
	"BanMembers",
	"ModerateMembers",
	"ManageChannels",
	"ManageGuild",
	"ManageMessages",
	"ManageNicknames",
	"ManageRoles",
	"ManageWebhooks",
	"ManageGuildExpressions",
	"ManageEvents",
	"ManageThreads",
	"MentionEveryone",
	"MuteMembers",
	"DeafenMembers",
	"MoveMembers",
	"ViewAuditLog",
	"ViewGuildInsights",
]);

/** discord.js keeps an old name beside a new one for the same permission, and one of the two is enough. */
const FLAGS = (Object.keys(PermissionFlagsBits) as Flag[]).filter(
	(flag, index, all) =>
		all.findLastIndex((other) => PermissionFlagsBits[other] === PermissionFlagsBits[flag]) === index,
);

function named(flags: readonly Flag[]): string {
	return flags.map(humanisePermission).join(", ");
}

/** Staff powers first and everyday ones after, or one line for an administrator. */
export function allowedText(permissions: Readonly<PermissionsBitField>): string {
	if (permissions.has(PermissionFlagsBits.Administrator)) return "**Administrator**, so everything.";

	const held = FLAGS.filter((flag) => permissions.has(PermissionFlagsBits[flag]));
	if (held.length === 0) return "Nothing on its own.";
	const staff = held.filter((flag) => STAFF.has(flag));
	const everyday = held.filter((flag) => !STAFF.has(flag));
	return linesOf(
		staff.length > 0 && `**Staff** ${named(staff)}`,
		everyday.length > 0 && `**Everyday** ${named(everyday)}`,
	);
}

/** What is missing: each everyday permission, and each staff one only for somebody who holds some of them. */
export function deniedText(permissions: Readonly<PermissionsBitField>): string {
	if (permissions.has(PermissionFlagsBits.Administrator)) return "";
	const missing = FLAGS.filter((flag) => flag !== "Administrator" && !permissions.has(PermissionFlagsBits[flag]));
	const staff = missing.filter((flag) => STAFF.has(flag));
	const everyday = missing.filter((flag) => !STAFF.has(flag));
	return linesOf(
		staff.length === STAFF.size ? "**Staff** none of it" : staff.length > 0 && `**Staff** ${named(staff)}`,
		everyday.length > 0 && `**Everyday** ${named(everyday)}`,
	);
}
