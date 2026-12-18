import { isDuplicateKey } from "@database/duplicateKey.util";
import {
	type RequestArgs,
	StaffRequestModel,
	type StaffRequestRecord,
	type StaffRequestStatus,
} from "@database/models/staffRequest.schema";
import { StaffSuspensionModel, type StaffSuspensionRecord } from "@database/models/staffSuspension.schema";
import { recordIn } from "@database/recordFilter.util";
import { type LimitedAction, type StaffLevel } from "@testify/shared";

export type StaffRequest = Omit<StaffRequestRecord, "createdAt" | "updatedAt"> & { id: string; createdAt: Date };

type Lean = StaffRequestRecord & { _id: { toString(): string } };

function shaped(doc: Lean): StaffRequest {
	const { _id, updatedAt: _updated, ...rest } = doc;
	return { ...rest, id: _id.toString() };
}

export async function createStaffRequest(input: {
	guildId: string;
	requesterId: string;
	requesterName: string;
	level: StaffLevel | null;
	action: LimitedAction;
	command: string;
	subcommand: string | null;
	args: RequestArgs;
	summary: string;
	expiresAt: Date;
}): Promise<StaffRequest> {
	const created = await StaffRequestModel.create(input);
	return shaped(created.toObject());
}

export async function setRequestMessage(id: string, channelId: string, messageId: string): Promise<void> {
	await StaffRequestModel.updateOne({ _id: id }, { $set: { channelId, messageId } }).exec();
}

export async function dropStaffRequest(id: string): Promise<void> {
	await StaffRequestModel.deleteOne({ _id: id }).exec();
}

export async function findStaffRequest(guildId: string, id: string): Promise<StaffRequest | null> {
	const filter = recordIn(guildId, id);
	if (filter === null) return null;

	const doc = await StaffRequestModel.findOne(filter).lean<Lean>().exec();
	return doc ? shaped(doc) : null;
}

/** Decides a request only while it is waiting and in time, so two presses cannot both act on it. */
export async function decideStaffRequest(
	guildId: string,
	id: string,
	status: Extract<StaffRequestStatus, "approved" | "denied">,
	by: { id: string; username: string },
	now = new Date(),
): Promise<StaffRequest | null> {
	const filter = recordIn(guildId, id);
	if (filter === null) return null;

	const doc = await StaffRequestModel.findOneAndUpdate(
		{ ...filter, status: "pending", expiresAt: { $gt: now } },
		{ $set: { status, decidedBy: by.id, decidedByName: by.username } },
		{ returnDocument: "after" },
	)
		.lean<Lean>()
		.exec();
	return doc ? shaped(doc) : null;
}

/** Marks one overdue request expired and hands it back, until none are left. */
export async function expireNextRequest(now = new Date()): Promise<StaffRequest | null> {
	const doc = await StaffRequestModel.findOneAndUpdate(
		{ status: "pending", expiresAt: { $lte: now } },
		{ $set: { status: "expired" } },
		{ returnDocument: "after" },
	)
		.lean<Lean>()
		.exec();
	return doc ? shaped(doc) : null;
}

/** Requests of this person's that were refused or ran out since then. */
export async function countStrikes(guildId: string, requesterId: string, since: Date): Promise<number> {
	return StaffRequestModel.countDocuments({
		guildId,
		requesterId,
		status: { $in: ["denied", "expired"] },
		updatedAt: { $gte: since },
	}).exec();
}

export async function purgeStaffRequests(guildId: string): Promise<void> {
	await Promise.all([
		StaffRequestModel.deleteMany({ guildId }).exec(),
		StaffSuspensionModel.deleteMany({ guildId }).exec(),
	]);
}

export type StaffSuspensionRow = Pick<StaffSuspensionRecord, "userId" | "username" | "reason" | "createdAt">;

export async function findSuspension(guildId: string, userId: string): Promise<StaffSuspensionRow | null> {
	return StaffSuspensionModel.findOne({ guildId, userId, active: true })
		.select("userId username reason createdAt")
		.lean<StaffSuspensionRow>()
		.exec();
}

export async function listSuspensions(guildId: string): Promise<StaffSuspensionRow[]> {
	return StaffSuspensionModel.find({ guildId, active: true })
		.sort({ createdAt: -1 })
		.limit(100)
		.select("userId username reason createdAt")
		.lean<StaffSuspensionRow[]>()
		.exec();
}

/** False when the person was already suspended, which the unique index decides. */
export async function suspendStaff(
	guildId: string,
	userId: string,
	username: string,
	reason: string,
): Promise<boolean> {
	try {
		await StaffSuspensionModel.create({ guildId, userId, username, reason });
		return true;
	} catch (error) {
		if (isDuplicateKey(error)) return false;
		throw error;
	}
}

export async function liftSuspension(guildId: string, userId: string, liftedBy: string): Promise<boolean> {
	const result = await StaffSuspensionModel.updateOne(
		{ guildId, userId, active: true },
		{ $set: { active: false, liftedAt: new Date(), liftedBy } },
	).exec();
	return result.modifiedCount > 0;
}
