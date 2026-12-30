import { isDuplicateKey } from "@database/duplicateKey.util";
import { type TownContract, TownContractEntry } from "@database/models/townContract.schema";

export type ContractCount = Pick<TownContract, "turn" | "kind" | "targets" | "totals" | "helpers" | "filled">;

export async function getContract(guildId: string, turn: string): Promise<ContractCount | null> {
	return TownContractEntry.findOne({ guildId, turn })
		.select("turn kind targets totals helpers filled")
		.lean<ContractCount>()
		.exec();
}

/** Opens a contract, or answers the one somebody else opened in the same moment; its size never changes after that. */
export async function openContract(
	guildId: string,
	contract: Pick<TownContract, "turn" | "kind" | "targets">,
): Promise<ContractCount | null> {
	try {
		await TownContractEntry.create({ guildId, ...contract, totals: {} });
	} catch (error) {
		if (!isDuplicateKey(error)) throw error;
	}
	return getContract(guildId, contract.turn);
}

/** Adds to one part, and one to the people who helped when this is somebody's deciding action; answers the contract as it stands; null when the server is gone. */
export async function addToContract(
	guildId: string,
	turn: string,
	part: string,
	amount: number,
	newHelper: boolean,
): Promise<ContractCount | null> {
	return TownContractEntry.findOneAndUpdate(
		{ guildId, turn },
		{ $inc: { [`totals.${part}`]: amount, helpers: newHelper ? 1 : 0 } },
		{ returnDocument: "after" },
	)
		.lean<ContractCount>()
		.exec();
}

/** Marks a contract as filled; true for the one call that did it, once every part is really there. */
export async function markContractFilled(
	guildId: string,
	{ turn, targets }: Pick<ContractCount, "turn" | "targets">,
): Promise<boolean> {
	const full = Object.fromEntries(Object.entries(targets).map(([part, size]) => [`totals.${part}`, { $gte: size }]));
	const result = await TownContractEntry.updateOne(
		{ guildId, turn, filled: { $ne: true }, ...full },
		{ $set: { filled: true } },
	).exec();
	return result.modifiedCount === 1;
}

export async function purgeContracts(guildId: string): Promise<void> {
	await TownContractEntry.deleteMany({ guildId }).exec();
}
