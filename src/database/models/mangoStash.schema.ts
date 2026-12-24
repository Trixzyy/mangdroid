import { model, Schema } from "mongoose";

/** What Mango has taken from a server's members and nobody has found yet. It names nobody. */
interface MangoStash {
	guildId: string;
	held: number;
	createdAt: Date;
	updatedAt: Date;
}

const mangoStashSchema = new Schema<MangoStash>(
	{
		guildId: { type: String, required: true, unique: true },
		held: { type: Number, required: true, default: 0, min: 0 },
	},
	{ timestamps: true },
);

export const MangoStashEntry = model<MangoStash>("mangostashes", mangoStashSchema);
