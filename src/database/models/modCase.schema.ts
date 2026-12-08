import { model, Schema } from "mongoose";
import {
	CASE_ACTIONS,
	CASE_SOURCES,
	type CaseAction,
	type CaseSource,
	DM_OUTCOMES,
	type DmOutcome,
} from "@testify/shared";

export interface ModCaseRecord {
	guildId: string;
	number: number;
	action: CaseAction;
	userId: string;
	username: string;
	moderatorId: string;
	moderatorName: string;
	reason: string;
	durationMs: number | null;
	/** Added later, so a record written before it reads as absent. */
	dm?: DmOutcome | null;
	/** Added later; absent means the bot. */
	source?: CaseSource;
	createdAt: Date;
	updatedAt: Date;
}

/** The last number given out, kept apart from the settings so leaving a server cannot reuse one. */
interface ModCaseCounterRecord {
	guildId: string;
	last: number;
}

export interface ModCaseSettingsRecord {
	guildId: string;
	logChannelId: string | null;
	/** Added later with no default, so a server that never chose reads as on. */
	outside?: boolean;
	updatedBy: string | null;
}

const caseSchema = new Schema<ModCaseRecord>(
	{
		guildId: { type: String, required: true },
		number: { type: Number, required: true },
		action: { type: String, enum: CASE_ACTIONS, required: true },
		userId: { type: String, required: true },
		username: { type: String, required: true },
		moderatorId: { type: String, required: true },
		moderatorName: { type: String, required: true },
		reason: { type: String, required: true },
		durationMs: { type: Number, default: null },
		dm: { type: String, enum: [...DM_OUTCOMES, null], default: null },
		source: { type: String, enum: CASE_SOURCES },
	},
	{ timestamps: true },
);

caseSchema.index({ guildId: 1, number: 1 }, { unique: true });
caseSchema.index({ guildId: 1, userId: 1 });
caseSchema.index({ guildId: 1, createdAt: -1 });

const counterSchema = new Schema<ModCaseCounterRecord>({
	guildId: { type: String, required: true, unique: true },
	last: { type: Number, default: 0 },
});

const settingsSchema = new Schema<ModCaseSettingsRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		logChannelId: { type: String, default: null },
		outside: { type: Boolean },
		updatedBy: { type: String, default: null },
	},
	{ timestamps: true },
);

export const ModCaseEntry = model<ModCaseRecord>("modcases", caseSchema);
export const ModCaseCounter = model<ModCaseCounterRecord>("modcasecounters", counterSchema);
export const ModCaseSettings = model<ModCaseSettingsRecord>("modcasesettings", settingsSchema);
