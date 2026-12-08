import { model, Schema } from "mongoose";
import {
	ANTI_NUKE_LIMITS,
	INCIDENT_ITEM_TYPES,
	INCIDENT_STATUSES,
	type IncidentItemType,
	type IncidentStatus,
} from "@testify/shared";

/** One thing an attacker did, with what undo needs to put it back: the old settings Discord's audit entry carried. */
export interface IncidentItem {
	type: IncidentItemType;
	targetId: string | null;
	name: string | null;
	data: Record<string, unknown> | null;
	at: Date;
}

export interface AntiNukeIncidentRecord {
	guildId: string;
	executorId: string;
	executorName: string;
	detail: string;
	status: IncidentStatus;
	items: IncidentItem[];
	undoneBy: string | null;
	undoneByName: string | null;
	result: string[];
	createdAt: Date;
	updatedAt: Date;
}

const itemSchema = new Schema<IncidentItem>(
	{
		type: { type: String, enum: INCIDENT_ITEM_TYPES, required: true },
		targetId: { type: String, default: null },
		name: { type: String, default: null },
		data: { type: Schema.Types.Mixed, default: null },
		at: { type: Date, required: true },
	},
	{ _id: false },
);

const incidentSchema = new Schema<AntiNukeIncidentRecord>(
	{
		guildId: { type: String, required: true, index: true },
		executorId: { type: String, required: true },
		executorName: { type: String, required: true },
		detail: { type: String, required: true },
		status: { type: String, enum: INCIDENT_STATUSES, required: true },
		items: { type: [itemSchema], default: [] },
		undoneBy: { type: String, default: null },
		undoneByName: { type: String, default: null },
		result: { type: [String], default: [] },
	},
	{ timestamps: true },
);

incidentSchema.index({ createdAt: 1 }, { expireAfterSeconds: ANTI_NUKE_LIMITS.incidentDays * 24 * 60 * 60 });
incidentSchema.index({ status: 1 });

export const AntiNukeIncidentModel = model<AntiNukeIncidentRecord>("antinukeincidents", incidentSchema);
