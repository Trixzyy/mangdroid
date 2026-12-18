import { isDuplicateKey } from "@database/duplicateKey.util";
import {
	AntiNukeIncidentModel,
	type AntiNukeIncidentRecord,
	type IncidentItem,
} from "@database/models/antiNukeIncident.schema";
import { AntiNukeSnapshotModel, type AntiNukeSnapshotRecord } from "@database/models/antiNukeSnapshot.schema";
import { ANTI_NUKE_LIMITS, type IncidentStatus } from "@testify/shared";

export interface StoredIncident extends Omit<AntiNukeIncidentRecord, "updatedAt"> {
	id: string;
}

type Lean = AntiNukeIncidentRecord & { _id: { toString(): string } };

function toIncident(record: Lean): StoredIncident {
	const { _id, ...rest } = record;
	return { ...rest, id: _id.toString() };
}

/** Undo may start from a response that finished, one that only reported, or one a restart cut short. */
const UNDOABLE: IncidentStatus[] = ["contained", "reported", "interrupted"];

export async function createIncident(
	guildId: string,
	input: Pick<AntiNukeIncidentRecord, "executorId" | "executorName" | "detail" | "status" | "items">,
): Promise<StoredIncident> {
	const created = await AntiNukeIncidentModel.create({
		guildId,
		...input,
		items: input.items.slice(0, ANTI_NUKE_LIMITS.itemsPerIncident),
	});
	return toIncident(created.toObject());
}

export async function addIncidentItems(id: string, items: IncidentItem[]): Promise<void> {
	await AntiNukeIncidentModel.updateOne(
		{ _id: id },
		{ $push: { items: { $each: items, $slice: ANTI_NUKE_LIMITS.itemsPerIncident } } },
	).exec();
}

export async function setIncidentStatus(id: string, status: IncidentStatus, result?: string[]): Promise<void> {
	await AntiNukeIncidentModel.updateOne(
		{ _id: id },
		{ $set: { status, ...(result === undefined ? {} : { result }) } },
	).exec();
}

export async function findIncident(guildId: string, id: string): Promise<StoredIncident | null> {
	const found = await AntiNukeIncidentModel.findOne({ _id: id, guildId }).lean<Lean>().exec();
	return found === null ? null : toIncident(found);
}

export async function listIncidents(guildId: string): Promise<StoredIncident[]> {
	const found = await AntiNukeIncidentModel.find({ guildId })
		.sort({ createdAt: -1 })
		.limit(ANTI_NUKE_LIMITS.incidentsShown)
		.lean<Lean[]>()
		.exec();
	return found.map(toIncident);
}

/** Claimed in the update that checks it, so two admins pressing Undo at once cannot both run it. */
export async function claimUndo(
	guildId: string,
	id: string,
	by: { id: string; name: string },
): Promise<StoredIncident | null> {
	const claimed = await AntiNukeIncidentModel.findOneAndUpdate(
		{ _id: id, guildId, status: { $in: UNDOABLE } },
		{ $set: { status: "undoing", undoneBy: by.id, undoneByName: by.name } },
		{ returnDocument: "after" },
	)
		.lean<Lean>()
		.exec();
	return claimed === null ? null : toIncident(claimed);
}

/** A response still running when the bot stopped: marked as cut short and handed back to be reported. */
export async function interruptCutShort(): Promise<StoredIncident[]> {
	const cut = await AntiNukeIncidentModel.find({ status: { $in: ["containing", "undoing"] } })
		.lean<Lean[]>()
		.exec();
	if (cut.length > 0) {
		await AntiNukeIncidentModel.updateMany(
			{ _id: { $in: cut.map((incident) => incident._id) } },
			{ $set: { status: "interrupted" } },
		).exec();
	}
	return cut.map(toIncident);
}

export type StoredSnapshot = Pick<AntiNukeSnapshotRecord, "holders" | "channels" | "takenAt" | "pausedUntil">;

export async function findSnapshot(guildId: string): Promise<StoredSnapshot | null> {
	return AntiNukeSnapshotModel.findOne({ guildId }).lean<StoredSnapshot>().exec();
}

/** Writes nothing while the snapshot is paused after an attack. */
export async function saveSnapshot(
	guildId: string,
	snapshot: Pick<AntiNukeSnapshotRecord, "holders" | "channels">,
	now: Date = new Date(),
): Promise<boolean> {
	try {
		const saved = await AntiNukeSnapshotModel.updateOne(
			{ guildId, $or: [{ pausedUntil: null }, { pausedUntil: { $lte: now } }] },
			{ $set: { ...snapshot, takenAt: now, pausedUntil: null } },
			{ upsert: true },
		).exec();
		return saved.modifiedCount + saved.upsertedCount > 0;
	} catch (error) {
		// The upsert met the paused record under the unique index, which is the pause doing its job.
		if (isDuplicateKey(error)) return false;
		throw error;
	}
}

export async function pauseSnapshot(guildId: string, until: Date): Promise<void> {
	await AntiNukeSnapshotModel.updateOne({ guildId }, { $set: { pausedUntil: until } }, { upsert: true }).exec();
}

export async function purgeAntiNukeRecords(guildId: string): Promise<void> {
	await Promise.all([
		AntiNukeIncidentModel.deleteMany({ guildId }).exec(),
		AntiNukeSnapshotModel.deleteMany({ guildId }).exec(),
	]);
}
