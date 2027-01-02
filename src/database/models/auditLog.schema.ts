import { model, Schema } from "mongoose";
import { type AuditMediaSettings, type AuditRoute } from "@testify/shared";

export interface AuditLogSettings {
	guildId: string;
	channelId: string;
	enabledLogs: string[];
	/** Added later, so a record from before it has none; read through `auditMediaOf`. */
	media?: Partial<AuditMediaSettings>;
	/** Channels and categories the log leaves out. Added later; read through `auditIgnoredOf`. */
	ignoredChannelIds?: string[];
	/** The groups and events with a channel of their own, instead of `channelId`. */
	routes: AuditRoute[];
	createdAt: Date;
	updatedAt: Date;
}

const auditLogSchema = new Schema<AuditLogSettings>(
	{
		guildId: { type: String, required: true, unique: true },
		channelId: { type: String, required: true },
		enabledLogs: { type: [String], required: true, default: ["all"] },
		media: {
			type: new Schema(
				{
					enabled: Boolean,
					kinds: [String],
					maxMb: Number,
					channelMode: String,
					channelIds: [String],
					keepMinutes: Number,
				},
				{ _id: false },
			),
			required: false,
		},
		ignoredChannelIds: { type: [String], default: undefined },
		routes: {
			type: [
				new Schema(
					{ scope: { type: String, required: true }, channelId: { type: String, required: true } },
					{ _id: false },
				),
			],
			default: [],
		},
	},
	{ timestamps: true },
);

export const AuditLogConfig = model<AuditLogSettings>("AuditLogs", auditLogSchema);
