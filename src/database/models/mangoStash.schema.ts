import { model, Schema } from "mongoose";
import { bookFields, type Bookkeeping, indexBook } from "@database/models/moneyBook.schema";

/** What Mango has taken from a server's members and nobody has found yet. It names nobody but a finder until they are paid. */
export interface MangoStash extends Bookkeeping {
	guildId: string;
	held: number;
	createdAt: Date;
	updatedAt: Date;
}

const mangoStashSchema = new Schema<MangoStash>(
	{
		guildId: { type: String, required: true, unique: true },
		held: { type: Number, required: true, default: 0, min: 0 },
		...bookFields(),
	},
	{ timestamps: true },
);

indexBook(mangoStashSchema);

export const MangoStashEntry = model<MangoStash>("mangostashes", mangoStashSchema);
