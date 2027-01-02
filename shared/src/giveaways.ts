import { z } from "zod";
import { giftBody, type GiftChoice, type GiftShown } from "./gifts";
import { type GiveawayRequirement, giveawayRequirements, type RequirementKind } from "./giveawayRequirements";
import { type Problem, problem } from "./problems";
import { snowflake } from "./schemas";
import { plainLine, plainText } from "./text";

/** Giveaway bounds shared by the form and the API; lengths cross as milliseconds, so only the bot parses `3d`. */

export const GIVEAWAY_LIMITS = {
	maxPrize: 256,
	maxDescription: 1_000,
	minWinners: 1,
	maxWinners: 20,
	minDurationMs: 60_000,
	maxDurationMs: 30 * 24 * 60 * 60 * 1000,
	/** How far ahead one can be scheduled. */
	maxAheadDays: 90,
	/** Scheduled and running together. */
	maxOpen: 25,
	/** How long after the draw the list of who entered is kept, so new winners can still be drawn. */
	keepEntriesDays: 30,
} as const;

/**
 * `draft` waits for its requirements and for somebody to start it. `failed` is a scheduled one Discord would not let the
 * bot post; a new start time schedules it again.
 */
export const GIVEAWAY_STATUSES = ["draft", "scheduled", "running", "ended", "failed"] as const;

export type GiveawayStatus = (typeof GIVEAWAY_STATUSES)[number];

/** The post's labels, here so the dashboard's preview shows the very words the bot sends. */
export const GIVEAWAY_POST = {
	ends: "Ends",
	winners: "Winners",
	entries: "Entries",
	hostedBy: "Hosted by",
	enter: "Enter",
	/** Before what the bot hands over by itself. */
	gift: "You get",
	/** Said when there are no details. */
	invite: "Press **Enter** below to join in.",
} as const;

/** The tag is null when Discord no longer knows the account; the id still identifies the entry. */
interface GiveawayWinner {
	id: string;
	tag: string | null;
}

export interface GiveawayRow {
	id: string;
	/** Null until it is posted. */
	messageId: string | null;
	channelId: string;
	prize: string;
	description: string;
	winnerCount: number;
	status: GiveawayStatus;
	startAt: string;
	/** For one that has not started, when it would end if it starts on time. */
	endAt: string;
	durationMs: number;
	entries: number;
	winners: GiveawayWinner[];
	/** Whether new winners can still be drawn from who entered. */
	canReroll: boolean;
	hostedBy: string | null;
	/** What the bot gives the winners itself; null when staff hand the prize over. */
	gift: GiftShown | null;
	/** Winners whose prize waits for them, because they already have a pet. */
	waiting: GiveawayWinner[];
	requirements: GiveawayRequirement[];
	/** Whether any one of them is enough, rather than all. */
	anyRequirement: boolean;
	/** Whether it may have requirements: reactions on one from before the button cannot be checked. */
	takesRequirements: boolean;
}

export interface GiveawayList {
	giveaways: GiveawayRow[];
	/** What a giveaway can hand over; null for somebody who may not give anything out, or without the economy. */
	gifts: GiftChoice[] | null;
	/** What could not be met by anybody here, because the part of the bot behind it is off. */
	unavailable: RequirementKind[];
}

const winnerCount = z.number().int().min(GIVEAWAY_LIMITS.minWinners).max(GIVEAWAY_LIMITS.maxWinners);
const durationMs = z.number().int().min(GIVEAWAY_LIMITS.minDurationMs).max(GIVEAWAY_LIMITS.maxDurationMs);
const moment = z.iso.datetime({ offset: true });

export const giveawayStart = z.object({
	channelId: snowflake,
	prize: plainLine(1, GIVEAWAY_LIMITS.maxPrize),
	description: plainText(0, GIVEAWAY_LIMITS.maxDescription).default(""),
	winnerCount,
	durationMs,
	/** Null posts it now. */
	startAt: moment.nullable().default(null),
	/** Null leaves handing the prize over to staff. */
	gift: giftBody.nullable().default(null),
	requirements: giveawayRequirements.default([]),
	anyRequirement: z.boolean().default(false),
});

export type GiveawayStart = z.input<typeof giveawayStart>;

/** Only what changed. A running giveaway takes `endAt`; one that has not started takes the last three instead. */
export const giveawayEdit = z.object({
	prize: plainLine(1, GIVEAWAY_LIMITS.maxPrize).optional(),
	description: plainText(0, GIVEAWAY_LIMITS.maxDescription).optional(),
	winnerCount: winnerCount.optional(),
	endAt: moment.optional(),
	startAt: moment.optional(),
	durationMs: durationMs.optional(),
	channelId: snowflake.optional(),
	requirements: giveawayRequirements.optional(),
	anyRequirement: z.boolean().optional(),
});

export type GiveawayEdit = z.input<typeof giveawayEdit>;

/** Without a winner every one of them is drawn again. */
export const giveawayReroll = z.object({ winnerId: snowflake.optional() });

export const giveawayParams = z.object({
	giveawayId: z.string().regex(/^[a-f\d]{24}$/, "must be a giveaway id"),
});

export function giveawayTextProblem(draft: {
	prize: string;
	description: string;
	winnerCount: number;
}): Problem | null {
	if (draft.prize.trim() === "") return problem("giveaway.prize");
	if (draft.prize.length > GIVEAWAY_LIMITS.maxPrize) {
		return problem("giveaway.prizeLength", { max: GIVEAWAY_LIMITS.maxPrize });
	}
	if (draft.description.length > GIVEAWAY_LIMITS.maxDescription) {
		return problem("giveaway.descriptionLength", { max: GIVEAWAY_LIMITS.maxDescription });
	}
	if (!Number.isInteger(draft.winnerCount) || draft.winnerCount < GIVEAWAY_LIMITS.minWinners) {
		return problem("giveaway.winners");
	}
	if (draft.winnerCount > GIVEAWAY_LIMITS.maxWinners) {
		return problem("giveaway.maxWinners", { max: GIVEAWAY_LIMITS.maxWinners });
	}
	return null;
}

export function giveawayLengthProblem(lengthMs: number): Problem | null {
	// Written so that a length that is not a number is refused too.
	if (!(lengthMs >= GIVEAWAY_LIMITS.minDurationMs)) return problem("giveaway.tooShort");
	if (lengthMs > GIVEAWAY_LIMITS.maxDurationMs) return problem("giveaway.tooLong");
	return null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function giveawayStartProblem(startAt: Date, now: Date): Problem | null {
	const ahead = startAt.getTime() - now.getTime();
	if (!(ahead > 0)) return problem("giveaway.startPast");
	if (ahead > GIVEAWAY_LIMITS.maxAheadDays * DAY_MS) {
		return problem("giveaway.startTooFar", { max: GIVEAWAY_LIMITS.maxAheadDays });
	}
	return null;
}

export function giveawayProblem(draft: {
	channelId: string | null;
	prize: string;
	description: string;
	winnerCount: number;
	durationMs: number;
}): Problem | null {
	if (draft.channelId === null) return problem("giveaway.channel");
	return giveawayTextProblem(draft) ?? giveawayLengthProblem(draft.durationMs);
}
