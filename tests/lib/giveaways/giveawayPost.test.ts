import { parseCustomId } from "@core/button";
import { type Pet } from "@database/models/economy.schema";
import { type StoredGiveaway } from "@database/repositories/giveawayRepository";
import { type Confirming, giveawayEditor } from "@lib/giveaways/giveawayPanel.util";
import { enteredCard, giveawayPost, leftCard, petChoiceCard, winnersPost } from "@lib/giveaways/giveawayPost.util";
import { DELETED_USER_ID, GIVEAWAY_LIMITS, GIVEAWAY_STATUSES } from "@testify/shared";
import { buttonsOf, idsOf, textOf } from "@tests/helpers/containers";

const OWNER = "100000000000000001";

const giveaway = (overrides: Partial<StoredGiveaway> = {}): StoredGiveaway => ({
	id: "a".repeat(24),
	guildId: "900000000000000001",
	channelId: "400000000000000001",
	messageId: "500000000000000001",
	prize: "Nitro",
	description: "",
	winnerCount: 2,
	hostedBy: OWNER,
	status: "running",
	startAt: new Date("2026-12-27T10:00:00Z"),
	endAt: new Date("2026-12-27T12:00:00Z"),
	durationMs: 7_200_000,
	claimedUntil: null,
	entryCount: null,
	winnerIds: [],
	drawnIds: [],
	endedAt: null,
	announcePending: false,
	countsReactions: false,
	embedPost: false,
	gift: null,
	prizeDueIds: [],
	prizeWaitingIds: [],
	...overrides,
});

const ended = (overrides: Partial<StoredGiveaway> = {}): StoredGiveaway =>
	giveaway({ status: "ended", endedAt: new Date("2026-12-27T12:00:00Z"), entryCount: 3, ...overrides });

describe("the post", () => {
	it("shows the prize, when it ends, how many win and how many are in", () => {
		const post = giveawayPost(giveaway(), 1234);

		for (const said of ["Nitro", "**Winners** 2", "**Entries** 1,234", `<@${OWNER}>`, "<t:1798372800:R>"]) {
			expect(textOf(post)).toContain(said);
		}
		expect(post.allowedMentions).toEqual({ parse: [] });
	});

	it("cannot be entered once it has ended, and says why nobody won", () => {
		expect(buttonsOf(giveawayPost(ended(), 3)).every((button) => button.disabled === true)).toBe(true);
		expect(textOf(giveawayPost(ended(), 0))).toContain("Nobody entered");
		expect(textOf(giveawayPost(ended(), 3))).toContain("still in the server");
	});
});

describe("the message to the winners", () => {
	/** A prize naming somebody pinged them, and one naming everyone could once ping the server. */
	it("pings the winners and nobody else", () => {
		const post = winnersPost(ended({ prize: "<@300000000000000003> @everyone" }), ["1", DELETED_USER_ID], false);

		expect(post.allowedMentions).toEqual({ parse: [], users: ["1"], repliedUser: false });
	});
});

it("offers a way out to whoever entered, and a way back to whoever left", () => {
	expect(idsOf(enteredCard(giveaway(), false))).toEqual([`giveaway:leave:${"a".repeat(24)}`]);
	expect(textOf(enteredCard(giveaway(), true))).toContain("already in");
	expect(idsOf(leftCard(giveaway(), false))).toEqual([`giveaway:rejoin:${"a".repeat(24)}`]);
	expect(textOf(leftCard(giveaway(), true))).toContain("Take your reaction off");
});

describe("the staff panel", () => {
	const winnerIds = Array.from({ length: GIVEAWAY_LIMITS.maxWinners }, (_, index) => String(10 ** 17 + index));
	const fullest = {
		prize: "*".repeat(GIVEAWAY_LIMITS.maxPrize),
		description: "x".repeat(GIVEAWAY_LIMITS.maxDescription),
		winnerIds,
	};

	/** Discord refuses the whole panel past 40 components or 4,000 characters. */
	it("fits Discord's limits at its fullest, in every state, and belongs to whoever opened it", () => {
		const confirming: (Confirming | undefined)[] = [undefined, "end", "delete", "reroll"];
		for (const status of GIVEAWAY_STATUSES) {
			for (const asked of confirming) {
				const panel = giveawayEditor(
					{ giveaway: giveaway({ ...fullest, status }), entries: 9, canReroll: true, confirming: asked },
					OWNER,
				);
				expect(textOf(panel).length).toBeLessThan(4000);
				expect(idsOf(panel).filter((id) => parseCustomId(id).args.at(-1) !== OWNER)).toEqual([]);
			}
		}
	});

	it("asks before ending, deleting or drawing again", () => {
		const labels = (state: Partial<Parameters<typeof giveawayEditor>[0]>) =>
			buttonsOf(giveawayEditor({ giveaway: giveaway(), entries: 0, canReroll: false, ...state }, OWNER)).map(
				(button) => button.label,
			);

		expect(labels({ confirming: "end" })).toEqual(expect.arrayContaining(["End and draw", "Keep it running"]));
		expect(labels({})).toEqual(expect.arrayContaining(["Add 1 hour", "End now", "Delete"]));
		expect(labels({ giveaway: giveaway({ status: "scheduled" }) })).toContain("Start now");
	});
});

it("says what swapping pets costs, including what one still on a trip would have brought", () => {
	const shown = (welcomed?: boolean): string => {
		const trip = welcomed === undefined ? null : { leftAt: new Date(), welcomed, place: "square", strength: 1 };
		const current = { petId: "dog", name: "Biscuit", type: "Husky", emoji: "🐶", trip } as unknown as Pet;
		return textOf(petChoiceCard({ giveaway: ended(), won: "fox", current, refund: 0 }));
	};

	expect(shown()).toContain("pays nothing, since it was a gift");
	expect(shown(false)).toContain("on a trip");
	expect(shown()).not.toContain("on a trip");
	expect(shown(true)).not.toContain("on a trip");
});
