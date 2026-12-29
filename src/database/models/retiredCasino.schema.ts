import { model, Schema } from "mongoose";
import { bookFields, type Bookkeeping } from "@database/models/moneyBook.schema";

/** What a hand or a table of the removed casino carries while its stakes are on their way back. Neither is ever made. */
export interface CasinoRefund extends Bookkeeping {
	guildId: string;
	/** Set on a hand together with the refund it owes, so the refund cannot be written twice. */
	refunding?: boolean;
}

const refundSchema = (): Schema<CasinoRefund> =>
	new Schema<CasinoRefund>(
		{ guildId: { type: String }, refunding: { type: Boolean }, ...bookFields() },
		{ strict: false, versionKey: false, autoCreate: false, autoIndex: false },
	);

export const CasinoHand = model<CasinoRefund>("casinohands", refundSchema(), "casinohands");
export const CasinoRound = model<CasinoRefund>("rouletterounds", refundSchema(), "rouletterounds");
