import { DAY_MS, MINUTE_MS, SECOND_MS } from "@config/constants";
import { GIVEAWAY_LIMITS } from "@testify/shared";

export const GIVEAWAY_COMMAND = "giveaway";

/** The post's own buttons, which anybody may press. */
export const GIVEAWAY_ID = "giveaway";

/** The staff panel's, which only whoever opened it may press. */
export const GIVEAWAY_EDIT_ID = "giveawayedit";

export const GIVEAWAY_TIMING = {
	/** The entry count on a post changes at most this often, however many people enter. */
	countEveryMs: 5 * SECOND_MS,
	/** How often the bot looks for one to post or draw. */
	checkMs: 5 * SECOND_MS,
	/** How long one may take to post, draw or announce before it is tried again. */
	leaseMs: 2 * MINUTE_MS,
	/** How long after a prize could not be handed over it is tried again. */
	prizeRetryMs: 5 * MINUTE_MS,
	/** How long a press may go by what the last one read; entering is checked again after it is stored. */
	readMs: 2 * SECOND_MS,
	/** How long after a wrong answer another may be tried. */
	wrongAnswerMs: 30 * SECOND_MS,
	/** How many one run handles, so a backlog cannot hold the loop. */
	perRun: 25,
	keepEntriesMs: GIVEAWAY_LIMITS.keepEntriesDays * DAY_MS,
	/** Finished ones listed beside those still open. */
	listEnded: 50,
} as const;
