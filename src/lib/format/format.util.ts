import { escapeMarkdown as djsEscapeMarkdown } from "discord.js";
import { CURRENCY, DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS } from "@config/constants";
import { animatedInlineIcon, inlineIcon } from "@core/emoji";
import { DELETED_USER_ID, DELETED_USER_NAME } from "@testify/shared";

/** Compact duration: "2h 5m 3s". */
export function formatDuration(ms: number): string {
	if (!Number.isFinite(ms) || ms <= 0) return "0s";

	const days = Math.floor(ms / DAY_MS);
	const hours = Math.floor((ms % DAY_MS) / HOUR_MS);
	const minutes = Math.floor((ms % HOUR_MS) / MINUTE_MS);
	const seconds = Math.floor((ms % MINUTE_MS) / SECOND_MS);

	const parts: string[] = [];
	if (days > 0) parts.push(`${days}d`);
	if (hours > 0) parts.push(`${hours}h`);
	if (minutes > 0) parts.push(`${minutes}m`);
	if (seconds > 0 || parts.length === 0) parts.push(`${seconds}s`);
	return parts.join(" ");
}

/** Clock duration: "3:07", "1:02:03" — a position within a track rather than a span of time. */
export function formatClock(ms: number): string {
	if (!Number.isFinite(ms) || ms <= 0) return "0:00";

	const total = Math.floor(ms / SECOND_MS);
	const hours = Math.floor(total / (HOUR_MS / SECOND_MS));
	const minutes = Math.floor((total % (HOUR_MS / SECOND_MS)) / (MINUTE_MS / SECOND_MS));
	const seconds = total % (MINUTE_MS / SECOND_MS);
	const pad = (value: number): string => String(value).padStart(2, "0");

	return hours > 0 ? `${String(hours)}:${pad(minutes)}:${pad(seconds)}` : `${String(minutes)}:${pad(seconds)}`;
}

/** Prose duration: "2 hours, 5 minutes". */
export function formatDurationLong(ms: number): string {
	if (!Number.isFinite(ms) || ms <= 0) return "0 seconds";

	const units: [number, string][] = [
		[DAY_MS, "day"],
		[HOUR_MS, "hour"],
		[MINUTE_MS, "minute"],
		[SECOND_MS, "second"],
	];

	const parts: string[] = [];
	let remaining = ms;
	for (const [size, label] of units) {
		const value = Math.floor(remaining / size);
		remaining %= size;
		if (value > 0) parts.push(`${value} ${label}${value === 1 ? "" : "s"}`);
	}
	return parts.length > 0 ? parts.join(", ") : "0 seconds";
}

export function formatUptime(startedAt: number, now: number = Date.now()): string {
	return formatDurationLong(now - startedAt);
}

export function ordinal(n: number): string {
	const abs = Math.abs(Math.trunc(n));
	const lastTwo = abs % 100;
	if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
	switch (abs % 10) {
		case 1:
			return `${n}st`;
		case 2:
			return `${n}nd`;
		case 3:
			return `${n}rd`;
		default:
			return `${n}th`;
	}
}

export function formatNumber(n: number): string {
	return n.toLocaleString("en-US");
}

/** "1,250 mesos", or "1 meso", for text that cannot show an icon: a title, a label or an option. */
export function mesosText(amount: number): string {
	return `${formatNumber(amount)} ${amount === 1 ? CURRENCY.singular : CURRENCY.plural}`;
}

export interface MesosLook {
	readonly bold?: boolean;
	/** The coloured mesos glyph before it, only on a section's headline figure; `animated` for a reward. */
	readonly icon?: boolean | "animated";
}

/** An amount of money: "**200,000** mesos", led by the mesos glyph only where `icon` asks for it. */
export function formatMesos(amount: number, { bold = false, icon = false }: MesosLook = {}): string {
	const number = bold ? `**${formatNumber(amount)}**` : formatNumber(amount);
	const glyph =
		icon === "animated" ? `${animatedInlineIcon(CURRENCY.icon)} ` : icon ? `${inlineIcon(CURRENCY.icon)} ` : "";
	return `${glyph}${number} ${amount === 1 ? CURRENCY.singular : CURRENCY.plural}`;
}

export function formatBytes(bytes: number): string {
	const units = ["B", "KB", "MB", "GB", "TB"];
	let value = Math.max(0, bytes);
	let unit = 0;
	while (value >= 1_024 && unit < units.length - 1) {
		value /= 1_024;
		unit += 1;
	}
	return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

type TimestampStyle = "t" | "T" | "d" | "D" | "f" | "F" | "R";

/** A mention, or the placeholder name for somebody who deleted their data, whose id would render as nobody. */
export function mentionOf(userId: string): string {
	return userId === DELETED_USER_ID ? DELETED_USER_NAME : `<@${userId}>`;
}

/** Discord renders these in each viewer's own locale and timezone, and keeps them live. */
export function discordTime(date: Date | number, style: TimestampStyle = "f"): string {
	const seconds = Math.floor((date instanceof Date ? date.getTime() : date) / 1_000);
	return `<t:${seconds}:${style}>`;
}

/** Quotes every line, so a `#` or a list in somebody's text cannot turn into the bot's own heading. */
export function blockquote(text: string): string {
	return text
		.split("\n")
		.map((line) => `> ${line}`)
		.join("\n");
}

/** Cut by code point, so a cut never leaves half an emoji behind; half of one in an audit reason throws. */
export function clip(text: string, max: number): string {
	if (text.length <= max) return text;
	const cut = text.slice(0, max);
	return /[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut;
}

export function truncate(text: string, max: number): string {
	if (text.length <= max) return text;
	return `${clip(text, Math.max(0, max - 1))}…`;
}

/**
 * discord.js leaves headings and lists alone by default, and a name can be either. Its own link escape marks only the
 * first of two links on a line, so every bracket is escaped here instead: no link can start at an escaped one.
 */
export function escapeMarkdown(text: string): string {
	return djsEscapeMarkdown(text, { heading: true, bulletedList: true, numberedList: true }).replaceAll("[", "\\[");
}

/** Fenced so that a backtick in the text does not end the code early. */
export function inlineCode(text: string): string {
	if (!text.includes("`")) return `\`${text}\``;
	const fence = /(?<!`)`(?!`)/.test(text) ? "``" : "`";
	return `${fence} ${text} ${fence}`;
}

export function capitalise(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

export function yesNo(on: boolean): string {
	return on ? "Yes" : "No";
}

export function titleCase(text: string): string {
	return text
		.split(/[\s_-]+/)
		.filter(Boolean)
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
		.join(" ");
}

/** The few whose code name is not what Discord's own settings call them. */
const PERMISSION_NAMES: Partial<Record<string, string>> = {
	ManageGuild: "manage server",
	ViewGuildInsights: "view server insights",
	ManageGuildExpressions: "manage emojis and stickers",
	CreateGuildExpressions: "create emojis and stickers",
	SendTTSMessages: "send text-to-speech messages",
	Stream: "share their screen",
	UseVAD: "use voice activity",
	ModerateMembers: "time out members",
};

/** "MANAGE_ROLES" / "ManageRoles" → "manage roles", for permission listings. */
export function humanisePermission(flag: string): string {
	const named = PERMISSION_NAMES[flag];
	if (named !== undefined) return named;
	return flag
		.replace(/_/g, " ")
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.toLowerCase()
		.trim();
}

export function progressBar(value: number, total: number, size = 20): string {
	if (total <= 0) return "▬".repeat(size);
	const ratio = Math.min(1, Math.max(0, value / total));
	const position = Math.min(size - 1, Math.floor(ratio * size));
	return `${"▬".repeat(position)}●${"▬".repeat(size - position - 1)}`;
}
