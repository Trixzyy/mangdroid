import { model, Schema } from "mongoose";
import { ANTI_NUKE_TIERS, type AntiNukeTier, DEFAULT_ANTI_NUKE } from "@testify/shared";

/** How the watchdog guards one server; a server with no record is guarded at the defaults. */
export interface AntiNukeSettingsRecord {
	guildId: string;
	enabled: boolean;
	tier: AntiNukeTier;
	alertChannelId: string | null;
	trustedUserIds: string[];
	trustedRoleIds: string[];
	autoUndo: boolean;
	updatedBy: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const antiNukeSchema = new Schema<AntiNukeSettingsRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		enabled: { type: Boolean, default: DEFAULT_ANTI_NUKE.enabled },
		tier: { type: String, enum: ANTI_NUKE_TIERS, default: DEFAULT_ANTI_NUKE.tier },
		alertChannelId: { type: String, default: null },
		trustedUserIds: { type: [String], default: [] },
		trustedRoleIds: { type: [String], default: [] },
		autoUndo: { type: Boolean, default: DEFAULT_ANTI_NUKE.autoUndo },
		updatedBy: { type: String, default: null },
	},
	{ timestamps: true },
);

export const AntiNukeSettingsConfig = model<AntiNukeSettingsRecord>("antinukesettings", antiNukeSchema);
