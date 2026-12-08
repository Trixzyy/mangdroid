import { model, Schema } from "mongoose";
import { WORD_FILTER_DEFAULTS, type WordFilterFields } from "@testify/shared";

/** A server's word filter; a server with no record runs on `WORD_FILTER_DEFAULTS`. */
export interface WordFilterRecord extends WordFilterFields {
	guildId: string;
	updatedBy: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const tier = (prefix: "slurs" | "custom" | "profanity") => ({
	[prefix]: { type: Boolean, required: true, default: WORD_FILTER_DEFAULTS[prefix] },
	[`${prefix}Actions`]: { type: [String], default: () => [...WORD_FILTER_DEFAULTS[`${prefix}Actions`]] },
	[`${prefix}Timeout`]: { type: Number, default: null },
	[`${prefix}Names`]: { type: Boolean, required: true, default: WORD_FILTER_DEFAULTS[`${prefix}Names`] },
	[`${prefix}ExemptRoleIds`]: { type: [String], default: () => [] },
	[`${prefix}ExemptChannelIds`]: { type: [String], default: () => [] },
});

const wordFilterSchema = new Schema<WordFilterRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		...tier("slurs"),
		...tier("custom"),
		...tier("profanity"),
		customWords: { type: [String], default: () => [] },
		allowWords: { type: [String], default: () => [] },
		exemptRoleIds: { type: [String], default: () => [] },
		exemptChannelIds: { type: [String], default: () => [] },
		alertChannelId: { type: String, default: null },
		checkEdits: { type: Boolean, required: true, default: WORD_FILTER_DEFAULTS.checkEdits },
		nativeSync: { type: Boolean, required: true, default: WORD_FILTER_DEFAULTS.nativeSync },
		updatedBy: { type: String, default: null },
	},
	{ timestamps: true },
);

export const WordFilterConfig = model<WordFilterRecord>("wordfiltersettings", wordFilterSchema);
