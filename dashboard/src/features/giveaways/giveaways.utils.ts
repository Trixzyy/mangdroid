import {
	COUNT_KINDS,
	type Gift,
	type GiftChoice,
	type GiveawayEdit,
	giveawayLengthProblem,
	type GiveawayRequirement,
	type GiveawayRow,
	type GiveawayStart,
	giveawayStartProblem,
	type GiveawayStatus,
	giveawayTextProblem,
	isRoleKind,
	isSwitchKind,
	isWindowKind,
	type Problem,
	problem,
	type RequirementKind,
	requirementsProblem,
	WINDOW_KINDS,
} from "@testify/shared";
import { type TFunction } from "i18next";
import { type BadgeTone } from "@/components/primitives";
import { fromLocalInput, toLocalInput } from "@/features/scheduled-messages/scheduledMessages.utils";
import { type TranslationKey } from "@/i18n";
import { dateAndTime } from "@/lib/datetime";
import { giftReady } from "@/lib/gifts";
import { sanitiseInput } from "@/lib/sanitise";

export const DURATION_UNITS = [
	{ value: "minutes", labelKey: "giveaways.unitMinutes", ms: 60_000 },
	{ value: "hours", labelKey: "giveaways.unitHours", ms: 3_600_000 },
	{ value: "days", labelKey: "giveaways.unitDays", ms: 86_400_000 },
] as const satisfies readonly { value: string; labelKey: TranslationKey; ms: number }[];

export type DurationUnit = (typeof DURATION_UNITS)[number]["value"];

export const STATUS_LOOK: Record<GiveawayStatus, { labelKey: TranslationKey; tone: BadgeTone }> = {
	draft: { labelKey: "giveaways.draft", tone: "muted" },
	scheduled: { labelKey: "giveaways.scheduled", tone: "warning" },
	running: { labelKey: "giveaways.running", tone: "success" },
	ended: { labelKey: "giveaways.ended", tone: "muted" },
	failed: { labelKey: "giveaways.failed", tone: "danger" },
};

export const REQUIREMENT_LOOK: Record<RequirementKind, { labelKey: TranslationKey; hintKey: TranslationKey }> = {
	level: { labelKey: "giveaways.needLevel", hintKey: "giveaways.needLevelHint" },
	messages: { labelKey: "giveaways.needMessages", hintKey: "giveaways.needMessagesHint" },
	activeDays: { labelKey: "giveaways.needActiveDays", hintKey: "giveaways.needActiveDaysHint" },
	roles: { labelKey: "giveaways.needRoles", hintKey: "giveaways.needRolesHint" },
	notRoles: { labelKey: "giveaways.needNotRoles", hintKey: "giveaways.needNotRolesHint" },
	booster: { labelKey: "giveaways.needBooster", hintKey: "giveaways.needBoosterHint" },
	serverTag: { labelKey: "giveaways.needServerTag", hintKey: "giveaways.needServerTagHint" },
	memberFor: { labelKey: "giveaways.needMemberFor", hintKey: "giveaways.needMemberForHint" },
	accountAge: { labelKey: "giveaways.needAccountAge", hintKey: "giveaways.needAccountAgeHint" },
	invites: { labelKey: "giveaways.needInvites", hintKey: "giveaways.needInvitesHint" },
	streak: { labelKey: "giveaways.needStreak", hintKey: "giveaways.needStreakHint" },
	quests: { labelKey: "giveaways.needQuests", hintKey: "giveaways.needQuestsHint" },
	prestige: { labelKey: "giveaways.needPrestige", hintKey: "giveaways.needPrestigeHint" },
	catches: { labelKey: "giveaways.needCatches", hintKey: "giveaways.needCatchesHint" },
	noWin: { labelKey: "giveaways.needNoWin", hintKey: "giveaways.needNoWinHint" },
	cleanRecord: { labelKey: "giveaways.needCleanRecord", hintKey: "giveaways.needCleanRecordHint" },
	question: { labelKey: "giveaways.needQuestion", hintKey: "giveaways.needQuestionHint" },
};

/** As it is first added, before anything is typed or ticked. */
export function newRequirement(kind: RequirementKind): GiveawayRequirement {
	if (kind === "question") return { kind, question: "", answers: [] };
	if (isSwitchKind(kind)) return { kind };
	if (isRoleKind(kind)) return kind === "roles" ? { kind, roleIds: [], all: false } : { kind, roleIds: [] };
	if (isWindowKind(kind)) return { kind, count: WINDOW_KINDS[kind].start, days: WINDOW_KINDS[kind].days };
	return { kind, count: COUNT_KINDS[kind].start };
}

/** Without the blank lines and stray spaces left while typing the answers. */
function tidied(requirements: readonly GiveawayRequirement[]): GiveawayRequirement[] {
	return requirements.map((entry) =>
		entry.kind === "question"
			? {
					...entry,
					question: sanitiseInput(entry.question).trim(),
					answers: entry.answers.map((answer) => sanitiseInput(answer).trim()).filter((answer) => answer !== ""),
				}
			: entry,
	);
}

export interface GiveawayDraft {
	channelId: string | null;
	prize: string;
	description: string;
	/** Whether the bot hands over something from the economy, rather than staff handing over anything at all. */
	byBot: boolean;
	gift: Gift | null;
	winnerCount: number;
	amount: number;
	unit: DurationUnit;
	/** When it starts; empty starts it now. */
	startsAt: string;
	/** When a running one ends. */
	endsAt: string;
	requirements: GiveawayRequirement[];
	anyRequirement: boolean;
}

export const EMPTY_DRAFT: GiveawayDraft = {
	channelId: null,
	prize: "",
	description: "",
	byBot: false,
	gift: null,
	winnerCount: 1,
	amount: 24,
	unit: "hours",
	startsAt: "",
	endsAt: "",
	requirements: [],
	anyRequirement: false,
};

export function durationMsOf(amount: number, unit: DurationUnit): number {
	const found = DURATION_UNITS.find((entry) => entry.value === unit);

	return found === undefined ? 0 : Math.round(amount * found.ms);
}

/** The largest unit that holds the length exactly, so 48 hours reads as two days and 90 minutes stays 90 minutes. */
export function lengthParts(ms: number): Pick<GiveawayDraft, "amount" | "unit"> {
	const found = DURATION_UNITS.findLast((entry) => ms % entry.ms === 0) ?? DURATION_UNITS[0];
	return { amount: ms / found.ms, unit: found.value };
}

export function draftOf(row: GiveawayRow): GiveawayDraft {
	return {
		channelId: row.channelId,
		prize: row.prize,
		description: row.description,
		byBot: row.gift !== null,
		gift: null,
		winnerCount: row.winnerCount,
		...lengthParts(row.durationMs),
		// One that is not scheduled has no start until somebody gives it one.
		startsAt: row.status === "draft" ? "" : toLocalInput(row.startAt),
		endsAt: toLocalInput(row.endAt),
		requirements: row.requirements,
		anyRequirement: row.anyRequirement,
	};
}

function timeProblem(localTime: string, check: (at: Date) => Problem | null): Problem | null {
	const at = fromLocalInput(localTime);
	return at === null ? problem("giveaway.startPast") : check(at);
}

export function newProblem(
	draft: GiveawayDraft,
	later: boolean,
	now: Date,
	gifts: readonly GiftChoice[],
): Problem | null {
	if (draft.channelId === null) return problem("giveaway.channel");
	if (draft.byBot && !giftReady(draft.gift, gifts)) return problem("giveaway.gift");
	return (
		giveawayTextProblem(draft) ??
		giveawayLengthProblem(durationMsOf(draft.amount, draft.unit)) ??
		(later ? timeProblem(draft.startsAt, (at) => giveawayStartProblem(at, now)) : null) ??
		requirementsProblem(tidied(draft.requirements))
	);
}

export function startOf(draft: GiveawayDraft, later: boolean): GiveawayStart | null {
	if (draft.channelId === null) return null;
	return {
		channelId: draft.channelId,
		prize: sanitiseInput(draft.prize),
		description: sanitiseInput(draft.description),
		winnerCount: draft.winnerCount,
		durationMs: durationMsOf(draft.amount, draft.unit),
		gift: draft.byBot ? draft.gift : null,
		startAt: later ? (fromLocalInput(draft.startsAt)?.toISOString() ?? null) : null,
		requirements: tidied(draft.requirements),
		anyRequirement: draft.anyRequirement,
	};
}

/** Whatever order the API lists an entry's own fields in. */
function sameRequirements(a: readonly GiveawayRequirement[], b: readonly GiveawayRequirement[]): boolean {
	const written = (all: readonly GiveawayRequirement[]): string =>
		JSON.stringify(all.map((entry) => Object.entries(entry).toSorted(([one], [two]) => one.localeCompare(two))));
	return written(a) === written(b);
}

/** Only what differs from the row, so saving one thing never puts back something changed elsewhere meanwhile. */
export function changesOf(row: GiveawayRow, draft: GiveawayDraft): GiveawayEdit {
	const saved = draftOf(row);
	const requirements = tidied(draft.requirements);
	const changed: GiveawayEdit = {
		...(draft.prize === saved.prize ? {} : { prize: sanitiseInput(draft.prize) }),
		...(draft.description === saved.description ? {} : { description: sanitiseInput(draft.description) }),
		...(draft.winnerCount === saved.winnerCount ? {} : { winnerCount: draft.winnerCount }),
		...(sameRequirements(row.requirements, requirements) ? {} : { requirements }),
		...(draft.anyRequirement === saved.anyRequirement ? {} : { anyRequirement: draft.anyRequirement }),
	};

	if (row.status === "running") {
		const endAt = draft.endsAt === saved.endsAt ? null : fromLocalInput(draft.endsAt);
		return endAt === null ? changed : { ...changed, endAt: endAt.toISOString() };
	}

	const durationMs = durationMsOf(draft.amount, draft.unit);
	const startAt = draft.startsAt === saved.startsAt ? null : fromLocalInput(draft.startsAt);
	return {
		...changed,
		...(durationMs === row.durationMs ? {} : { durationMs }),
		...(startAt === null ? {} : { startAt: startAt.toISOString() }),
		...(draft.channelId === null || draft.channelId === row.channelId ? {} : { channelId: draft.channelId }),
	};
}

export function editProblem(row: GiveawayRow, draft: GiveawayDraft, now: Date): Problem | null {
	const words = giveawayTextProblem(draft) ?? requirementsProblem(tidied(draft.requirements));
	if (words !== null) return words;

	const saved = draftOf(row);
	if (row.status === "running") {
		return draft.endsAt === saved.endsAt
			? null
			: giveawayLengthProblem((fromLocalInput(draft.endsAt)?.getTime() ?? Number.NaN) - now.getTime());
	}
	return (
		giveawayLengthProblem(durationMsOf(draft.amount, draft.unit)) ??
		(draft.startsAt === saved.startsAt ? null : timeProblem(draft.startsAt, (at) => giveawayStartProblem(at, now)))
	);
}

const withStatus = (rows: readonly GiveawayRow[], status: GiveawayStatus): GiveawayRow[] =>
	rows.filter((row) => row.status === status);

const soonest = (times: string[]): string | undefined => times.toSorted((a, b) => Date.parse(a) - Date.parse(b))[0];

export function openCount(rows: readonly GiveawayRow[]): number {
	return rows.filter((row) => row.status !== "ended").length;
}

export function giveawaySummary(rows: readonly GiveawayRow[], t: TFunction): string {
	const running = withStatus(rows, "running");
	const draws = soonest(running.map((row) => row.endAt));
	if (draws !== undefined) {
		return t("giveaways.summaryRunning", { count: running.length, when: dateAndTime(draws) });
	}
	const starts = soonest(withStatus(rows, "scheduled").map((row) => row.startAt));
	return starts === undefined
		? t("giveaways.summaryNone")
		: t("giveaways.summaryScheduled", { when: dateAndTime(starts) });
}
