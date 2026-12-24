import { PLANTATION } from "@config/constants";
import { type BagStack } from "@database/models/economy.schema";
import { findCatch, heldStacks } from "@lib/economy/gathering.util";
import { between } from "@lib/economy/rewards.util";
import { formatMesos } from "@lib/format/format.util";
import { atRate } from "@testify/shared";

/** Mango's Plantation, the very rare fourth place to scout: what a visit turns into, and what Mango says about it. */

export type VisitKind = "haul" | "robbed" | "stash";

/** What a visit turns into, from a roll in [0, 1). */
export function visitKind(roll: number): VisitKind {
	if (roll < PLANTATION.stashShare) return "stash";
	return roll < PLANTATION.stashShare + PLANTATION.robbedShare ? "robbed" : "haul";
}

/** A big haul at the server's gather rate. No pet or prestige is added to it. */
export function haulOf(roll: number, gatherRate: number): number {
	return atRate(between(PLANTATION.haulMin, PLANTATION.haulMax, roll), gatherRate);
}

/** Catches Mango takes when the wallet has next to nothing in it: the best stack, up to what he may take in mesos. */
export function stackMangoTakes(bag: readonly BagStack[] | undefined): BagStack | null {
	const worth = (stack: BagStack): number => (findCatch(stack.itemId)?.price ?? 0) * stack.quantity;
	const [best] = [...heldStacks(bag)].sort((a, b) => worth(b) - worth(a));
	if (best === undefined) return null;
	const price = findCatch(best.itemId)?.price ?? 1;
	const most = Math.max(1, Math.floor(PLANTATION.takeCap / price));
	return { itemId: best.itemId, quantity: Math.min(best.quantity, most) };
}

/** The most new mesos the plantation adds to an average trip, before the gather rate: as if every stash were bare. */
export function plantationPerTrip(): number {
	const haul = (PLANTATION.haulMin + PLANTATION.haulMax) / 2;
	return PLANTATION.chance * (1 - PLANTATION.robbedShare) * haul;
}

export interface Visit {
	kind: VisitKind;
	/** Mesos gained, or lost to Mango. */
	amount: number;
	/** Catches Mango took from the bag instead of money. */
	taken?: BagStack;
	/** The stash was nearly empty, so the visitor went home with an ordinary haul. */
	bareStash?: boolean;
	goldenMango?: boolean;
}

const LINES = {
	haul: [
		"Mango waved you in, handed you a basket and pretended not to count.",
		"You filled every pocket. Mango says the small ones are the sweetest, and the big ones are his.",
		"Mango was asleep in a hammock. You picked quietly and only tripped over the watering can twice.",
		"Harvest day! Mango paid you in mesos and unsolicited farming advice.",
	],
	robbed: [
		"Mango called it an entrance fee. There is no sign about an entrance fee.",
		"You shook hands with Mango. Count your fingers, and then your mesos.",
		"Mango sold you a tour of the plantation. It was four steps long.",
		"Mango dropped a coconut as a distraction. It is a mango plantation. You should have known.",
	],
	stash: [
		"Under the oldest tree, the ground sounded hollow. Mango is going to be so cross.",
		"You leaned on a scarecrow and a trapdoor opened. Everybody's missing mesos are in here!",
		"The key was under the doormat. Mango thinks of everything except doormats.",
		"You followed a trail of dropped mesos all the way to the source.",
	],
	broke: [
		"Mango turned your pockets out, found a button, and gave you a biscuit for the walk home.",
		"Mango looked in your wallet, sighed, and told you to come back when you are worth robbing.",
	],
} as const;

function pick(lines: readonly string[], roll: number): string {
	return lines[Math.min(lines.length - 1, Math.floor(Math.max(0, roll) * lines.length))] ?? "";
}

/** What the visitor is told, in Mango's own style; `roll` picks between several lines for each outcome. */
export function visitText(visit: Visit, roll: number): string {
	const amount = formatMesos(visit.amount, { bold: true });
	if (visit.kind === "haul") return `${pick(LINES.haul, roll)}\n\nYou came home with ${amount}.`;

	if (visit.kind === "robbed") {
		const caught = visit.taken === undefined ? undefined : findCatch(visit.taken.itemId);
		if (visit.taken !== undefined && caught !== undefined) {
			return (
				`${pick(LINES.robbed, roll)}\n\nYour wallet was nearly empty, so Mango helped himself to ` +
				`**${String(visit.taken.quantity)} ${caught.name}** from your bag, worth ${amount}. They went into the stash.`
			);
		}
		if (visit.amount <= 0) return pick(LINES.broke, roll);
		return `${pick(LINES.robbed, roll)}\n\nMango took ${amount} from your wallet and put it in the stash. Your bank is safe.`;
	}

	return (
		`${pick(LINES.stash, roll)}\n\n` +
		(visit.bareStash === true
			? `There was not much left in the stash, so you picked mangoes instead and came home with ${amount}.`
			: `You carried off ${amount} of what Mango had taken from everybody.`)
	);
}

/** The line everybody sees. It never says what somebody lost, only that they met Mango. */
export function visitNews(name: string, visit: Visit): string {
	const found = `**${name}** found **${PLANTATION.name}**`;
	if (visit.kind === "haul") return `${found} and came back with an armful of mangoes.`;
	if (visit.kind === "robbed") return `${found}. ${PLANTATION.owner} was home, and the stash just got a little bigger.`;
	return visit.bareStash === true
		? `${found} and dug up the stash, which was almost empty. They kept the shiny one.`
		: `${found} and dug up part of the stash!`;
}
