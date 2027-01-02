import { z } from "zod";
import { type IgnoredChannels } from "./ignoredChannels";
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

export function isAuditGroup(value: string): value is AuditGroup {
	return (AUDIT_GROUPS as readonly string[]).includes(value);
}

export function auditEventsIn(group: AuditGroup): AuditEvent[] {
	return AUDIT_EVENTS.filter((event) => AUDIT_EVENT_GROUP[event] === group);
}

/** Expands the stored `all` shorthand so a menu or a checklist can tick each option. */
export function resolveEnabled(enabled: string[]): AuditEvent[] {
	return AUDIT_EVENTS.filter((event) => enabled.includes("all") || enabled.includes(event));
}

/** Collapses a full selection to `all`, so events added later are logged too. */
export function collapseEnabled(events: AuditEvent[]): string[] {
	return events.length === AUDIT_EVENTS.length ? ["all"] : events;
}

/** What can be given a channel of its own. */
export const AUDIT_SCOPES = [...AUDIT_GROUPS, ...AUDIT_EVENTS] as const;

export type AuditScope = (typeof AUDIT_SCOPES)[number];

export interface AuditRoute {
	scope: AuditScope;
	channelId: string;
}

interface AuditChannels {
	channelId: string;
	routes: AuditRoute[];
}

export function isAuditScope(value: string): value is AuditScope {
	return (AUDIT_SCOPES as readonly string[]).includes(value);
}

export function auditRouteOf(routes: readonly AuditRoute[], scope: AuditScope): string | null {
	return routes.find((route) => route.scope === scope)?.channelId ?? null;
}

export function auditChannelFor(config: AuditChannels, event: AuditEvent): string {
	return (
		auditRouteOf(config.routes, event) ?? auditRouteOf(config.routes, AUDIT_EVENT_GROUP[event]) ?? config.channelId
	);
}

export function auditChannelsInUse(config: AuditChannels, events: readonly AuditEvent[]): string[] {
	return [...new Set(events.map((event) => auditChannelFor(config, event)))];
}

export function withAuditRoute(
	routes: readonly AuditRoute[],
	scope: AuditScope,
	channelId: string | null,
): AuditRoute[] {
	const next = routes.filter((route) => route.scope !== scope);
	if (channelId !== null) next.push({ scope, channelId });
	return next.sort((a, b) => AUDIT_SCOPES.indexOf(a.scope) - AUDIT_SCOPES.indexOf(b.scope));
}

export interface AuditChannelProblem {
	channelId: string;
	/** True when the channel has been deleted; otherwise `missing` names the permissions the bot lacks there. */
	gone: boolean;
	missing: string[];
}

export interface AuditLogConfigResponse {
	/** False when no record exists at all, which is how the bot stores "off". */
	enabled: boolean;
	channelId: string | null;
	events: AuditEvent[];
	/** True when the guild is on the `all` shorthand, and so opted in to events added later. */
	all: boolean;
	/** The groups and events with a channel of their own; everything else goes to `channelId`. */
	routes: AuditRoute[];
	problems: AuditChannelProblem[];
	/** False when the bot lacks View Audit Log, so a post cannot say who made the change. */
	namesActor: boolean;
}

export interface AuditLogTestResult {
	/** `reason` is why nothing arrived, in words to show as they are; null when the channel is gone, which says it all. */
	results: { channelId: string; delivered: boolean; reason: string | null }[];
}

export interface AuditLogDraft {
	enabled: boolean;
	channelId: string | null;
	events: AuditEvent[];
	routes: AuditRoute[];
}

/** Only what changes, so a channel deleted since is never sent back to be refused, and nobody else's change is undone. */
export const auditLogPatchSchema = z
	.object({
		enabled: z.boolean().optional(),
		channelId: snowflake.optional(),
		events: z.partialRecord(z.enum(AUDIT_EVENTS), z.boolean()).optional(),
		/** Null takes a scope's own channel away. */
		routes: z
			.array(z.object({ scope: z.enum(AUDIT_SCOPES), channelId: snowflake.nullable() }))
			.max(AUDIT_SCOPES.length)
			.refine((routes) => new Set(routes.map((route) => route.scope)).size === routes.length, "one channel each")
			.optional(),
	})
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type AuditLogPatch = z.infer<typeof auditLogPatchSchema>;

export const EVERY_AUDIT_EVENT: AuditLogPatch["events"] = Object.fromEntries(
	AUDIT_EVENTS.map((event) => [event, true]),
);

export function auditLogPatchOf(saved: AuditLogDraft, draft: AuditLogDraft): AuditLogPatch | null {
	const patch: AuditLogPatch = {};
	if (saved.enabled !== draft.enabled) patch.enabled = draft.enabled;
	if (draft.channelId !== null && saved.channelId !== draft.channelId) patch.channelId = draft.channelId;

	const switched = AUDIT_EVENTS.filter((event) => saved.events.includes(event) !== draft.events.includes(event));
	if (switched.length > 0) {
		patch.events = Object.fromEntries(switched.map((event) => [event, draft.events.includes(event)]));
	}

	const routes = AUDIT_SCOPES.flatMap((scope) => {
		const channelId = auditRouteOf(draft.routes, scope);
		return channelId === auditRouteOf(saved.routes, scope) ? [] : [{ scope, channelId }];
	});
	if (routes.length > 0) patch.routes = routes;

	return Object.keys(patch).length === 0 ? null : patch;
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

export interface AuditIgnoredResponse extends IgnoredChannels {
	/** False while the server has no audit log, when there is nothing to leave out of it. */
	available: boolean;
}
