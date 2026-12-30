import { randomInt } from "node:crypto";
import { ECONOMY } from "@config/constants";

/** How a robbery goes, as pure rules: which scene plays, what it says and how much money moves. */

type Roll = (max: number) => number;

type RobberyScene = "pickpocket" | "clean" | "jackpot" | "scraps" | "caught" | "fought" | "dog" | "slipped" | "dropped";

export interface SceneRule {
	scene: RobberyScene;
	success: boolean;
	/** Out of 100 within its style. */
	weight: number;
	/** A success takes this share of the target's wallet, from the first figure to the second. */
	take?: readonly [number, number];
	/** A failure costs this share of the robber's own wallet. */
	fine?: number;
	/** A failure costs this much, whatever the wallet holds, instead of a share. */
	stake?: number;
	/** Whether a fine goes to the person they tried to rob, rather than vanishing. */
	toTarget?: boolean;
	/** `{target}` and `{amount}` are filled in. */
	lines: readonly string[];
}

/** A normal robbery; its successes add up to `ECONOMY.robSuccessChance`. */
export const ROBBERY_SCENES: readonly SceneRule[] = [
	{
		scene: "pickpocket",
		success: true,
		weight: 18,
		take: [0.05, 0.15],
		lines: [
			"You brushed past {target} in the crowd and walked off **{amount}** richer.",
			"A quick hand in {target}'s pocket, and **{amount}** is yours.",
			"{target} never felt a thing. You lifted **{amount}**.",
		],
	},
	{
		scene: "clean",
		success: true,
		weight: 16,
		take: [0.15, 0.3],
		lines: [
			"A clean job. You slipped away from {target} with **{amount}**.",
			"You waited for {target} to look away and took **{amount}**.",
			"In and out before {target} noticed. **{amount}** stolen.",
		],
	},
	{
		scene: "jackpot",
		success: true,
		weight: 4,
		take: [0.3, 0.45],
		lines: [
			"Jackpot! {target} was carrying a fat wallet, and **{amount}** of it is now yours.",
			"{target} left their wallet wide open. You cleared out **{amount}**.",
		],
	},
	{
		scene: "scraps",
		success: true,
		weight: 2,
		take: [0.01, 0.05],
		lines: [
			"You got away, but only with **{amount}** of {target}'s loose change.",
			"{target} spotted you at the last second. You escaped with just **{amount}**.",
		],
	},
	{
		scene: "caught",
		success: false,
		weight: 20,
		fine: ECONOMY.robFinePercent,
		lines: [
			"The police caught you going through {target}'s pockets. You were fined **{amount}**.",
			"{target} called for help and a guard grabbed you. That cost you **{amount}** in fines.",
			"Caught on camera robbing {target}. The fine is **{amount}**.",
		],
	},
	{
		scene: "fought",
		success: false,
		weight: 12,
		fine: 0.1,
		toTarget: true,
		lines: [
			"{target} fought back and took **{amount}** off you instead.",
			"You picked the wrong target. {target} turned the tables and robbed you of **{amount}**.",
		],
	},
	{
		scene: "dog",
		success: false,
		weight: 8,
		fine: 0.08,
		lines: [
			"{target}'s guard dog chased you down the street. Patching yourself up cost **{amount}**.",
			"A dog you did not see coming bit you while you went for {target}. The doctor charged **{amount}**.",
		],
	},
	{
		scene: "slipped",
		success: false,
		weight: 12,
		lines: [
			"You tripped over your own feet and {target} walked off. You got nothing, but lost nothing either.",
			"{target} crossed the road before you could get close. Empty-handed this time.",
			"You lost your nerve at the last moment and left {target} alone.",
		],
	},
	{
		scene: "dropped",
		success: false,
		weight: 8,
		lines: [
			"You grabbed {target}'s wallet, then dropped it running away. Nothing gained.",
			"{target}'s wallet was empty apart from receipts. You threw it back.",
		],
	},
];

function sceneOf(scene: RobberyScene, changes: Partial<SceneRule>): SceneRule {
	const { fine: _share, ...rule } = ROBBERY_SCENES.find((found) => found.scene === scene)!;
	return { ...rule, ...changes };
}

export const ROBBERY_STYLE_NAMES = ["quick", "normal", "big"] as const;
export type RobberyStyle = (typeof ROBBERY_STYLE_NAMES)[number];

interface StyleRule {
	label: string;
	scenes: readonly SceneRule[];
	/** What the robber must have in their wallet to try, because a failure takes it. */
	stake: number;
}

/** The three ways to rob somebody: nothing to lose, the usual, or a lot either way. */
export const ROBBERY_STYLES: Readonly<Record<RobberyStyle, StyleRule>> = {
	quick: {
		label: "Quick grab",
		stake: 0,
		scenes: [
			sceneOf("pickpocket", { weight: 50, take: [0.03, 0.08] }),
			sceneOf("scraps", { weight: 5, take: [0.01, 0.03] }),
			sceneOf("slipped", { weight: 27 }),
			sceneOf("dropped", { weight: 18 }),
		],
	},
	normal: { label: "Normal", stake: 0, scenes: ROBBERY_SCENES },
	big: {
		label: "Go big",
		stake: ECONOMY.robBigStake,
		scenes: [
			sceneOf("jackpot", { weight: 20, take: [0.4, 0.6] }),
			sceneOf("caught", { weight: 45, stake: ECONOMY.robBigStake }),
			sceneOf("fought", { weight: 35, stake: ECONOMY.robBigStake }),
		],
	},
};

export function isRobberyStyle(value: string): value is RobberyStyle {
	return (ROBBERY_STYLE_NAMES as readonly string[]).includes(value);
}

/** What a style wins and how often, for the buttons, the help and the guide. */
export function styleOdds(style: RobberyStyle): { chance: number; take: [number, number]; fine: number } {
	const { scenes } = ROBBERY_STYLES[style];
	const wins = scenes.filter((rule) => rule.success);
	return {
		chance: wins.reduce((sum, rule) => sum + rule.weight, 0) / scenes.reduce((sum, rule) => sum + rule.weight, 0),
		take: [
			Math.min(...wins.map(({ take = [0, 0] }) => take[0])),
			Math.max(...wins.map(({ take = [0, 0] }) => take[1])),
		],
		fine: Math.max(...scenes.map((rule) => rule.fine ?? 0)),
	};
}

/** Where stolen money is taken back from: the wallet, or the bank when it was hidden there. */
export function takeBackFrom(
	stolen: number,
	robber: { wallet: number; bank: number },
): { from: "wallet" | "bank"; amount: number } {
	const from = robber.wallet >= stolen || robber.wallet >= robber.bank ? "wallet" : "bank";
	return { from, amount: Math.max(0, Math.min(stolen, robber[from])) };
}

interface RobberyPlan {
	rule: SceneRule;
	/** What was taken on a success, or lost on a failure; zero when nothing moved. */
	amount: number;
	/** The scene's line, with `{target}` and `{amount}` left for the caller to fill in. */
	line: string;
}

function pickScene(scenes: readonly SceneRule[], roll: Roll): SceneRule {
	const total = scenes.reduce((sum, rule) => sum + rule.weight, 0);
	let point = roll(total);

	for (const rule of scenes) {
		if (point < rule.weight) return rule;
		point -= rule.weight;
	}
	return scenes[0]!;
}

/** Decides the robbery; the caller moves the money and fills in `{target}` and `{amount}`. */
export function planRobbery(
	wallets: { robber: number; target: number },
	style: RobberyStyle,
	roll: Roll = randomInt,
): RobberyPlan {
	const rule = pickScene(ROBBERY_STYLES[style].scenes, roll);
	const line = rule.lines[roll(rule.lines.length)]!;

	if (rule.take !== undefined) {
		const [low, high] = rule.take;
		const least = Math.max(1, Math.floor(wallets.target * low));
		const most = Math.max(least, Math.floor(wallets.target * high));
		return { rule, amount: least + roll(most - least + 1), line };
	}

	return { rule, amount: rule.stake ?? Math.floor(wallets.robber * (rule.fine ?? 0)), line };
}
