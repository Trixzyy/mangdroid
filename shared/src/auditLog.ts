import { z } from "zod";
import { snowflake } from "./schemas";

export const AUDIT_EVENTS = [
	"messageDelete",
	"messageUpdate",
	"channelCreate",
	"channelDelete",
	"channelUpdate",
	"roleCreate",
	"roleDelete",
	"roleUpdate",
	"memberJoin",
	"memberLeave",
	"memberUpdate",
	"banAdd",
	"banRemove",
	"emojiUpdate",
	"guildUpdate",
	"inviteUpdate",
	"threadUpdate",
	"voiceUpdate",
	"messageBulkDelete",
] as const;

export type AuditEvent = (typeof AUDIT_EVENTS)[number];

export const AUDIT_GROUPS = ["Messages", "Channels", "Roles", "Members", "Server"] as const;

export type AuditGroup = (typeof AUDIT_GROUPS)[number];

export const AUDIT_EVENT_GROUP: Record<AuditEvent, AuditGroup> = {
	messageDelete: "Messages",
	messageUpdate: "Messages",
	channelCreate: "Channels",
	channelDelete: "Channels",
	channelUpdate: "Channels",
	roleCreate: "Roles",
	roleDelete: "Roles",
	roleUpdate: "Roles",
	memberJoin: "Members",
	memberLeave: "Members",
	memberUpdate: "Members",
	banAdd: "Members",
	banRemove: "Members",
	emojiUpdate: "Server",
	guildUpdate: "Server",
	inviteUpdate: "Server",
	threadUpdate: "Channels",
	voiceUpdate: "Members",
	messageBulkDelete: "Messages",
};

export function isAuditEvent(value: string): value is AuditEvent {
	return (AUDIT_EVENTS as readonly string[]).includes(value);
}

export function auditEventsIn(group: AuditGroup): AuditEvent[] {
	return AUDIT_EVENTS.filter((event) => AUDIT_EVENT_GROUP[event] === group);
}

/** Expands the stored `all` shorthand so a menu or a checklist can tick each option. */
export function resolveEnabled(enabled: string[]): AuditEvent[] {
	if (enabled.includes("all")) return [...AUDIT_EVENTS];

	return enabled.filter(isAuditEvent);
}

/** Collapses a full selection to `all`, so events added later are logged too. */
export function collapseEnabled(events: AuditEvent[]): string[] {
	return events.length === AUDIT_EVENTS.length ? ["all"] : events;
}

export interface AuditLogConfigResponse {
	/** False when no record exists at all, which is how the bot stores "off". */
	enabled: boolean;
	channelId: string | null;
	events: AuditEvent[];
	/** True when the guild is on the `all` shorthand, and so opted in to events added later. */
	all: boolean;
}

export const auditLogPutSchema = z.object({
	enabled: z.boolean(),
	channelId: snowflake.nullable(),
	events: z.array(z.enum(AUDIT_EVENTS)).max(AUDIT_EVENTS.length),
});

export type AuditLogPut = z.infer<typeof auditLogPutSchema>;

export function auditLogChanged(saved: AuditLogConfigResponse, draft: AuditLogPut): boolean {
	if (saved.enabled !== draft.enabled || saved.channelId !== draft.channelId) return true;

	return saved.events.length !== draft.events.length || draft.events.some((event) => !saved.events.includes(event));
}

/** What can be copied when it is posted and re-posted to the log when it is deleted. */
export const AUDIT_MEDIA_KINDS = ["image", "gif", "voice", "video", "audio"] as const;

export type AuditMediaKind = (typeof AUDIT_MEDIA_KINDS)[number];

export const AUDIT_MEDIA_CHANNEL_MODES = ["all", "only", "except"] as const;

export type AuditMediaChannelMode = (typeof AUDIT_MEDIA_CHANNEL_MODES)[number];

export const AUDIT_MEDIA_LIMITS = {
	maxMbChoices: [1, 4, 8, 25, 50],
	keepMinutesChoices: [15, 60, 360, 1_440],
	maxChannels: 25,
	/** Held for one server at once; the oldest goes first past it. */
	perServerMb: 100,
	/** Discord takes ten files on one message. */
	filesPerEntry: 10,
} as const;

export interface AuditMediaSettings {
	enabled: boolean;
	kinds: AuditMediaKind[];
	maxMb: number;
	channelMode: AuditMediaChannelMode;
	channelIds: string[];
	keepMinutes: number;
}

export const AUDIT_MEDIA_DEFAULTS: AuditMediaSettings = {
	enabled: false,
	kinds: ["image", "gif", "voice"],
	maxMb: 8,
	channelMode: "all",
	channelIds: [],
	keepMinutes: 60,
};

const offered = <T>(list: readonly T[], value: unknown): value is T => list.includes(value as T);

/** What is stored, with anything no list offers read as the default, so a hand-edited record cannot widen it. */
export function auditMediaOf(
	stored: Partial<Record<keyof AuditMediaSettings, unknown>> | null | undefined,
): AuditMediaSettings {
	const value = stored ?? {};
	const kinds = Array.isArray(value.kinds) ? value.kinds.filter((kind) => offered(AUDIT_MEDIA_KINDS, kind)) : [];
	const channelIds = Array.isArray(value.channelIds)
		? value.channelIds.filter((id): id is string => typeof id === "string" && /^\d{17,20}$/.test(id))
		: [];
	return {
		enabled: value.enabled === true,
		kinds: kinds.length > 0 ? [...new Set(kinds)] : [...AUDIT_MEDIA_DEFAULTS.kinds],
		maxMb: offered(AUDIT_MEDIA_LIMITS.maxMbChoices, value.maxMb) ? value.maxMb : AUDIT_MEDIA_DEFAULTS.maxMb,
		channelMode: offered(AUDIT_MEDIA_CHANNEL_MODES, value.channelMode)
			? value.channelMode
			: AUDIT_MEDIA_DEFAULTS.channelMode,
		channelIds: channelIds.slice(0, AUDIT_MEDIA_LIMITS.maxChannels),
		keepMinutes: offered(AUDIT_MEDIA_LIMITS.keepMinutesChoices, value.keepMinutes)
			? value.keepMinutes
			: AUDIT_MEDIA_DEFAULTS.keepMinutes,
	};
}

/** Whether a message posted in this channel has its media copied. */
export function auditMediaCovers(settings: AuditMediaSettings, channelId: string): boolean {
	if (!settings.enabled) return false;
	if (settings.channelMode === "all") return true;
	const listed = settings.channelIds.includes(channelId);
	return settings.channelMode === "only" ? listed : !listed;
}

const choice = <T extends number>(list: readonly T[]) =>
	z.number().refine((value): value is T => list.includes(value as T), { message: "not_offered" });

export const auditMediaPutSchema = z.strictObject({
	enabled: z.boolean(),
	kinds: z.array(z.enum(AUDIT_MEDIA_KINDS)).min(1).max(AUDIT_MEDIA_KINDS.length),
	maxMb: choice(AUDIT_MEDIA_LIMITS.maxMbChoices),
	channelMode: z.enum(AUDIT_MEDIA_CHANNEL_MODES),
	channelIds: z.array(snowflake).max(AUDIT_MEDIA_LIMITS.maxChannels),
	keepMinutes: choice(AUDIT_MEDIA_LIMITS.keepMinutesChoices),
});

export interface AuditMediaResponse {
	/** False while the server has no audit log, when there is nowhere to re-post a copy. */
	available: boolean;
	media: AuditMediaSettings;
	/** The largest file the server can post, by its boost level. */
	uploadMb: number;
	/** False when the host set the bot's media memory to nothing. */
	hostAllows: boolean;
}

/** A Discord channel menu holds 25, and a category counts once for everything in it. */
export const AUDIT_IGNORE_LIMIT = 25;

/** The stored list, with anything that is not a channel id dropped; a record from before the list has none. */
export function auditIgnoredOf(stored: unknown): string[] {
	if (!Array.isArray(stored)) return [];
	const ids = stored.filter((id): id is string => typeof id === "string" && /^\d{17,20}$/.test(id));
	return [...new Set(ids)].slice(0, AUDIT_IGNORE_LIMIT);
}

export const auditIgnoredPutSchema = z.strictObject({
	channelIds: z.array(snowflake).max(AUDIT_IGNORE_LIMIT),
});

export type AuditIgnoredPut = z.infer<typeof auditIgnoredPutSchema>;

export interface AuditIgnorableChannel {
	id: string;
	name: string;
	category: boolean;
	parentId: string | null;
}

export interface AuditIgnoredResponse {
	/** False while the server has no audit log, when there is nothing to leave out of it. */
	available: boolean;
	/** The ignored channels the reader can see; a write sends the whole of this list. */
	channelIds: string[];
	/** Ignored channels the reader cannot see, which a write leaves as they are. */
	hidden: number;
	/** Every channel the reader could pick, each category followed by what is in it. */
	channels: AuditIgnorableChannel[];
}
