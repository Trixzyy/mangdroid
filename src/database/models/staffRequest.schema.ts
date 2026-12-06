import { model, Schema } from "mongoose";
import { LIMITED_ACTIONS, type LimitedAction, STAFF_LEVELS, type StaffLevel } from "@testify/shared";

export type StaffRequestStatus = "pending" | "approved" | "denied" | "expired";

export type RequestArgs = Record<string, string | number | boolean>;

/** An action past its taker's limit, waiting for another member of staff to approve it. */
export interface StaffRequestRecord {
	guildId: string;
	requesterId: string;
	requesterName: string;
	/** The requester's staff level when they asked, or null for somebody acting with Discord's own permission. */
	level: StaffLevel | null;
	action: LimitedAction;
	command: string;
	subcommand: string | null;
	args: RequestArgs;
	summary: string;
	status: StaffRequestStatus;
	decidedBy: string | null;
	decidedByName: string | null;
	channelId: string | null;
	messageId: string | null;
	expiresAt: Date;
	createdAt: Date;
	updatedAt: Date;
}

/** Kept a day, which covers the hour of refusals a suspension counts. */
const KEEP_SECONDS = 24 * 60 * 60;

const staffRequestSchema = new Schema<StaffRequestRecord>(
	{
		guildId: { type: String, required: true },
		requesterId: { type: String, required: true },
		requesterName: { type: String, required: true },
		level: { type: String, enum: [...STAFF_LEVELS, null], default: null },
		action: { type: String, enum: LIMITED_ACTIONS, required: true },
		command: { type: String, required: true },
		subcommand: { type: String, default: null },
		args: { type: Schema.Types.Mixed, default: () => ({}) },
		summary: { type: String, required: true },
		status: { type: String, enum: ["pending", "approved", "denied", "expired"], default: "pending" },
		decidedBy: { type: String, default: null },
		decidedByName: { type: String, default: null },
		channelId: { type: String, default: null },
		messageId: { type: String, default: null },
		expiresAt: { type: Date, required: true },
	},
	{ timestamps: true, minimize: false },
);

staffRequestSchema.index({ createdAt: 1 }, { expireAfterSeconds: KEEP_SECONDS });
staffRequestSchema.index({ status: 1, expiresAt: 1 });
staffRequestSchema.index({ guildId: 1, requesterId: 1, status: 1, updatedAt: -1 });

export const StaffRequestModel = model<StaffRequestRecord>("staffrequests", staffRequestSchema);
