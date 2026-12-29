import { Economy, type EconomyAccount } from "@database/models/economy.schema";

/** Puts an account in a state directly, which nothing in the bot may do: there, every balance change names its source. */
export async function setAccount(guildId: string, userId: string, fields: Partial<EconomyAccount>): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $set: fields }, { upsert: true }).exec();
}
