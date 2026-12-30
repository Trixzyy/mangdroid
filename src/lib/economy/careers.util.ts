import { CAREERS } from "@config/constants";
import { type JobTask } from "@database/models/economy.schema";

/**
 * What happens on a shift beside the pay: a road to choose, a bug to find, a remedy to match. Every task is made here from a
 * template and random numbers, so its answer is known without asking anybody, and it is just as likely in each place.
 */

type Roll = () => number;

export interface MadeTask {
	kind: JobTask["kind"];
	/** What the member is asked, ready to show. */
	question: string;
	/** The buttons, in the order they are drawn. */
	options: string[];
	/** Which option is right; a road has none, since every road goes somewhere. */
	answer: number;
}

const pick = <T>(list: readonly T[], roll: Roll): T => list[Math.floor(roll() * list.length) % list.length]!;
const whole = (min: number, max: number, roll: Roll): number => min + Math.floor(roll() * (max - min + 1));

/** The right option and two wrong ones, with the right one equally likely in each place. */
function shuffled(right: string, wrong: readonly [string, string], roll: Roll): Pick<MadeTask, "options" | "answer"> {
	const answer = whole(0, 2, roll);
	const [first, second] = roll() < 0.5 ? wrong : [wrong[1], wrong[0]];
	const options = [first, second];
	options.splice(answer, 0, right);
	return { options, answer };
}

/** Two numbers near `right`, neither equal to it nor to each other, for wrong answers that look like slips. */
function nearMisses(right: number, slips: readonly number[]): [string, string] {
	const wrong = [...new Set(slips)].filter((value) => value !== right && value > 0);
	for (let step = 1; wrong.length < 2; step += 1) if (!wrong.includes(right + step)) wrong.push(right + step);
	return [String(wrong[0]), String(wrong[1])];
}

export const ROADS = ["The main road", "The shortcut", "Past the harbour"] as const;

const DROPS = [
	"a crate of mangoes to the harbour",
	"a wedding cake to the hill",
	"forty chairs to the school",
	"a very quiet piano to the third floor",
	"somebody's cat tree to the other side of town",
];

function road(roll: Roll): MadeTask {
	return {
		kind: "road",
		question: `You have to take ${pick(DROPS, roll)}. Which way do you go?\n\n-# The main road always tips a little. The shortcut tips more, or nothing. There is bait for sale by the harbour, and they like you.`,
		options: [...ROADS],
		answer: -1,
	};
}

/** The second kind of delivery: which pair of parcels fills the van exactly. */
function van(roll: Roll): MadeTask {
	const [a, b] = [whole(12, 30, roll), whole(31, 50, roll)];
	const space = a + b;
	const c = b + whole(3, 9, roll);
	const label = (x: number, y: number): string => `${String(x)} kg and ${String(y)} kg`;
	return {
		kind: "van",
		question: `The van has room for exactly **${String(space)} kg**. Which two parcels fill it?`,
		...shuffled(label(a, b), [label(a, c), label(b, c)], roll),
	};
}

const THINGS = ["mangoes", "boxes", "tickets", "points", "sandwiches"];

/** Three steps with a comment each, one of which does not do what its comment says. */
function bug(roll: Roll): MadeTask {
	const thing = pick(THINGS, roll);
	const [start, times, plus] = [whole(3, 9, roll), whole(2, 6, roll), whole(2, 9, roll)];
	const good = [`let ${thing} = ${String(start)};`, `${thing} *= ${String(times)};`, `${thing} -= ${String(plus)};`];
	const bad = [
		`let ${thing} = ${String(start + whole(1, 3, roll))};`,
		pick([`${thing} += ${String(times)};`, `${thing} *= ${String(times + 1)};`], roll),
		pick([`${thing} += ${String(plus)};`, `${thing} -= ${String(plus + 1)};`], roll),
	];
	const comments = [`start with ${String(start)}`, `${String(times)} times as many`, `take ${String(plus)} away`];
	const answer = whole(0, 2, roll);
	const lines = good.map(
		(line, index) => `// ${String(index + 1)}. ${comments[index]!}\n${index === answer ? bad[index]! : line}`,
	);
	return {
		kind: "bug",
		question: `One line does not do what its comment says. Which one?\n\`\`\`js\n${lines.join("\n")}\n\`\`\``,
		options: ["Line 1", "Line 2", "Line 3"],
		answer,
	};
}

/** The second kind: what a short piece of code ends up with. */
function output(roll: Roll): MadeTask {
	const thing = pick(THINGS, roll);
	const [start, each, rounds] = [whole(2, 9, roll), whole(2, 7, roll), whole(3, 6, roll)];
	const right = start + each * rounds;
	return {
		kind: "output",
		question: `What does this print?\n\`\`\`js\nlet ${thing} = ${String(start)};\nfor (let i = 0; i < ${String(rounds)}; i++) ${thing} += ${String(each)};\nconsole.log(${thing});\n\`\`\``,
		...shuffled(String(right), nearMisses(right, [right - each, right + each]), roll),
	};
}

/** A complaint and the one remedy that fits it; every remedy fits only its own. */
export const COMPLAINTS: readonly { says: string; remedy: string }[] = [
	{ says: "I looked at a screen all night and now everything is square.", remedy: "An early night" },
	{ says: "I ate eleven mangoes. On purpose.", remedy: "Mint tea" },
	{ says: "I was outside all day and now I match the lobster.", remedy: "Aftersun" },
	{ says: "I have had the hiccups since Tuesday.", remedy: "Holding your breath" },
	{ says: "I lifted a sofa to look for one crisp.", remedy: "A heat pack" },
	{ says: "I walked twenty miles in new shoes.", remedy: "Plasters" },
	{ says: "I shouted at a football match and now nobody can hear me.", remedy: "Throat sweets" },
	{ says: "I cannot read the menu unless it is across the room.", remedy: "Reading glasses" },
];

function remedy(roll: Roll): MadeTask {
	const case_ = pick(COMPLAINTS, roll);
	const others = COMPLAINTS.filter((entry) => entry !== case_);
	const first = pick(others, roll);
	const second = pick(
		others.filter((entry) => entry !== first),
		roll,
	);
	return {
		kind: "remedy",
		question: `Your patient says: “${case_.says}”\nWhat do you give them?`,
		...shuffled(case_.remedy, [first.remedy, second.remedy], roll),
	};
}

/** The second kind: how many tablets a course comes to. */
function course(roll: Roll): MadeTask {
	const [each, times, days] = [whole(1, 3, roll), whole(2, 4, roll), whole(3, 9, roll)];
	const right = each * times * days;
	return {
		kind: "course",
		question: `A patient takes **${String(each)}** ${each === 1 ? "vitamin" : "vitamins"}, **${String(times)}** times a day, for **${String(days)}** days.\nHow many do you hand over?`,
		...shuffled(String(right), nearMisses(right, [right - each * times, right + times]), roll),
	};
}

const TASKS: Readonly<Record<string, readonly [(roll: Roll) => MadeTask, (roll: Roll) => MadeTask]>> = {
	delivery_driver: [road, van],
	programmer: [bug, output],
	doctor: [remedy, course],
};

/** What a shift in this job asks, if anything: the second kind joins in once somebody has the shifts for it. */
export function makeTask(jobId: string, experience: number, roll: Roll): MadeTask | null {
	const kinds = TASKS[jobId];
	if (kinds === undefined) return null;
	const kind = experience >= CAREERS.secondKindAt && roll() < 0.5 ? kinds[1] : kinds[0];
	return kind(roll);
}

export interface TaskOutcome {
	/** What it adds, on top of a shift already paid. */
	mesos: number;
	bait: number;
	/** Whether it went well, for a task that can go badly. */
	right: boolean;
}

/** What a choice is worth, for a shift that paid `pay`. */
export function outcomeOf(task: Pick<JobTask, "kind" | "answer" | "pay">, choice: number, roll: Roll): TaskOutcome {
	const share = (of: number): number => Math.floor(task.pay * of);
	if (task.kind === "road") {
		if (choice === 0) return { mesos: share(CAREERS.road.sure), bait: 0, right: true };
		if (choice === 2) return { mesos: 0, bait: CAREERS.road.bait, right: true };
		const through = roll() < CAREERS.road.chance;
		return { mesos: through ? share(CAREERS.road.risky) : 0, bait: 0, right: through };
	}
	const right = choice === task.answer;
	return { mesos: right ? share(CAREERS.right[task.kind]) : 0, bait: 0, right };
}

/** The titles a profession earns, by the shifts worked in it. */
export const CAREER_TITLES: Readonly<Record<string, readonly { at: number; id: string; name: string }[]>> = {
	delivery_driver: [
		{ at: 10, id: "learner_driver", name: "Learner Driver" },
		{ at: 25, id: "road_regular", name: "Road Regular" },
		{ at: 50, id: "shortcut_expert", name: "Shortcut Expert" },
	],
	programmer: [
		{ at: 10, id: "bug_spotter", name: "Bug Spotter" },
		{ at: 25, id: "semicolon_keeper", name: "Keeper of Semicolons" },
		{ at: 50, id: "works_on_my_machine", name: "Works on My Machine" },
	],
	doctor: [
		{ at: 10, id: "bedside_manner", name: "Good Bedside Manner" },
		{ at: 25, id: "second_opinion", name: "Second Opinion" },
		{ at: 50, id: "mango_medicine", name: "Head of Mango Medicine" },
	],
};

/** The title this very shift earned, if it did. */
export function careerTitleAt(jobId: string, experience: number): string | undefined {
	return CAREER_TITLES[jobId]?.find((title) => title.at === experience)?.id;
}

/** The next title a profession has to give, for its page in the shop. */
export function nextCareerTitle(jobId: string, experience: number): { at: number; name: string } | undefined {
	return CAREER_TITLES[jobId]?.find((title) => title.at > experience);
}

/** When somebody can take another job, or null when they can now. */
export function jobFreeAt(changedAt: Date | null | undefined, now: number): number | null {
	const at = (changedAt?.getTime() ?? 0) + CAREERS.changeMs;
	return changedAt && at > now ? at : null;
}
