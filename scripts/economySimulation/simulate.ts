import { type Contract, contribute, isFilled, openContract, paidFor } from "./contracts";
import {
	type Assumptions,
	castOf,
	drawAssumptions,
	type Group,
	type PlayingGroup,
	POPULATION,
	type Sizes,
	type Temperament,
} from "./people";
import { giveToProject, type ProjectRules, type ProjectRun, startProject } from "./project";
import { countOf, type Roll, stream } from "./random";
import {
	ACTIVITIES,
	type Activity,
	coffeeFor,
	CONTRACT,
	FACILITY_PRICES,
	KITS,
	type Profession,
	PROFESSIONS,
	type Rules,
	PROTECTED_MINUTES,
	type Step,
	STEP_NEEDS,
	STEPS,
	SUPERMARKET_SHARE,
} from "./rules";
import { HABITS, MINUTES_A_DAY, newWork, shiftsOn, type WorkState } from "./schedule";
import { ECONOMY, ECONOMY_COOLDOWNS, MINUTE_MS, QUESTS } from "@config/constants";
import { rollCatch, scoutExpectedCoins, TOOLS } from "@lib/economy/gathering.util";
import { prestigeCost, QUEST_POOL } from "@lib/economy/quests.util";
import { begPay, dailyPay, heistChance, heistMultiplier, jobLevelFor, shiftPay } from "@lib/economy/rewards.util";
import { planRobbery } from "@lib/economy/robbery.util";
import { BUSINESSES, findShopItem, HOUSES } from "@lib/economy/shop.util";

/** One server of 54 people, a day at a time, through the bot's own payouts and the planned rules. */

const WORK_WAIT = ECONOMY_COOLDOWNS.work / MINUTE_MS;
const ROB_WAIT = ECONOMY_COOLDOWNS.rob / MINUTE_MS;
const QUEST_REWARD = QUEST_POOL.reduce((sum, quest) => sum + quest.reward, 0) / QUEST_POOL.length;
/** ASSUMED: one common pet, what it costs, eats in a day and adds to shifts and gathering. */
const PET = { price: 30_000, food: 48, boost: 0.16, buysAbove: 60_000 } as const;
/** ASSUMED: nobody carries more than this, however rich they are. */
const MOST_CARRIED = 60_000;
const MINIMUM_FINE = 250;
const LEAST_STAKE = 100;

type ToolTable = "rod" | "carbon" | "rifle";

interface Tool {
	left: number;
	repaired: number;
}

interface Person extends Temperament {
	id: number;
	money: number;
	house: number;
	businesses: number[];
	facilities: Record<string, number>;
	prestige: number;
	work: WorkState;
	lastActive: number;
	streak: number;
	shifts: number;
	level: number;
	experience: Partial<Record<Profession, number>>;
	laptop: boolean;
	pet: boolean;
	tools: Partial<Record<ToolTable, Tool>>;
	kits: number;
	/** The day somebody last mended one of their tools. */
	mendedOn: number;
	/** The minute, counted from the start of the run, until which nobody can rob them. */
	protectedUntil: number;
	casts: number;
	starterCasts: number;
	bait: number;
	padlocks: number;
	stepsDone: Set<Step>;
	firsts: Partial<Record<string, number>>;
	flows: Record<string, number>;
	daysPlayed: number;
}

export interface Snapshot {
	supply: number;
	liquid: number;
	top10: number;
	middle: Record<PlayingGroup, number>;
	middleActive: number;
}

export interface Result {
	at: Record<number, Snapshot>;
	/** Mesos created (positive) and destroyed (negative) by source. Transfers between people are not in here. */
	ledger: Record<string, number>;
	assumed: Assumptions;
	prestiges: number;
	firstPrestige: Record<"heavy" | "regular", number | null>;
	contracts: { opened: number; filled: number; paid: number; helpers: number };
	kits: { made: number; used: number; saved: number; bestDay: number; mechanicDays: number };
	/** Mesos earned on a day played, by group and source. */
	perDay: Record<PlayingGroup, Record<string, number>>;
	mostRepaired: number;
	robberies: { tried: number; took: number; protectedTarget: number; padlocked: number };
	/** How many of the people who follow First steps finished each. */
	steps: Record<Step, number>;
	/** Every robbery that took something, so the hour between two on one person can be checked. */
	taken: { target: number; minute: number }[];
	questDays: { all: number; any: number };
	/** Total wealth at the end of each day. */
	supplyByDay: number[];
	/** Mesos created by the end of each day, prestige and spending left out. */
	createdByDay: number[];
	project: ProjectRun | null;
}

interface Options {
	seed?: number;
	days?: number;
	fixed?: Partial<Assumptions>;
	sizes?: Sizes;
	/** Runs the Server Project from its start day on. */
	project?: ProjectRules;
}

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;
const toolFor = (table: ToolTable) => TOOLS.find((tool) => tool.table === table)!;
const toolPrice = (table: ToolTable) => findShopItem(toolFor(table).itemId)!.price;

/** What the uses in one kit cost when they are bought with a new tool. */
export function kitWorth(table: ToolTable): number {
	return (KITS.uses[table] * toolPrice(table)) / toolFor(table).uses;
}

function property(person: Person): number {
	const house = person.house < 0 ? 0 : HOUSES[person.house]!.price;
	return house + person.businesses.reduce((sum, index) => sum + BUSINESSES[index]!.price, 0);
}

function professionOf(person: Person, rules: Rules, assumed: Assumptions): Profession | null {
	if (person.group === "occasional") return rules.steps && person.followsSteps ? "delivery_driver" : null;
	const doctorOpen = person.laptop && person.shifts >= rules.doctorShifts;
	if (!rules.careers || person.shifts < 10) {
		return person.laptop ? (doctorOpen ? "doctor" : "programmer") : "delivery_driver";
	}
	const doctors = person.group === "heavy" ? assumed.picksDoctor : Math.min(0.9, assumed.picksDoctor + 0.15);
	const rest = (person.profession - doctors) / (1 - doctors);
	if (person.profession < doctors) return doctorOpen ? "doctor" : "delivery_driver";
	if (rest < 0.4) return "ranger";
	if (rest < 0.75) return "mechanic";
	return person.laptop ? "programmer" : "delivery_driver";
}

export function simulate(rules: Rules, options: Options = {}): Result {
	const { seed = 1, days = 180, fixed = {}, sizes } = options;
	const assumed = drawAssumptions(seed, fixed);
	const people: Person[] = castOf(seed, assumed, sizes).map((temperament, id) => ({
		...temperament,
		id,
		money: ECONOMY.startingWallet,
		house: -1,
		businesses: [],
		facilities: {},
		prestige: 0,
		work: newWork(),
		lastActive: -9,
		streak: 0,
		shifts: 0,
		level: 0,
		experience: {},
		laptop: false,
		pet: false,
		tools: {},
		kits: 0,
		mendedOn: -1,
		protectedUntil: 0,
		casts: 0,
		starterCasts: 0,
		bait: 0,
		padlocks: 0,
		stepsDone: new Set(),
		firsts: {},
		flows: {},
		daysPlayed: 0,
	}));
	const ledger: Record<string, number> = {};
	const at: Record<number, Snapshot> = {};
	const contracts = { opened: 0, filled: 0, paid: 0, helpers: 0 };
	const kits = { made: 0, used: 0, saved: 0, bestDay: 0, mechanicDays: 0 };
	const done: Record<Activity, number>[] = [];
	const played: Set<number>[] = [];
	const robbed = { tried: 0, took: 0, protectedTarget: 0, padlocked: 0 };
	const taken: Result["taken"] = [];
	const questDays = { all: 0, any: 0 };
	let contract: Contract | null = null;
	let prestiges = 0;
	let mostRepaired = 0;
	const project = options.project === undefined ? null : startProject(options.project);
	const supplyByDay: number[] = [];
	const createdByDay: number[] = [];
	let created = 0;

	const pay = (person: Person, source: string, amount: number): void => {
		const whole = Math.trunc(amount);
		person.money += whole;
		ledger[source] = (ledger[source] ?? 0) + whole;
		person.flows[source] = (person.flows[source] ?? 0) + whole;
		if (whole > 0) created += whole;
	};
	const discount = (person: Person): number =>
		rules.facilities ? 1 - SUPERMARKET_SHARE * (person.facilities.supermarket ?? 0) : 1;

	for (let day = 1; day <= days; day += 1) {
		const on = (purpose: string, person?: Person): Roll => stream(seed, purpose, person?.id ?? "server", day);
		const today: Record<Activity, number> = { work: 0, fish: 0, hunt: 0, scout: 0, quest: 0 };
		done.push(today);
		played.push(new Set());

		const record = (person: Person, activity: Activity): void => {
			today[activity] += 1;
			if (contract === null) return;
			const expert = contract.professions.some((name) => (person.experience[name] ?? 0) >= CONTRACT.expertShifts);
			contribute(contract, person.id, activity, rules.careers && expert);
		};
		const step = (person: Person, name: Step): void => {
			if (!rules.steps || !person.followsSteps || person.stepsDone.has(name)) return;
			person.stepsDone.add(name);
			const { mesos = 0, starterCasts = 0, bait = 0, padlocks = 0 }: Partial<Record<string, number>> = STEPS[name];
			person.starterCasts += starterCasts;
			person.bait += bait;
			person.padlocks += padlocks;
			if (mesos > 0) pay(person, "first steps", mesos);
		};
		const sell = (person: Person, price: number): void => {
			pay(person, "gathering", price);
			if (price > 0) step(person, "sale");
		};

		if (rules.contracts && (day - 1) % CONTRACT.days === 0) {
			const recent = done.slice(-CONTRACT.history - 1, -1);
			const active = new Set(played.slice(-CONTRACT.history - 1, -1).flatMap((set) => [...set]));
			const average = Object.fromEntries(
				ACTIVITIES.map((activity) => [
					activity,
					recent.length < CONTRACT.history
						? 0
						: (recent.reduce((sum, entry) => sum + entry[activity], 0) / recent.length) * CONTRACT.days,
				]),
			) as Record<Activity, number>;
			const open = recent.length < CONTRACT.history || active.size >= CONTRACT.leastPeople;
			contract = open ? openContract(Math.floor(day / CONTRACT.days), average) : null;
			if (open) contracts.opened += 1;
		}

		const online = people.filter((person) => {
			const chance = Math.min(0.98, POPULATION[person.group].active * Math.min(1.1, assumed.activity));
			return on("online", person)() < chance;
		});
		online.forEach((person) => played.at(-1)!.add(person.id));

		for (const person of people) {
			const share = person.prestige * QUESTS.prestigeShare;
			if (day - person.lastActive <= 1) {
				const planned = rules.income as Record<string, number>;
				const house = person.house < 0 ? null : HOUSES[person.house]!;
				const hourly =
					(house === null ? 0 : (planned[house.id] ?? house.income)) +
					person.businesses.reduce((sum, index) => {
						const business = BUSINESSES[index]!;
						return sum + (planned[business.id] ?? business.income);
					}, 0);
				pay(person, "property", hourly * 24 * (rules.widePrestige ? 1 + share : 1));
			}
			if (!online.includes(person)) {
				person.streak = 0;
				continue;
			}
			person.lastActive = day;
			person.daysPlayed += 1;

			const habits = POPULATION[person.group];
			const busy = assumed.activity;
			const boost = 1 + share + (person.pet ? PET.boost : 0);

			if (countOf(on("daily", person), Math.min(1, habits.daily * busy)) > 0) {
				person.streak = Math.min(ECONOMY.dailyStreakCap, person.streak + 1);
				pay(person, "daily", dailyPay(person.streak, 100) * (1 + share));
				step(person, "daily");
			}

			const shifts = shiftsOn(
				day,
				HABITS[person.group as PlayingGroup],
				person.work,
				WORK_WAIT,
				coffeeFor(rules, person.facilities.coffee_shop ?? 0),
				busy,
				(name) => on(name, person),
			);
			const task = on("task", person);
			for (const _ of shifts) {
				const job = professionOf(person, rules, assumed);
				const [luck, extraRoll, second] = [task(), task(), task()];
				let base = 150 + luck * 450;
				if (job !== null) {
					step(person, "job");
					const { pay: basePay, extra, chance } = PROFESSIONS[job];
					const works = extraRoll < (chance === "answersRight" ? assumed.answersRight : chance);
					base = basePay * (rules.careers && works ? 1 + extra : 1);
				}
				pay(person, "work", shiftPay(Math.round(base), person.level, 100).pay * boost);
				person.shifts += 1;
				person.level = jobLevelFor(person.shifts, person.level);
				if (job !== null) person.experience[job] = (person.experience[job] ?? 0) + 1;
				if (rules.careers && job === "ranger") {
					const table = luck < 0.5 ? (["rifle"] as const) : (["carbon", "carbon"] as const);
					table.forEach((name, index) => sell(person, rollCatch(name, index === 0 ? extraRoll : second).price * boost));
				}
				if (rules.careers && job === "mechanic" && person.kits < KITS.held) {
					person.kits += 1;
					kits.made += 1;
				}
				record(person, "work");
				step(person, "shift");
				if (person.shifts >= STEP_NEEDS.shifts) {
					step(person, "profession");
					person.firsts.profession ??= day;
				}
			}
			if (!person.laptop && person.group !== "occasional" && person.money > 7500) {
				pay(person, "tools", -findShopItem("laptop")!.price * discount(person));
				person.laptop = true;
			}

			const begging = on("beg", person);
			for (let left = countOf(begging, habits.beg * busy); left > 0; left -= 1) {
				pay(person, "begging", begPay(person.money, begging(), 100));
			}

			const gather = (activity: "fish" | "hunt", tables: readonly ToolTable[]): void => {
				const roll = on(activity, person);
				for (let left = countOf(roll, habits[activity] * busy); left > 0; left -= 1) {
					const luck = roll();
					let table = tables.find((name) => (person.tools[name]?.left ?? 0) > 0);
					const starter = table === undefined && activity === "fish" && person.starterCasts > 0;
					if (starter) {
						table = "rod";
						person.starterCasts -= 1;
					} else if (table === undefined) {
						table = tables.find((name) => person.money > toolPrice(name) * discount(person) * 1.2);
						if (table === undefined) return;
						pay(person, "tools", -toolPrice(table) * discount(person));
						person.tools[table] = { left: toolFor(table).uses, repaired: 0 };
					}
					if (!starter) person.tools[table]!.left -= 1;
					const baited = activity === "fish" && person.bait > 0;
					if (baited) person.bait -= 1;
					sell(person, rollCatch(table, luck, baited).price * boost);
					record(person, activity);
					if (activity === "fish") {
						person.casts += 1;
						if (person.casts >= STEP_NEEDS.casts) step(person, "fiveCasts");
					}
				}
			};
			gather("fish", ["carbon", "rod"]);
			gather("hunt", ["rifle"]);
			for (let left = countOf(on("scout", person), habits.scout * busy); left > 0; left -= 1) {
				pay(person, "gathering", scoutExpectedCoins("wild") * boost);
				record(person, "scout");
			}

			// A swapped quest is finished about as often as not by somebody who finishes them anyway.
			const swaps = rules.facilities && habits.quests > 0 ? 0.25 * (person.facilities.tech_company ?? 0) : 0;
			const questing = on("quest", person);
			const finishes = Math.min(1, (habits.quests * busy + swaps) / QUESTS.perDay);
			const finished = Array.from({ length: QUESTS.perDay }, () => questing() < finishes).filter(Boolean).length;
			const questShare = rules.widePrestige ? 1 + share : 1;
			for (let left = finished; left > 0; left -= 1) {
				pay(person, "quests", QUEST_REWARD * questShare);
				record(person, "quest");
				step(person, "quest");
			}
			if (finished > 0) questDays.any += 1;
			if (finished === QUESTS.perDay) {
				questDays.all += 1;
				pay(person, "all three quests", QUESTS.allDoneBonus * questShare);
			}
			if (person.money >= STEP_NEEDS.banked) step(person, "bank");

			if (person.pet) {
				const level = rules.facilities ? (person.facilities.restaurant ?? 0) : 0;
				pay(person, "pets", -PET.food * (1 - level / 2));
			} else if (person.group !== "occasional" && person.money > PET.buysAbove) {
				pay(person, "pets", -PET.price);
				person.pet = true;
			}
		}

		if (rules.careers) mend(day, online);
		heists(online, on("heist"));
		robberies(day, online, (robber) => on("rob", robber));
		for (const person of online) spend(day, person, on("spend", person));

		if (contract !== null && (day % CONTRACT.days === 0 || isFilled(contract))) {
			const paid = paidFor(contract);
			paid.forEach((id) => pay(people[id]!, "contracts", CONTRACT.reward));
			contracts.filled += isFilled(contract) ? 1 : 0;
			contracts.paid += paid.length;
			contracts.helpers += contract.own.size;
			contract = null;
		}
		if (project !== null && options.project !== undefined) {
			giveToProject(options.project, project, { seed, day, people, online }, (person, amount) =>
				pay(person, "project", -amount),
			);
		}
		for (const person of online) prestige(day, person);
		supplyByDay.push(people.reduce((sum, person) => sum + person.money + property(person), 0));
		createdByDay.push(created);
		if ([30, 60, 90, 180, 365].includes(day) || day === days) at[day] = snapshot();
	}

	/** Each kit goes to its Mechanic's own tools first, then sometimes to somebody else's; nobody is mended twice a day. */
	function mend(day: number, online: Person[]): void {
		const roll = stream(seed, "mend", day);
		for (const mechanic of online) {
			const helps = roll() < assumed.helpsOthers;
			const others = online.filter((other) => other !== mechanic);
			const first = Math.floor(roll() * Math.max(1, others.length));
			let saved = 0;
			if (professionOf(mechanic, rules, assumed) === "mechanic") kits.mechanicDays += 1;
			for (const owner of [mechanic, ...(helps ? [...others.slice(first), ...others.slice(0, first)] : [])]) {
				if (mechanic.kits === 0) break;
				if (owner.mendedOn === day) continue;
				const table = (["carbon", "rifle", "rod"] as const).find((name) => {
					const tool = owner.tools[name];
					const { uses } = toolFor(name);
					if (tool === undefined || tool.left <= 0) return false;
					return tool.left + KITS.uses[name] <= uses && tool.repaired + KITS.uses[name] <= uses;
				});
				if (table === undefined) continue;
				const tool = owner.tools[table]!;
				tool.left += KITS.uses[table];
				tool.repaired += KITS.uses[table];
				mostRepaired = Math.max(mostRepaired, tool.repaired / toolFor(table).uses);
				owner.mendedOn = day;
				mechanic.kits -= 1;
				kits.used += 1;
				saved += kitWorth(table);
			}
			kits.saved += saved;
			kits.bestDay = Math.max(kits.bestDay, saved);
		}
	}

	function heists(online: Person[], roll: Roll): void {
		const seats = online
			.flatMap((person) =>
				Array.from({ length: countOf(roll, POPULATION[person.group].heist * assumed.activity) }, () => ({
					person,
					order: roll(),
				})),
			)
			.sort((a, b) => a.order - b.order);
		while (seats.length > 1) {
			const size = Math.min(seats.length, roll() < 0.7 ? 5 : 2 + Math.floor(roll() * 3));
			const crew = [...new Set(seats.splice(0, size).map((seat) => seat.person))];
			const [win, multiplier] = [roll(), roll()];
			const stake = Math.floor(Math.min(2000, ...crew.map((person) => person.money * 0.5)));
			if (crew.length < 2 || stake < LEAST_STAKE) continue;
			const won = win < heistChance(crew.length);
			for (const person of crew) {
				if (won) pay(person, "heists won", stake * (heistMultiplier(multiplier) - 1));
				else pay(person, "heists lost", -stake);
			}
		}
	}

	/** Every attempt has a minute, at least the bot's own wait apart for one robber, and all are played in that order. */
	function robberies(day: number, online: Person[], rollFor: (robber: Person) => Roll): void {
		const carried = (person: Person): number =>
			Math.floor(Math.min(MOST_CARRIED, person.money * (1 - POPULATION[person.group].banked)));
		const attempts = online.flatMap((robber) => {
			const roll = rollFor(robber);
			const tries = countOf(roll, POPULATION[robber.group].rob * assumed.activity);
			const room = HABITS[robber.group as PlayingGroup].window - (tries - 1) * ROB_WAIT;
			const minutes = Array.from({ length: tries }, () => roll() * room).sort((a, b) => a - b);
			return minutes.map((minute, index) => ({
				robber,
				minute: day * MINUTES_A_DAY + minute + index * ROB_WAIT,
				target: online[Math.floor(roll() * online.length)]!,
				emptied: roll() < 0.36,
				scene: [roll(), roll(), roll()],
			}));
		});
		for (const { robber, minute, target, emptied, scene } of attempts.sort((a, b) => a.minute - b.minute)) {
			if (target === robber || carried(target) < 100) continue;
			robbed.tried += 1;
			if (rules.robbery && minute < target.protectedUntil) {
				robbed.protectedTarget += 1;
				continue;
			}
			if (target.padlocks > 0) {
				target.padlocks -= 1;
				robbed.padlocked += 1;
				continue;
			}
			let next = 0;
			const plan = planRobbery({ robber: emptied ? 0 : carried(robber), target: carried(target) }, (max) =>
				Math.floor(scene[next++ % scene.length]! * max),
			);
			if (plan.rule.success) {
				target.money -= plan.amount;
				robber.money += plan.amount;
				if (plan.amount <= 0) continue;
				robbed.took += 1;
				taken.push({ target: target.id, minute });
				target.protectedUntil = minute + PROTECTED_MINUTES;
			} else if (plan.rule.fine !== undefined) {
				const least = rules.robbery ? MINIMUM_FINE : 0;
				const fine = Math.min(robber.money, Math.max(least, plan.amount));
				if (plan.rule.toTarget === true) {
					robber.money -= fine;
					target.money += fine;
				} else pay(robber, "fines", -fine);
			}
		}
	}

	function spend(day: number, person: Person, roll: Roll): void {
		for (let turn = 0; turn < 3; turn += 1) {
			if (roll() > assumed.buysProperty) break;
			const next = HOUSES[person.house + 1];
			const traded = person.house < 0 ? 0 : HOUSES[person.house]!.price;
			const offers = BUSINESSES.flatMap((business, index) =>
				person.businesses.includes(index)
					? []
					: [{ cost: business.price, lost: 0, take: () => void person.businesses.push(index) }],
			);
			if (next !== undefined) {
				const lost = traded - Math.floor(traded * ECONOMY.sellBackShare);
				offers.push({ cost: next.price - (traded - lost), lost, take: () => void (person.house += 1) });
			}
			const cheapest = offers.sort((a, b) => a.cost - b.cost)[0];
			if (cheapest === undefined || person.money < cheapest.cost * 1.2) break;
			person.money -= cheapest.cost;
			ledger["property resold"] = (ledger["property resold"] ?? 0) - cheapest.lost;
			cheapest.take();
			person.firsts.property ??= day;
		}
		if (!rules.facilities || !person.likesFacilities || roll() > assumed.buysProperty / 2) return;
		for (const index of person.businesses) {
			const { id } = BUSINESSES[index]!;
			const level = person.facilities[id] ?? 0;
			const price = FACILITY_PRICES[id]?.[level];
			if (price === undefined || person.money < price * 1.5) continue;
			pay(person, "facilities", -price);
			person.facilities[id] = level + 1;
			return;
		}
	}

	function prestige(day: number, person: Person): void {
		if (person.prestige >= QUESTS.prestigeMax) return;
		const house = person.house < 0 ? 0 : HOUSES[person.house]!.price;
		const counted = person.money + (rules.businessesCount ? property(person) : house);
		if (counted < prestigeCost(person.prestige)) return;
		person.firsts.canPrestige ??= day;
		if (!person.willPrestige) return;
		person.firsts.prestige ??= day;
		ledger.prestige = (ledger.prestige ?? 0) - (person.money - ECONOMY.startingWallet) - property(person);
		person.money = ECONOMY.startingWallet;
		person.house = -1;
		person.businesses = [];
		person.facilities = {};
		person.prestige += 1;
		prestiges += 1;
	}

	function snapshot(): Snapshot {
		const worth = people.map((person) => ({ group: person.group, value: person.money + property(person) }));
		const supply = worth.reduce((sum, entry) => sum + entry.value, 0);
		const best = [...worth].sort((a, b) => b.value - a.value).slice(0, Math.round(people.length / 10));
		const middle = (group: Group): number =>
			median(worth.filter((entry) => entry.group === group).map((entry) => entry.value));
		return {
			supply,
			liquid: people.reduce((sum, person) => sum + person.money, 0),
			top10: best.reduce((sum, entry) => sum + entry.value, 0) / supply,
			middle: { heavy: middle("heavy"), regular: middle("regular"), occasional: middle("occasional") },
			middleActive: median(worth.filter((entry) => entry.group !== "inactive").map((entry) => entry.value)),
		};
	}

	const middleDay = (group: Group, what: string): number | null => {
		const reached = median(
			people.filter((person) => person.group === group).map((person) => person.firsts[what] ?? Number.MAX_VALUE),
		);
		return reached === Number.MAX_VALUE ? null : reached;
	};
	const perDay = (group: PlayingGroup): Record<string, number> => {
		const members = people.filter((person) => person.group === group);
		const total = members.reduce((sum, person) => sum + person.daysPlayed, 0);
		const sources = [...new Set(members.flatMap((person) => Object.keys(person.flows)))];
		return Object.fromEntries(
			sources.map((source) => [
				source,
				members.reduce((sum, person) => sum + (person.flows[source] ?? 0), 0) / Math.max(1, total),
			]),
		);
	};

	return {
		at,
		ledger,
		assumed,
		prestiges,
		firstPrestige: { heavy: middleDay("heavy", "canPrestige"), regular: middleDay("regular", "canPrestige") },
		contracts,
		kits,
		perDay: { heavy: perDay("heavy"), regular: perDay("regular"), occasional: perDay("occasional") },
		mostRepaired,
		robberies: robbed,
		steps: Object.fromEntries(
			(Object.keys(STEPS) as Step[]).map((name) => [
				name,
				people.filter((person) => person.stepsDone.has(name)).length,
			]),
		) as Record<Step, number>,
		taken,
		questDays,
		supplyByDay,
		createdByDay,
		project,
	};
}
