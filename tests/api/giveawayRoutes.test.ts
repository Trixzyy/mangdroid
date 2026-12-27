import { problemText } from "@lib/format/problemText.util";
import { GIVEAWAY_LIMITS, giveawayProblem, giveawayStart, giveawayStartProblem } from "@testify/shared";

/** The rules the form and the API share; mounting is covered by `server.test.ts`. */

const channelId = "400000000000000001";
const valid = { channelId, prize: "A copy of the game", winnerCount: 1, durationMs: 3_600_000 };

describe("giveawayStart", () => {
	it("refuses a channel that is not a snowflake", () => {
		expect(giveawayStart.safeParse({ ...valid, channelId: "not-an-id" }).success).toBe(false);
	});

	it("refuses an empty prize and one past the limit", () => {
		expect(giveawayStart.safeParse({ ...valid, prize: "   " }).success).toBe(false);
		expect(giveawayStart.safeParse({ ...valid, prize: "x".repeat(GIVEAWAY_LIMITS.maxPrize + 1) }).success).toBe(false);
	});

	/** More winners than Discord will draw, or none at all, both have to be refused before the bot tries. */
	it("refuses a winner count outside what Discord allows", () => {
		expect(giveawayStart.safeParse({ ...valid, winnerCount: 0 }).success).toBe(false);
		expect(giveawayStart.safeParse({ ...valid, winnerCount: GIVEAWAY_LIMITS.maxWinners + 1 }).success).toBe(false);
	});

	/** A giveaway that ends in a second, or runs for a year, are both mistakes rather than intentions. */
	it("refuses a duration outside the bounds", () => {
		expect(giveawayStart.safeParse({ ...valid, durationMs: 1_000 }).success).toBe(false);
		expect(giveawayStart.safeParse({ ...valid, durationMs: GIVEAWAY_LIMITS.maxDurationMs + 1 }).success).toBe(false);
	});

	/** A prize reading one way in the box that saved it and another in Discord is the Trojan Source problem. */
	it("strips a bidi override out of the prize rather than storing it", () => {
		const parsed = giveawayStart.parse({ ...valid, prize: "Nitro‮gnitroN" });

		expect(parsed.prize).toBe("NitrognitroN");
	});

	/** Markup is refused rather than stripped, because Discord re-renders the prize and a sanitiser eats mentions. */
	it("refuses a prize carrying markup", () => {
		expect(giveawayStart.safeParse({ ...valid, prize: "<b>Nitro</b>" }).success).toBe(false);
	});
});

describe("giveawayStartProblem", () => {
	const now = new Date("2026-12-27T12:00:00Z");
	const ahead = (days: number) => problemText(giveawayStartProblem(new Date(now.getTime() + days * 86_400_000), now));

	it("takes a start within 90 days, and refuses one that has gone, is further off or is not a date", () => {
		expect(ahead(90)).toBeNull();
		expect(ahead(0)).not.toBeNull();
		expect(ahead(91)).toMatch(/90 days/);
		expect(giveawayStartProblem(new Date(Number.NaN), now)).not.toBeNull();
	});
});

describe("giveawayProblem", () => {
	const draft = { channelId, prize: "A copy of the game", description: "", winnerCount: 1, durationMs: 3_600_000 };

	it("refuses what the schema refuses", () => {
		expect(problemText(giveawayProblem({ ...draft, prize: "  " }))).toMatch(/what is being given away/i);
		expect(problemText(giveawayProblem({ ...draft, winnerCount: 0 }))).toMatch(/at least one winner/i);
		expect(problemText(giveawayProblem({ ...draft, winnerCount: GIVEAWAY_LIMITS.maxWinners + 1 }))).toMatch(
			/more than/i,
		);
		expect(problemText(giveawayProblem({ ...draft, durationMs: 1_000 }))).toMatch(/at least a minute/i);
		expect(problemText(giveawayProblem({ ...draft, durationMs: GIVEAWAY_LIMITS.maxDurationMs + 1 }))).toMatch(
			/30 days/i,
		);
	});
});
