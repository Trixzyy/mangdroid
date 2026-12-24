import { model, Schema } from "mongoose";
import { DEFAULT_TUNING } from "@testify/shared";

/** How one server's pay, pace, passive income, gathering, pets, quests, starting money, new accounts' transfers, robbing, bounties and XP differ from the bot's own numbers. */
export interface TuningRecord {
	guildId: string;
	payRate: number;
	startingWallet: number;
	robbing: boolean;
	xpRate: number;
	xpCooldownSeconds: number;
	paceRate: number;
	passiveRate: number;
	gatherRate: number;
	petStrength: number;
	questRate: number;
	bounties: boolean;
	newAccountSend: number;
	updatedBy: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const tuningSchema = new Schema<TuningRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		payRate: { type: Number, default: DEFAULT_TUNING.payRate },
		startingWallet: { type: Number, default: DEFAULT_TUNING.startingWallet },
		robbing: { type: Boolean, default: DEFAULT_TUNING.robbing },
		xpRate: { type: Number, default: DEFAULT_TUNING.xpRate },
		xpCooldownSeconds: { type: Number, default: DEFAULT_TUNING.xpCooldownSeconds },
		paceRate: { type: Number, default: DEFAULT_TUNING.paceRate },
		passiveRate: { type: Number, default: DEFAULT_TUNING.passiveRate },
		gatherRate: { type: Number, default: DEFAULT_TUNING.gatherRate },
		petStrength: { type: Number, default: DEFAULT_TUNING.petStrength },
		questRate: { type: Number, default: DEFAULT_TUNING.questRate },
		bounties: { type: Boolean, default: DEFAULT_TUNING.bounties },
		newAccountSend: { type: Number, default: DEFAULT_TUNING.newAccountSend },
		updatedBy: { type: String, default: null },
	},
	{ timestamps: true },
);

export const TuningConfig = model<TuningRecord>("servertuning", tuningSchema);
