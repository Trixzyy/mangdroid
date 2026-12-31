import { ButtonStyle } from "discord.js";
import { type EconomyCooldownKey, ECONOMY, PLANTATION } from "@config/constants";
import { type IconName } from "@config/icons";
import { customId } from "@core/button";
import { icon, inlineIcon } from "@core/emoji";
import { type EconomyAccount } from "@database/models/economy.schema";
import { type AccountLook, COOLDOWN_FIELDS } from "@database/repositories/economyRepository";
import { card, fact, factsInline, iconFact } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { wornLook } from "@lib/economy/cosmetics.util";
import { BALANCE_PANEL_ID, NO_JOB, STATS_PANEL_ID } from "@lib/economy/economy.constants";
import { coffeeBreakAt } from "@lib/economy/facilities.util";
import { toolFor } from "@lib/economy/gathering.util";
import { guideLink } from "@lib/economy/guide.util";
import { heldItems } from "@lib/economy/inventoryScreen.util";
import { incomeOf, nextPayoutAt } from "@lib/economy/passiveIncome.util";
import { percentText, petEffects, petWait } from "@lib/economy/petEffects.util";
import { petLook, petMeters, petStatus } from "@lib/economy/pets.util";
import { businessesWorth, netWorthOf, prestigeShare } from "@lib/economy/quests.util";
import { earnsPassively } from "@lib/economy/rewards.util";
import { startHint } from "@lib/economy/starting.util";
import { discordTime, escapeMarkdown, formatMesos, formatNumber, mentionOf, mesosText } from "@lib/format/format.util";
import { type ServerTuning } from "@testify/shared";

/** `/economy stats`, the cooldowns it flips to, and `/economy server`. */

type Tuning = Pick<ServerTuning, "paceRate" | "passiveRate" | "petStrength" | "robbing">;

interface StatsView {
	account: AccountLook;
	username: string;
	avatarUrl: string;
	/** False when looking at someone else, which drops the buttons and anything only the owner can act on. */
	own: boolean;
	tuning: Tuning;
	now: number;
}

const days = (count: number): string => `${formatNumber(count)} ${count === 1 ? "day" : "days"}`;

/** "3 won, 2 lost", or nothing for somebody who never tried. */
function record(won: number, lost: number): string | undefined {
	return won + lost === 0 ? undefined : `${formatNumber(won)} won, ${formatNumber(lost)} lost`;
}

function jobLine(account: EconomyAccount): string | undefined {
	const employed = account.job !== NO_JOB;
	if (!employed && account.worked === 0) return undefined;
	const shifts = `${formatNumber(account.worked)} ${account.worked === 1 ? "shift" : "shifts"}`;
	return `${employed ? account.job : "Odd jobs"} · level ${String(account.jobLevel)} · ${shifts}`;
}

/** When income next lands, or why it does not: only the owner can do anything about either. */
function payoutLine(account: EconomyAccount, now: number): string {
	if (!earnsPassively(account.lastActive, now)) {
		return "-# Paused. It lands for a day after your last economy command, so it starts again as you play.";
	}
	const next = nextPayoutAt(account.incomeHour, now);
	const until = (account.lastActive?.getTime() ?? now) + ECONOMY.passiveWindowMs;
	return `-# Next payout ${next === null ? "due now" : discordTime(next, "R")}. Play again ${discordTime(until, "R")} at the latest to keep it going.`;
}

function incomeLines({ account, own, tuning, now }: StatsView): (string | undefined)[] {
	const income = incomeOf(account, now, tuning.passiveRate, tuning.petStrength);
	if (income.sources.length === 0) return [];

	const paused = income.sources.find((source) => source.pausedBecause !== undefined);
	return [
		income.perHour > 0
			? fact("Income", `${formatMesos(income.perHour)} an hour · ${formatMesos(income.perDay)} a day`)
			: undefined,
		income.perHour > 0 && own ? payoutLine(account, now) : undefined,
		paused !== undefined && own
			? `-# ${paused.emoji} ${escapeMarkdown(paused.name)} pays no allowance while ${paused.pausedBecause ?? "neglected"}. Feed and walk it to start again.`
			: undefined,
	];
}

function petLine({ account, tuning, now }: StatsView): string | undefined {
	const pet = account.pet;
	if (typeof pet?.petId !== "string") return undefined;
	const { happiness, hunger } = petMeters(pet, now);
	const look = petLook(pet);
	const boost = petEffects(pet, now, tuning.petStrength)?.boost ?? 0;
	return factsInline(
		`${look.emoji} ${escapeMarkdown(look.name)}`,
		petStatus(happiness, hunger).mood.toLowerCase(),
		boost > 0 ? `+${percentText(boost)} pay` : undefined,
	);
}

export function statsCard(view: StatsView, ownerId: string): ContainerMessage {
	const { account, own } = view;
	const name = escapeMarkdown(view.username);
	const items = heldItems(account).length;
	const prestige = account.prestige ?? 0;
	const businesses = businessesWorth(account.businesses);
	const look = wornLook(account);

	const daily = button({
		id: customId(BALANCE_PANEL_ID, "daily", ownerId),
		label: "Claim your daily",
		style: ButtonStyle.Success,
		icon: "gift",
	});
	const cooldowns = button({ id: customId(STATS_PANEL_ID, "cooldowns", ownerId), label: "Cooldowns" });

	return withoutPings(
		card({
			category: "economy",
			...(look.colour === undefined ? {} : { accent: look.colour }),
			icon: "moneybag",
			title: `${name}'s economy`,
			headline: [
				`${inlineIcon("mesos")} **Net worth ${mesosText(netWorthOf(account))}**`,
				look.title !== undefined && iconFact(look.icon ?? "star", "Title", look.title),
				iconFact("wallet", "Wallet", mesosText(account.wallet)),
				iconFact("bank", "Bank", mesosText(account.bank)),
				account.house !== null && iconFact("home", "House", mesosText(account.house.value)),
				businesses > 0 && iconFact("briefcase", "Businesses", mesosText(businesses)),
			],
			thumbnail: { url: view.avatarUrl, description: `${view.username}'s avatar` },
			sections: [
				{
					icon: "briefcase",
					title: "Earning",
					lines: [
						fact("Job", jobLine(account)),
						fact("Daily streak", account.dailyStreak > 0 ? days(account.dailyStreak) : undefined),
						fact(
							"Prestige",
							prestige > 0 ? `${String(prestige)} · +${percentText(prestigeShare(prestige) * 100)} pay` : undefined,
						),
						...incomeLines(view),
					],
				},
				{
					icon: "box",
					title: "Owns",
					lines: [
						fact("House", account.house === null ? undefined : `${account.house.emoji} ${account.house.name}`),
						fact("Businesses", account.businesses.map((entry) => `${entry.emoji} ${entry.name}`).join(", ")),
						fact("Pet", petLine(view)),
						fact("Items", items > 0 ? `${formatNumber(items)} ${items === 1 ? "kind" : "kinds"}` : undefined),
					],
				},
				{
					icon: "trophy",
					title: "Record",
					lines: [
						fact("Robberies", record(account.robberySuccess, account.robberyFailed)),
						fact("Heists", record(account.heistSuccess, account.heistFailed)),
					],
				},
			],
			hint: factsInline(
				account.opened
					? `Account opened ${discordTime(account.createdAt, "D")}`
					: own && startHint(true, account.openingTitles),
				guideLink("start"),
			),
			...(own ? { controls: [row(...(account.opened ? [cooldowns] : [daily, cooldowns]))] } : {}),
		}),
	);
}

const TRACKED: readonly { key: EconomyCooldownKey; label: string; command: string; tool?: "fish" | "hunt" }[] = [
	{ key: "daily", label: "Daily reward", command: "/daily" },
	{ key: "work", label: "Work", command: "/work" },
	{ key: "fish", label: "Fish", command: "/gather fish", tool: "fish" },
	{ key: "hunt", label: "Hunt", command: "/gather hunt", tool: "hunt" },
	{ key: "scout", label: "Scout", command: "/gather scout" },
	{ key: "beg", label: "Beg", command: "/beg" },
	{ key: "rob", label: "Rob", command: "/rob" },
	{ key: "heist", label: "Heist", command: "/heist" },
];

export interface CooldownState {
	key: EconomyCooldownKey;
	label: string;
	command: string;
	/** When it is next available; null when it is now. */
	readyAt: number | null;
}

/** Everything this member can use here, ready ones first and then the soonest; what they lack the tool for is left out. */
export function cooldownStates(account: EconomyAccount, tuning: Tuning, now: number): CooldownState[] {
	const pet = petEffects(account.pet, now, tuning.petStrength);
	return TRACKED.filter((entry) => entry.key !== "rob" || tuning.robbing)
		.filter((entry) => entry.tool === undefined || toolFor(account.inventory, entry.tool) !== undefined)
		.map(({ key, label, command }) => {
			const last = account[COOLDOWN_FIELDS[key]];
			const due = last instanceof Date ? last.getTime() + petWait(key, tuning, pet) : 0;
			const readyAt = key === "work" ? (coffeeBreakAt(account, due) ?? due) : due;
			return { key, label, command, readyAt: readyAt > now ? readyAt : null };
		})
		.sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0));
}

function missingTools(account: EconomyAccount): string | undefined {
	const rod = toolFor(account.inventory, "fish") === undefined;
	const rifle = toolFor(account.inventory, "hunt") === undefined;
	if (!rod && !rifle) return undefined;
	const needs =
		rod && rifle ? "Fishing needs a rod and hunting a rifle" : rod ? "Fishing needs a rod" : "Hunting needs a rifle";
	return `${needs}, from the \`/shop\`.`;
}

export function cooldownsCard(view: Pick<StatsView, "account" | "tuning" | "now">, ownerId: string): ContainerMessage {
	const states = cooldownStates(view.account, view.tuning, view.now);
	const ready = states.filter((state) => state.readyAt === null);
	const waiting = states.filter((state) => state.readyAt !== null);
	const line = (mark: IconName, state: CooldownState): string =>
		`${icon(mark)} **${state.label}** · ` +
		(state.readyAt === null ? `\`${state.command}\`` : discordTime(state.readyAt, "R"));

	return card({
		category: "economy",
		icon: "clock",
		title: "Your cooldowns",
		headline: [
			ready.length === 0
				? "Nothing is ready yet."
				: `**${String(ready.length)}** ${ready.length === 1 ? "thing is" : "things are"} ready now.`,
		],
		sections: [
			{ title: "Ready now", lines: ready.map((state) => line("check", state)) },
			{ title: "Soon", lines: waiting.map((state) => line("clock", state)) },
		],
		hint: missingTools(view.account),
		controls: [
			row(button({ id: customId(STATS_PANEL_ID, "stats", ownerId), label: "Back to stats", icon: "previous" })),
		],
	});
}

interface ServerTotals {
	/** What Mango is holding, which is in nobody's wallet. */
	stash?: number;
	/** This week's shared goal, once somebody has made a trip towards it. */
	goal?: { trips: number; target: number } | null;
	accounts: number;
	wallet: number;
	bank: number;
	richest: Pick<EconomyAccount, "userId" | "wallet" | "bank"> | null;
}

export function serverEconomyCard(
	server: { name: string; iconUrl: string | null },
	totals: ServerTotals,
): ContainerMessage {
	const all = totals.wallet + totals.bank;
	const richest = totals.richest;

	return withoutPings(
		card({
			category: "economy",
			icon: "bank",
			title: `${escapeMarkdown(server.name)}'s economy`,
			headline:
				totals.accounts === 0
					? ["Nobody has earned anything here yet. `/daily` and `/work` are where it starts."]
					: [
							`${inlineIcon("mesos")} **${mesosText(all)} in circulation**`,
							`Between ${formatNumber(totals.accounts)} ${totals.accounts === 1 ? "member" : "members"}, ${formatMesos(Math.round(all / totals.accounts))} each on average.`,
						],
			...(server.iconUrl === null ? {} : { thumbnail: { url: server.iconUrl, description: `${server.name}'s icon` } }),
			sections: [
				{
					lines:
						totals.accounts === 0
							? []
							: [
									iconFact("wallet", "In wallets", mesosText(totals.wallet)),
									iconFact("bank", "In banks", mesosText(totals.bank)),
									richest === null
										? undefined
										: iconFact(
												"trophy",
												"Richest",
												`${mentionOf(richest.userId)} with ${mesosText(richest.wallet + richest.bank)}`,
											),
								],
				},
				{
					lines: [
						(totals.goal ?? null) !== null &&
							iconFact(
								"flag",
								"Weekly goal",
								`${formatNumber(totals.goal?.trips ?? 0)} of ${formatNumber(totals.goal?.target ?? 0)} trips · \`/quests goal\``,
							),
						(totals.stash ?? 0) > 0 &&
							`${icon("mango")} **${PLANTATION.owner}'s Stash** ${mesosText(totals.stash ?? 0)}\n-# He took it from people who found his plantation. Somebody will find where he keeps it.`,
					],
				},
			],
			hint: totals.accounts === 0 ? undefined : "`/leaderboard economy` ranks everybody.",
		}),
	);
}
