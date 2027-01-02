import { type Gift, type GiveawayRequirement, type GiveawayRow, REQUIREMENT_KINDS } from "@testify/shared";
import {
	changesOf,
	draftOf,
	durationMsOf,
	editProblem,
	EMPTY_DRAFT,
	giveawaySummary,
	lengthParts,
	newProblem,
	newRequirement,
	openCount,
	startOf,
} from "@/features/giveaways/giveaways.utils";
import { toLocalInput } from "@/features/scheduled-messages/scheduledMessages.utils";
import { i18next } from "@/i18n";
import { dateAndTime } from "@/lib/datetime";
import { giftChoices } from "@/test/fixtures/gifts";

const NOW = new Date("2026-08-01T12:00:00.000Z");
const HOUR = 3_600_000;
const at = (hours: number): string => new Date(NOW.getTime() + hours * HOUR + 12_345).toISOString();

function row(overrides: Partial<GiveawayRow> = {}): GiveawayRow {
	return {
		id: "a".repeat(24),
		messageId: "700000000000000001",
		channelId: "400000000000000001",
		prize: "A copy of the game",
		description: "",
		winnerCount: 1,
		status: "running",
		startAt: at(-2),
		endAt: at(22),
		durationMs: 24 * HOUR,
		entries: 0,
		winners: [],
		canReroll: false,
		hostedBy: "100000000000000001",
		gift: null,
		waiting: [],
		requirements: [],
		anyRequirement: false,
		takesRequirements: true,
		...overrides,
	};
}

describe("durationMsOf and lengthParts", () => {
	/** A half-hour typed as 0.5 hours has to land on a whole millisecond, not a fraction the API would refuse. */
	it("rounds to a whole millisecond", () => {
		expect(Number.isInteger(durationMsOf(0.35, "minutes"))).toBe(true);
	});

	it("shows a length in the largest unit that holds it exactly", () => {
		expect(lengthParts(48 * HOUR)).toEqual({ amount: 2, unit: "days" });
		expect(lengthParts(1.5 * HOUR)).toEqual({ amount: 90, unit: "minutes" });
	});
});

describe("startOf", () => {
	const draft = { ...EMPTY_DRAFT, channelId: "1", prize: "Nitro", startsAt: "2026-08-02T10:00" };

	/** A time picked and then switched back to "now" must not schedule it. */
	it("carries a start only when it is scheduled", () => {
		expect(startOf(draft, false)?.startAt).toBeNull();
		expect(startOf(draft, true)?.startAt).toBe(new Date("2026-08-02T10:00").toISOString());
	});

	it("needs something to hand over, and no more of it than one can hold, once the bot does it", () => {
		const locks = { kind: "item" as const, id: "vault_lock", amount: 2 };
		const check = (gift: Gift | null) => newProblem({ ...draft, byBot: true, gift }, false, NOW, giftChoices);

		expect(check(null)?.code).toBe("giveaway.gift");
		expect(check({ ...locks, amount: 3 })?.code).toBe("giveaway.gift");
		expect(check(locks)).toBeNull();
		expect(startOf({ ...draft, byBot: true, gift: locks }, false)?.gift).toEqual(locks);
		expect(startOf({ ...draft, byBot: false, gift: locks }, false)?.gift).toBeNull();
	});

	it("needs a time that is still to come once it is scheduled", () => {
		expect(newProblem({ ...draft, startsAt: "" }, false, NOW, giftChoices)).toBeNull();
		expect(newProblem({ ...draft, startsAt: "" }, true, NOW, giftChoices)?.code).toBe("giveaway.startPast");
		expect(newProblem({ ...draft, startsAt: toLocalInput(at(-1)) }, true, NOW, giftChoices)?.code).toBe(
			"giveaway.startPast",
		);
	});
});

describe("changesOf", () => {
	/** The box holds whole minutes, so an end nobody touched read as moved by its own seconds. */
	it("sends nothing for a row nobody changed", () => {
		for (const status of ["running", "scheduled", "failed"] as const) {
			expect(changesOf(row({ status }), draftOf(row({ status })))).toEqual({});
		}
	});

	it("sends an end for one that is running, and a start, length and channel for one that is not", () => {
		const moved = {
			...draftOf(row()),
			winnerCount: 3,
			endsAt: "2026-08-03T10:00",
			startsAt: "2026-08-02T10:00",
			amount: 2,
			channelId: "9",
		};

		expect(changesOf(row(), moved)).toEqual({ winnerCount: 3, endAt: new Date("2026-08-03T10:00").toISOString() });
		expect(changesOf(row({ status: "scheduled" }), moved)).toEqual({
			winnerCount: 3,
			startAt: new Date("2026-08-02T10:00").toISOString(),
			durationMs: 48 * HOUR,
			channelId: "9",
		});
	});

	it("refuses an end that has gone, but not a wrong time nobody touched", () => {
		const failed = row({ status: "failed", startAt: at(-5) });

		expect(editProblem(row(), { ...draftOf(row()), endsAt: toLocalInput(at(-1)) }, NOW)?.code).toBe(
			"giveaway.tooShort",
		);
		expect(editProblem(row(), { ...draftOf(row()), endsAt: "" }, NOW)?.code).toBe("giveaway.tooShort");
		expect(editProblem(failed, { ...draftOf(failed), prize: "Better" }, NOW)).toBeNull();
	});
});

describe("requirements", () => {
	const draft = { ...EMPTY_DRAFT, channelId: "1", prize: "Nitro" };
	const question: GiveawayRequirement = { kind: "question", question: " Code word? ", answers: ["mango ", "", " "] };
	const check = (requirements: GiveawayRequirement[]) =>
		newProblem({ ...draft, requirements }, false, NOW, giftChoices)?.code ?? null;

	it("starts each one ready to save, unless it needs a role or an answer first", () => {
		const unready = REQUIREMENT_KINDS.filter((kind) => check([newRequirement(kind)]) !== null);

		expect(unready).toEqual(["roles", "notRoles", "question"]);
	});

	it("sends answers without the blank lines left while typing them", () => {
		expect(check([question])).toBeNull();
		expect(startOf({ ...draft, requirements: [question], anyRequirement: true }, false)).toMatchObject({
			requirements: [{ kind: "question", question: "Code word?", answers: ["mango"] }],
			anyRequirement: true,
		});
	});

	/** The API lists a requirement's fields in its own order, which is not a change somebody made. */
	it("sends them only once they differ", () => {
		const saved = row({ requirements: [{ count: 5, kind: "level" }] });
		const same = { ...draftOf(saved), requirements: [{ kind: "level" as const, count: 5 }] };

		expect(changesOf(saved, same)).toEqual({});
		expect(changesOf(saved, { ...same, requirements: [] })).toEqual({ requirements: [] });
		expect(changesOf(saved, { ...same, anyRequirement: true })).toEqual({ anyRequirement: true });
	});

	it("leaves one not posted yet without a start, and counts it as open", () => {
		const waiting = row({ status: "draft" });

		expect(draftOf(waiting).startsAt).toBe("");
		expect(changesOf(waiting, draftOf(waiting))).toEqual({});
		expect(openCount([waiting, row({ status: "ended" })])).toBe(1);
	});
});

describe("giveawaySummary", () => {
	it("names the next draw, then the next start, and ignores finished ones", () => {
		const ended = row({ status: "ended", endAt: at(1) });
		const scheduled = row({ status: "scheduled", startAt: at(3) });
		const running = [row({ endAt: at(9) }), row({ endAt: at(5) })];
		const { t } = i18next;

		expect(giveawaySummary([ended, scheduled, ...running], t)).toContain(dateAndTime(at(5)));
		expect(giveawaySummary([ended, scheduled], t)).toContain(dateAndTime(at(3)));
		expect(giveawaySummary([ended], t)).toBe("No giveaway is running.");
	});
});
