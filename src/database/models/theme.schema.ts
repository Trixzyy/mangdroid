import { model, Schema } from "mongoose";

export interface ThemeRecord {
	guildId: string;
	brand?: string;
	highlight?: string;
	backgroundFrom?: string;
	backgroundTo?: string;
	surface?: string;
	track?: string;
	text?: string;
	muted?: string;
	updatedBy: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const themeSchema = new Schema<ThemeRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		brand: { type: String },
		highlight: { type: String },
		backgroundFrom: { type: String },
		backgroundTo: { type: String },
		surface: { type: String },
		track: { type: String },
		text: { type: String },
		muted: { type: String },
		updatedBy: { type: String, default: null },
	},
	{ timestamps: true },
);

export const ServerTheme = model<ThemeRecord>("servertheme", themeSchema);
