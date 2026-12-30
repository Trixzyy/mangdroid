import { model, Schema } from "mongoose";
import {
	type ContractShare,
	type EarnedAchievement,
	type GoalShare,
	type QuestDay,
} from "@database/models/economy.schema";

/** That somebody closed their economy account in a server, and what must not be paid to them a second time. */
export interface EconomyClosure {
	guildId: string;
	userId: string;
	achievements: EarnedAchievement[];
	quests: QuestDay | null;
	/** Added later, so absent on older records. */
	goal?: GoalShare | null;
	lastGoal?: GoalShare | null;
	firstSteps?: string[];
	contract?: ContractShare | null;
	lastContract?: ContractShare | null;
	createdAt: Date;
	updatedAt: Date;
}

const economyClosureSchema = new Schema<EconomyClosure>(
	{
		guildId: { type: String, required: true },
		userId: { type: String, required: true },
		achievements: { type: [{ _id: false, id: String, at: Date }], default: [] },
		quests: { type: Schema.Types.Mixed, default: null },
		goal: { type: Schema.Types.Mixed, default: null },
		lastGoal: { type: Schema.Types.Mixed, default: null },
		firstSteps: { type: [String], default: undefined },
		contract: { type: Schema.Types.Mixed, default: null },
		lastContract: { type: Schema.Types.Mixed, default: null },
	},
	{ timestamps: true, minimize: false },
);

economyClosureSchema.index({ guildId: 1, userId: 1 }, { unique: true });

export const EconomyClosureEntry = model<EconomyClosure>("economyclosures", economyClosureSchema);
