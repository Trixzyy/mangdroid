import { randomUUID } from "node:crypto";
import { Ticket, type TicketRecord, TicketSetup, type TicketSetupRecord } from "@database/models/tickets.schema";

const UPSERT = {
	upsert: true as const,
	returnDocument: "after" as const,
	lean: true as const,
	setDefaultsOnInsert: true as const,
};

/** Null while tickets are off; `evenIfOff` reads the set-up kept to close the ones still open and to turn it on again. */
export async function getTicketSetup(guildId: string, { evenIfOff = false } = {}): Promise<TicketSetupRecord | null> {
	return TicketSetup.findOne(evenIfOff ? { guildId } : { guildId, enabled: { $ne: false } })
		.lean<TicketSetupRecord>()
		.exec();
}

export async function saveTicketSetup(
	guildId: string,
	fields: Omit<TicketSetupRecord, "guildId" | "enabled" | "createdAt" | "updatedAt"> & { enabled: boolean },
): Promise<TicketSetupRecord> {
	return TicketSetup.findOneAndUpdate({ guildId }, { $set: fields }, UPSERT).exec() as Promise<TicketSetupRecord>;
}

export async function saveTranscriptSettings(
	guildId: string,
	fields: Pick<
		TicketSetupRecord,
		"transcriptMode" | "keepDays" | "copyImages" | "openerCanView" | "membersCanView" | "dmOpener"
	>,
): Promise<TicketSetupRecord | null> {
	return TicketSetup.findOneAndUpdate({ guildId }, { $set: fields }, { returnDocument: "after", lean: true })
		.lean<TicketSetupRecord>()
		.exec();
}

export async function disableTickets(guildId: string): Promise<boolean> {
	const off = await TicketSetup.updateOne({ guildId, enabled: { $ne: false } }, { $set: { enabled: false } }).exec();
	return off.modifiedCount > 0;
}

export async function countOpenTickets(guildId: string): Promise<number> {
	return Ticket.countDocuments({ guildId }).exec();
}

/** Oldest first, which is the order a queue is worked through. */
export async function listOpenTickets(guildId: string): Promise<TicketRecord[]> {
	return Ticket.find({ guildId }).sort({ createdAt: 1 }).lean<TicketRecord[]>().exec();
}

export async function findOpenTicket(guildId: string, ownerId: string): Promise<TicketRecord | null> {
	return Ticket.findOne({ guildId, ownerId }).lean<TicketRecord>().exec();
}

export async function getTicketByChannel(channelId: string): Promise<TicketRecord | null> {
	return Ticket.findOne({ channelId }).lean<TicketRecord>().exec();
}

export async function createTicket(input: {
	guildId: string;
	ownerId: string;
	channelId: string;
}): Promise<TicketRecord> {
	const doc = await Ticket.create({
		...input,
		ticketId: randomUUID().slice(0, 8),
		memberIds: [input.ownerId],
		isLocked: false,
		isClaimed: false,
		claimedById: null,
	});
	return doc.toObject<TicketRecord>();
}

export async function setTicketLocked(channelId: string, isLocked: boolean): Promise<TicketRecord | null> {
	return Ticket.findOneAndUpdate({ channelId }, { $set: { isLocked } }, { returnDocument: "after", lean: true })
		.lean<TicketRecord>()
		.exec();
}

/** Conditional claim, so two moderators clicking at once cannot both win. */
export async function claimTicket(channelId: string, moderatorId: string): Promise<TicketRecord | null> {
	return Ticket.findOneAndUpdate(
		{ channelId, isClaimed: false },
		{ $set: { isClaimed: true, claimedById: moderatorId } },
		{ returnDocument: "after", lean: true },
	)
		.lean<TicketRecord>()
		.exec();
}

export async function addTicketMember(channelId: string, userId: string): Promise<TicketRecord | null> {
	return Ticket.findOneAndUpdate(
		{ channelId },
		{ $addToSet: { memberIds: userId } },
		{ returnDocument: "after", lean: true },
	)
		.lean<TicketRecord>()
		.exec();
}

export async function removeTicketMember(channelId: string, userId: string): Promise<TicketRecord | null> {
	return Ticket.findOneAndUpdate(
		{ channelId },
		{ $pull: { memberIds: userId } },
		{ returnDocument: "after", lean: true },
	)
		.lean<TicketRecord>()
		.exec();
}

export async function addTicketRole(channelId: string, roleId: string): Promise<TicketRecord | null> {
	return Ticket.findOneAndUpdate(
		{ channelId },
		{ $addToSet: { roleIds: roleId } },
		{ returnDocument: "after", lean: true },
	)
		.lean<TicketRecord>()
		.exec();
}

export async function removeTicketRole(channelId: string, roleId: string): Promise<TicketRecord | null> {
	return Ticket.findOneAndUpdate({ channelId }, { $pull: { roleIds: roleId } }, { returnDocument: "after", lean: true })
		.lean<TicketRecord>()
		.exec();
}

export async function deleteTicket(channelId: string): Promise<boolean> {
	return (await Ticket.deleteOne({ channelId }).exec()).deletedCount > 0;
}
