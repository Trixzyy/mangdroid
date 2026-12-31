import {
	type Gift,
	type GiftChoice,
	type GiveawayEdit,
	giveawayLengthProblem,
	type GiveawayRow,
	type GiveawayStart,
	giveawayStartProblem,
	type GiveawayStatus,
	giveawayTextProblem,
	type Problem,
	problem,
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
	scheduled: { labelKey: "giveaways.scheduled", tone: "warning" },
	running: { labelKey: "giveaways.running", tone: "success" },
	ended: { labelKey: "giveaways.ended", tone: "muted" },
	failed: { labelKey: "giveaways.failed", tone: "danger" },
};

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
		startsAt: toLocalInput(row.startAt),
		endsAt: toLocalInput(row.endAt),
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
		(later ? timeProblem(draft.startsAt, (at) => giveawayStartProblem(at, now)) : null)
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
	};
}

/** Only what differs from the row, so saving one thing never puts back something changed elsewhere meanwhile. */
export function changesOf(row: GiveawayRow, draft: GiveawayDraft): GiveawayEdit {
	const saved = draftOf(row);
	const changed: GiveawayEdit = {
		...(draft.prize === saved.prize ? {} : { prize: sanitiseInput(draft.prize) }),
		...(draft.description === saved.description ? {} : { description: sanitiseInput(draft.description) }),
		...(draft.winnerCount === saved.winnerCount ? {} : { winnerCount: draft.winnerCount }),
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
	const words = giveawayTextProblem(draft);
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
	return withStatus(rows, "running").length + withStatus(rows, "scheduled").length;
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
