import { model, Schema } from "mongoose";
import { type AuditMediaSettings } from "@testify/shared";

export interface AuditLogSettings {
	guildId: string;
	channelId: string;
	enabledLogs: string[];
	/** Added later, so a record from before it has none; read through `auditMediaOf`. */
	media?: Partial<AuditMediaSettings>;
	/** Channels and categories the log leaves out. Added later; read through `auditIgnoredOf`. */
	ignoredChannelIds?: string[];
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
	},
	{ timestamps: true },
);

export const AuditLogConfig = model<AuditLogSettings>("AuditLogs", auditLogSchema);
