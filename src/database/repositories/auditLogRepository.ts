import { AuditLogConfig, type AuditLogSettings } from "@database/models/auditLog.schema";
import { ReadCache } from "@database/readCache.util";
import {
	AUDIT_EVENTS,
	type AuditEvent,
	auditIgnoredOf,
	auditMediaOf,
	type AuditMediaSettings,
	type AuditRoute,
	type AuditScope,
	isAuditEvent,
	isAuditScope,
} from "@testify/shared";

/** Asked on every message with media, deletion, edit and voice move, so the answer is cached and replaced on every write. */
const cache = new ReadCache<AuditLogSettings | null>();

type OnDisk = Omit<AuditLogSettings, "routes"> & Partial<Pick<AuditLogSettings, "routes">>;

/** A record from before channels of their own has no routes, and one for an event since renamed is left out. */
function normalise(stored: OnDisk | null): AuditLogSettings | null {
	return stored === null
		? null
		: { ...stored, routes: (stored.routes ?? []).filter(({ scope }) => isAuditScope(scope)) };
}

export async function getAuditLogConfig(guildId: string): Promise<AuditLogSettings | null> {
	return cache.read(guildId, async () => normalise(await AuditLogConfig.findOne({ guildId }).lean<OnDisk>().exec()));
}

/** False, writing nothing, when it is already on. */
export async function setAuditLogConfig(
	guildId: string,
	channelId: string,
	enabledLogs: string[],
	routes: AuditRoute[] = [],
): Promise<boolean> {
	try {
		const made = await AuditLogConfig.updateOne(
			{ guildId },
			{ $setOnInsert: { channelId, enabledLogs, routes } },
			{ upsert: true },
		).exec();
		return made.upsertedCount > 0;
	} finally {
		cache.forget(guildId);
	}
}

export interface AuditLogChanges {
	channelId?: string | undefined;
	events?: Partial<Record<AuditEvent, boolean>> | undefined;
	/** Null takes a scope's own channel away. */
	routes?: { scope: AuditScope; channelId: string | null }[] | undefined;
}

/** One write, so two managers changing different things both keep theirs; false when the log is off. */
export async function changeAuditLog(guildId: string, changes: AuditLogChanges): Promise<boolean> {
	const { channelId, events = {}, routes = [] } = changes;
	const switched = Object.keys(events).filter(isAuditEvent);
	const touched = routes.map(({ scope }) => scope);
	const chosen = routes.filter((route): route is AuditRoute => route.channelId !== null);

	const stored = { $cond: [{ $in: ["all", "$enabledLogs"] }, [...AUDIT_EVENTS], "$enabledLogs"] };
	const others = { $filter: { input: stored, cond: { $not: [{ $in: ["$$this", switched] }] } } };
	const otherRoutes = {
		$filter: { input: { $ifNull: ["$routes", []] }, cond: { $not: [{ $in: ["$$this.scope", touched] }] } },
	};
	const everything = { $setIsSubset: [[...AUDIT_EVENTS], "$enabledLogs"] };

	try {
		const written = await AuditLogConfig.updateOne(
			{ guildId },
			[
				{
					$set: {
						...(channelId === undefined ? {} : { channelId }),
						enabledLogs: { $concatArrays: [others, switched.filter((event) => events[event] === true)] },
						routes: { $concatArrays: [otherRoutes, chosen] },
					},
				},
				{ $set: { enabledLogs: { $cond: [everything, ["all"], "$enabledLogs"] } } },
			],
			{ updatePipeline: true },
		).exec();
		return written.matchedCount > 0;
	} finally {
		cache.forget(guildId);
	}
}

/** A server's media copy settings, or null while it has no audit log, which is when nothing is copied. */
export async function getAuditMedia(guildId: string): Promise<AuditMediaSettings | null> {
	const config = await getAuditLogConfig(guildId);
	return config === null ? null : auditMediaOf(config.media);
}

/** The channels and categories a server's log leaves out, or null while it has no audit log. */
export async function getAuditIgnored(guildId: string): Promise<string[] | null> {
	const config = await getAuditLogConfig(guildId);
	return config === null ? null : auditIgnoredOf(config.ignoredChannelIds);
}

/** Null when the server has no audit log to copy media into. */
export async function setAuditMedia(guildId: string, media: AuditMediaSettings): Promise<AuditMediaSettings | null> {
	const updated = await updateExisting(guildId, { media });
	return updated === null ? null : auditMediaOf(updated.media);
}

/** Null when the server has no audit log to leave channels out of. */
export async function setAuditIgnored(guildId: string, channelIds: string[]): Promise<string[] | null> {
	const updated = await updateExisting(guildId, { ignoredChannelIds: auditIgnoredOf(channelIds) });
	return updated === null ? null : auditIgnoredOf(updated.ignoredChannelIds);
}

async function updateExisting(
	guildId: string,
	change: Partial<Pick<AuditLogSettings, "media" | "ignoredChannelIds">>,
): Promise<OnDisk | null> {
	try {
		return await AuditLogConfig.findOneAndUpdate({ guildId }, { $set: change }, { returnDocument: "after" })
			.lean<OnDisk>()
			.exec();
	} finally {
		cache.forget(guildId);
	}
}

export async function disableAuditLog(guildId: string): Promise<boolean> {
	try {
		return (await AuditLogConfig.deleteOne({ guildId }).exec()).deletedCount > 0;
	} finally {
		cache.forget(guildId);
	}
}

export async function purgeAuditLog(guildId: string): Promise<void> {
	await AuditLogConfig.deleteMany({ guildId }).exec();
	cache.forget(guildId);
}

export function clearAuditLogCache(): void {
	cache.clear();
}
