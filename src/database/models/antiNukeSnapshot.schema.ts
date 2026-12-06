import { model, Schema } from "mongoose";

/** Who held each role and where each channel sat, so undo can give a recreated role back and put a channel in place. */
export interface AntiNukeSnapshotRecord {
	guildId: string;
	holders: { roleId: string; memberIds: string[] }[];
	channels: { channelId: string; position: number; parentId: string | null }[];
	takenAt: Date;
	pausedUntil: Date | null;
}

const snapshotSchema = new Schema<AntiNukeSnapshotRecord>({
	guildId: { type: String, required: true, unique: true },
	holders: {
		type: [new Schema({ roleId: String, memberIds: [String] }, { _id: false })],
		default: [],
	},
	channels: {
		type: [
			new Schema({ channelId: String, position: Number, parentId: { type: String, default: null } }, { _id: false }),
		],
		default: [],
	},
	takenAt: { type: Date, default: null },
	pausedUntil: { type: Date, default: null },
});

export const AntiNukeSnapshotModel = model<AntiNukeSnapshotRecord>("antinukesnapshots", snapshotSchema);
