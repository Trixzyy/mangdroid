import { KITS } from "@config/constants";
import { type EconomyAccount, type InventoryItem } from "@database/models/economy.schema";
import { findTool, usesLeft } from "@lib/economy/gathering.util";

/** What a Mechanic's repair kit does to a tool, and when it does nothing. */

/** What one kit gives a kind of tool, and how many it can take in its life: as many uses as it had when new, or fewer. */
export function repairOf(itemId: string): { full: number; gives: number; most: number } | undefined {
	const tool = findTool(itemId);
	if (tool === undefined || itemId === "starter_rod") return undefined;
	const gives = KITS.gives[tool.activity];
	return { full: tool.uses, gives, most: Math.floor(tool.uses / gives) };
}

export interface ToolState {
	itemId: string;
	name: string;
	emoji: string;
	left: number;
	full: number;
	/** What a kit would give it now. */
	gives: number;
	/** Why no kit helps it now. */
	problem?: string;
}

/** Every tool somebody holds and whether a kit helps it, for the day in `day`. */
export function toolStates(account: Pick<EconomyAccount, "inventory" | "repairedOn">, day: string): ToolState[] {
	return account.inventory.flatMap((item) => {
		const tool = findTool(item.itemId);
		const left = usesLeft(item);
		if (tool === undefined || left === undefined || item.quantity <= 0) return [];
		const { itemId, name, emoji } = item;
		const repair = repairOf(itemId);
		const problem = problemOf(item, left, repair, account.repairedOn === day);
		return [
			{
				itemId,
				name,
				emoji,
				left,
				full: tool.uses,
				gives: repair?.gives ?? 0,
				...(problem === undefined ? {} : { problem }),
			},
		];
	});
}

function problemOf(
	item: InventoryItem,
	left: number,
	repair: ReturnType<typeof repairOf>,
	repairedToday: boolean,
): string | undefined {
	if (repair === undefined) return "Too simple to repair";
	if ((item.repairs ?? 0) >= repair.most) return "Repaired as often as it can be";
	if (left > repair.full - repair.gives) {
		return left === repair.full ? "As good as new" : `Hardly worn. A kit gives back ${String(repair.gives)}`;
	}
	return repairedToday ? "One repair a day, and today's is done" : undefined;
}
