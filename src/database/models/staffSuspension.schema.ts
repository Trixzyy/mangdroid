import { model, Schema } from "mongoose";

/** A member of staff barred from the bot's moderation commands until an admin lifts it; kept like a case. */
export interface StaffSuspensionRecord {
	guildId: string;
	userId: string;
	username: string;
	reason: string;
	/** True until lifted; a partial index cannot match a null. */
	active: boolean;
	liftedAt: Date | null;
	liftedBy: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const staffSuspensionSchema = new Schema<StaffSuspensionRecord>(
	{
		guildId: { type: String, required: true },
		userId: { type: String, required: true },
		username: { type: String, required: true },
		reason: { type: String, required: true },
		active: { type: Boolean, default: true },
		liftedAt: { type: Date, default: null },
		liftedBy: { type: String, default: null },
	},
	{ timestamps: true },
);

// One standing suspension per person per server; a lifted one makes room for the next.
staffSuspensionSchema.index({ guildId: 1, userId: 1 }, { unique: true, partialFilterExpression: { active: true } });

export const StaffSuspensionModel = model<StaffSuspensionRecord>("staffsuspensions", staffSuspensionSchema);
