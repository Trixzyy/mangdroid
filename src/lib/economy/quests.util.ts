import { QUESTS } from "@config/constants";
import { inlineIcon } from "@core/emoji";
import { type EconomyAccount } from "@database/models/economy.schema";
import { businessWorth } from "@database/moneyHeld.util";
import { toolFor } from "@lib/economy/gathering.util";
import { atRate } from "@testify/shared";

/** A task the bot counts, towards today's quests and the lifetime totals achievements read. */
export type Deed = "work" | "daily" | "fish" | "hunt" | "scout" | "sell" | "feed" | "walk" | "heist" | "quest";

type Needs = "rod" | "rifle" | "pet";

export interface Quest {
	id: string;
	deed: Deed;
	target: number;
	/** Before the server's quest rate. */
	reward: number;
	text: string;
	needs?: Needs;
}

export const QUEST_POOL: readonly Quest[] = [
	{ id: "work_2", deed: "work", target: 2, reward: 400, text: "Work 2 shifts" },
	{ id: "work_4", deed: "work", target: 4, reward: 700, text: "Work 4 shifts" },
	{ id: "daily", deed: "daily", target: 1, reward: 250, text: "Collect your daily" },
	{ id: "fish_3", deed: "fish", target: 3, reward: 450, text: "Go fishing 3 times", needs: "rod" },
	{ id: "fish_6", deed: "fish", target: 6, reward: 700, text: "Go fishing 6 times", needs: "rod" },
	{ id: "hunt_3", deed: "hunt", target: 3, reward: 450, text: "Go hunting 3 times", needs: "rifle" },
	{ id: "scout_2", deed: "scout", target: 2, reward: 350, text: "Go scouting twice" },
	{ id: "scout_4", deed: "scout", target: 4, reward: 600, text: "Go scouting 4 times" },
	{ id: "sell_10", deed: "sell", target: 10, reward: 450, text: "Sell 10 catches from your bag" },
	{ id: "feed", deed: "feed", target: 1, reward: 250, text: "Feed your pet", needs: "pet" },
	{ id: "walk", deed: "walk", target: 1, reward: 250, text: "Walk your pet", needs: "pet" },
	{ id: "heist", deed: "heist", target: 1, reward: 500, text: "Take part in a heist" },
];

export function findQuest(id: string): Quest | undefined {
	return QUEST_POOL.find((quest) => quest.id === id);
}

/** The UTC day a moment falls on, which is when quests turn over. */
export function questDay(now: number): string {
	return new Date(now).toISOString().slice(0, 10);
}

/** The next UTC midnight after `now`, when a new set of quests is picked. */
export function nextQuestDay(now: number): number {
	const day = new Date(now);
	return Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + 1);
}

/** A small seeded generator, so a member's quests for a day can be picked again and come out the same in a test. */
function seeded(seed: string): () => number {
	let hash = 2166136261;
	for (const char of seed) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
	let state = hash >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

function canDo(quest: Quest, account: Pick<EconomyAccount, "inventory" | "pet">): boolean {
	if (quest.needs === "rod") return toolFor(account.inventory, "fish") !== undefined;
	if (quest.needs === "rifle") return toolFor(account.inventory, "hunt") !== undefined;
	if (quest.needs === "pet") return typeof account.pet?.petId === "string";
	return true;
}

/** Today's quests: tasks this member can do now, each a different kind, picked by a seed so it is stable. */
export function pickQuests(seed: string, account: Pick<EconomyAccount, "inventory" | "pet">): string[] {
	const random = seeded(seed);
	const shuffled = QUEST_POOL.filter((quest) => canDo(quest, account));
	for (let index = shuffled.length - 1; index > 0; index -= 1) {
		const swap = Math.floor(random() * (index + 1));
		[shuffled[index], shuffled[swap]] = [shuffled[swap]!, shuffled[index]!];
	}
	const picked: Quest[] = [];
	for (const quest of shuffled) {
		if (picked.length === QUESTS.perDay) break;
		if (!picked.some((other) => other.deed === quest.deed)) picked.push(quest);
	}
	return picked.map((quest) => quest.id);
}

/**
 * What could take one of today's quests' place: something they can do, of a kind not on today's list or begun, and never
 * a quest they had today. Picked by the same kind of seed, so asking twice answers the same.
 */
export function replacementFor(
	seed: string,
	account: Pick<EconomyAccount, "inventory" | "pet" | "quests">,
	out: string,
): Quest | undefined {
	const { ids = [], swapped = [], progress = {} } = account.quests ?? {};
	const had = new Set([...ids, ...swapped]);
	const kinds = new Set(ids.filter((id) => id !== out).map((id) => findQuest(id)?.deed));
	const open = QUEST_POOL.filter(
		(quest) =>
			canDo(quest, account) && !had.has(quest.id) && !kinds.has(quest.deed) && (progress[quest.deed] ?? 0) === 0,
	);
	return open[Math.floor(seeded(`${seed}:${out}`)() * open.length)];
}

export interface QuestState {
	quest: Quest;
	progress: number;
	done: boolean;
	claimed: boolean;
}

/** Today's quests as they stand; empty when the stored ones are from another day, which the next task replaces. */
export function questStates(account: Pick<EconomyAccount, "quests">, day: string): QuestState[] {
	const stored = account.quests;
	if (stored?.day !== day) return [];
	return stored.ids.flatMap((id) => {
		const quest = findQuest(id);
		if (!quest) return [];
		const progress = Math.min(quest.target, stored.progress[quest.deed] ?? 0);
		return [{ quest, progress, done: progress >= quest.target, claimed: stored.claimed.includes(id) }];
	});
}

/** The quests this task's count has just carried over the line, so the reply can say so. */
export function justFinished(
	account: Pick<EconomyAccount, "quests">,
	day: string,
	deed: Deed,
	amount: number,
): Quest[] {
	const count = account.quests?.day === day ? (account.quests.progress[deed] ?? 0) : 0;
	return questStates(account, day)
		.filter(({ quest, claimed }) => !claimed && quest.deed === deed)
		.filter(({ quest }) => count >= quest.target && count - amount < quest.target)
		.map(({ quest }) => quest);
}

type Stat = Deed | "worked" | "heistSuccess" | "dailyStreak" | "prestige";

export interface Achievement {
	id: string;
	name: string;
	text: string;
	stat: Stat;
	target: number;
	/** Before the server's quest rate. */
	reward: number;
}

export const ACHIEVEMENTS: readonly Achievement[] = [
	{ id: "first_shift", name: "Clocked in", text: "Work your first shift", stat: "worked", target: 1, reward: 250 },
	{ id: "hard_worker", name: "Hard worker", text: "Work 50 shifts", stat: "worked", target: 50, reward: 3000 },
	{ id: "career", name: "Career", text: "Work 250 shifts", stat: "worked", target: 250, reward: 12_000 },
	{ id: "angler", name: "Angler", text: "Go fishing 50 times", stat: "fish", target: 50, reward: 3000 },
	{
		id: "master_angler",
		name: "Master angler",
		text: "Go fishing 500 times",
		stat: "fish",
		target: 500,
		reward: 15_000,
	},
	{ id: "tracker", name: "Tracker", text: "Go hunting 50 times", stat: "hunt", target: 50, reward: 3000 },
	{ id: "big_game", name: "Big game", text: "Go hunting 500 times", stat: "hunt", target: 500, reward: 15_000 },
	{ id: "explorer", name: "Explorer", text: "Go scouting 50 times", stat: "scout", target: 50, reward: 3000 },
	{ id: "trader", name: "Trader", text: "Sell 500 catches", stat: "sell", target: 500, reward: 5000 },
	{ id: "carer", name: "Good carer", text: "Feed your pet 30 times", stat: "feed", target: 30, reward: 3000 },
	{ id: "crew", name: "In the crew", text: "Pull off 5 heists", stat: "heistSuccess", target: 5, reward: 4000 },
	{ id: "streak_7", name: "Regular", text: "Reach a 7-day daily streak", stat: "dailyStreak", target: 7, reward: 2000 },
	{
		id: "streak_30",
		name: "Devoted",
		text: "Reach a 30-day daily streak",
		stat: "dailyStreak",
		target: 30,
		reward: 10_000,
	},
	{ id: "questing", name: "Questing", text: "Finish 25 quests", stat: "quest", target: 25, reward: 5000 },
	{ id: "questing_100", name: "Quest master", text: "Finish 100 quests", stat: "quest", target: 100, reward: 20_000 },
	{
		id: "prestige_1",
		name: "Fresh start",
		text: "Prestige for the first time",
		stat: "prestige",
		target: 1,
		reward: 0,
	},
	{ id: "prestige_10", name: "Legend", text: "Prestige ten times", stat: "prestige", target: 10, reward: 0 },
];

type StatSource = Pick<EconomyAccount, "worked" | "heistSuccess" | "dailyStreak" | "deeds" | "prestige">;

export function statOf(account: StatSource, stat: Stat): number {
	if (stat === "worked") return account.worked;
	if (stat === "heistSuccess") return account.heistSuccess;
	if (stat === "dailyStreak") return account.dailyStreak;
	if (stat === "prestige") return account.prestige ?? 0;
	return account.deeds?.[stat] ?? 0;
}

/** Achievements reached and not yet recorded. */
export function dueAchievements(account: StatSource & Pick<EconomyAccount, "achievements">): Achievement[] {
	const earned = new Set((account.achievements ?? []).map((entry) => entry.id));
	return ACHIEVEMENTS.filter((entry) => !earned.has(entry.id) && statOf(account, entry.stat) >= entry.target);
}

/** What an account's businesses cost, together. */
export function businessesWorth(businesses: EconomyAccount["businesses"] | undefined): number {
	return (businesses ?? []).reduce((sum, business) => sum + businessWorth(business), 0);
}

/** What a member is worth for prestige: the money and property it gives up. `prestigeAccount` checks the same sum. */
export function netWorthOf(account: Partial<Pick<EconomyAccount, "wallet" | "bank" | "house" | "businesses">>): number {
	return (
		(account.wallet ?? 0) + (account.bank ?? 0) + (account.house?.value ?? 0) + businessesWorth(account.businesses)
	);
}

/** The net worth the next prestige asks for, from the level held now. */
export function prestigeCost(level: number): number {
	return QUESTS.prestigeStep * (level + 1);
}

/** The lasting share a prestige level adds to work, the daily, gathering, property and daily quests. */
export function prestigeShare(level: number | undefined): number {
	return Math.min(Math.max(0, level ?? 0), QUESTS.prestigeMax) * QUESTS.prestigeShare;
}

/** An amount with a prestige on top and no pet, for property and daily quests. Whole percents, so nothing is lost to rounding. */
export function prestiged(amount: number, level: number | undefined): number {
	return amount + Math.floor((amount * Math.round(prestigeShare(level) * 100)) / 100);
}

/** What a daily quest, or the bonus for all of them, pays at the server's rate and with a prestige. */
export function questPay(reward: number, questRate: number, prestige: number | undefined): number {
	return prestiged(atRate(reward, questRate), prestige);
}

/** The badge beside a prestiged name; nothing before the first. */
export function prestigeBadge(level: number | undefined): string {
	const held = Math.min(Math.max(0, level ?? 0), QUESTS.prestigeMax);
	return held === 0 ? "" : `${inlineIcon("star")}${held > 1 ? String(held) : ""}`;
}
