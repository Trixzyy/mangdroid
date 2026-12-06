import { model, Schema } from "mongoose";
import {
	DEFAULT_STAFF,
	LIMITED_ACTIONS,
	type LimitedAction,
	STAFF_ACTIONS,
	STAFF_LEVELS,
	type StaffAction,
	type StaffLevel,
} from "@testify/shared";

/** Which roles hold each staff level in a server, and what each level may do through the bot. */
export interface StaffSettingsRecord {
	guildId: string;
	enabled: boolean;
	levels: Partial<Record<StaffLevel, string[]>>;
	actions: Partial<Record<StaffAction, StaffLevel>>;
	limits?: Partial<Record<LimitedAction, number>>;
	requestChannelId?: string | null;
	updatedBy: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const levelsSchema = new Schema(
	Object.fromEntries(STAFF_LEVELS.map((level) => [level, { type: [String], default: [] }])),
	{ _id: false },
);

const actionsSchema = new Schema(
	Object.fromEntries(STAFF_ACTIONS.map((action) => [action, { type: String, enum: STAFF_LEVELS }])),
	{ _id: false },
);

const limitsSchema = new Schema(
	Object.fromEntries(LIMITED_ACTIONS.map((action) => [action, { type: Number, min: 0 }])),
	{ _id: false },
);

const staffSettingsSchema = new Schema<StaffSettingsRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		enabled: { type: Boolean, default: DEFAULT_STAFF.enabled },
		levels: { type: levelsSchema, default: () => ({}) },
		actions: { type: actionsSchema, default: () => ({}) },
		limits: { type: limitsSchema, default: () => ({}) },
		requestChannelId: { type: String, default: null },
		updatedBy: { type: String, default: null },
	},
	{ timestamps: true },
);

export const StaffSettingsConfig = model<StaffSettingsRecord>("staffsettings", staffSettingsSchema);
