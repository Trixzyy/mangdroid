import { parseCustomId } from "@core/button";
import { type Pet } from "@database/models/economy.schema";
import { type StoredGiveaway } from "@database/repositories/giveawayRepository";
import { type Confirming, giveawayEditor } from "@lib/giveaways/giveawayPanel.util";
import {
	enteredCard,
	giveawayPost,
	leftCard,
	notYetCard,
	petChoiceCard,
	winnersPost,
} from "@lib/giveaways/giveawayPost.util";
import { requirementRolesScreen, requirementsScreen } from "@lib/giveaways/giveawayRequirementsPanel.util";
import {
	COUNT_KINDS,
	type CountKind,
	DELETED_USER_ID,
	GIVEAWAY_LIMITS,
	GIVEAWAY_STATUSES,
	type GiveawayRequirement,
	REQUIREMENT_LIMITS,
} from "@testify/shared";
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
	requirements: [],
	anyRequirement: false,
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

const ROLE_IDS = Array.from({ length: REQUIREMENT_LIMITS.maxRoles }, (_, index) => String(10 ** 17 + index));

/** As many as one giveaway can have, each at its longest. */
const EVERYTHING: GiveawayRequirement[] = [
	{ kind: "messages", count: 10_000, days: 30 },
	{ kind: "roles", roleIds: ROLE_IDS, all: true },
	{ kind: "notRoles", roleIds: ROLE_IDS },
	...(["memberFor", "accountAge", "invites", "catches", "noWin", "cleanRecord"] as CountKind[]).map((kind) => ({
		kind,
		count: COUNT_KINDS[kind].max,
	})),
	{
		kind: "question",
		question: "?".repeat(REQUIREMENT_LIMITS.maxQuestion),
		answers: Array.from({ length: REQUIREMENT_LIMITS.maxAnswers }, () => "a".repeat(REQUIREMENT_LIMITS.maxAnswer)),
	},
];

describe("what it asks for", () => {
	const question = { kind: "question" as const, question: "Code word?", answers: ["mango"] };

	it("is on the post and pings nobody, and never gives an answer away", () => {
		const requirements = [{ kind: "roles" as const, roleIds: ["300000000000000001"], all: false }, question];
		const post = giveawayPost(giveaway({ requirements }), 0);

		expect(textOf(post)).toContain("The <@&300000000000000001> role");
		expect(JSON.stringify(post)).not.toContain("mango");
		expect(JSON.stringify(notYetCard(giveaway({ requirements }), []))).not.toContain("mango");
		expect(post.allowedMentions).toEqual({ parse: [] });
	});

	it("tells whoever is turned away how far along they are, and when a wait is over", () => {
		const level = { kind: "level" as const, count: 10 };
		const messages = { kind: "messages" as const, count: 50, days: 7 };
		const memberFor = { kind: "memberFor" as const, count: 7 };
		const card = textOf(
			notYetCard(giveaway({ requirements: [level, messages, memberFor] }), [
				{ requirement: level, met: true, have: 12 },
				{ requirement: messages, met: false, have: 20 },
				{ requirement: memberFor, met: false, from: new Date("2027-01-04T00:00:00Z") },
			]),
		);

		expect(card).toContain("20 of 50");
		expect(card).toContain("<t:1799020800:R>");
		expect(card).not.toContain("you are at 12");
	});

	it("tells whoever got in what to keep until the draw", () => {
		const held = { any: false, requirements: [{ kind: "booster" as const }] };

		expect(textOf(enteredCard(giveaway(), false, held))).toMatch(/Keep this until the draw[^]*Boosting this server/);
	});

	it("is set on a panel of its own, where staff can read the answers", () => {
		const panel = requirementsScreen(giveaway({ requirements: [question] }), ["streak"], OWNER);

		expect(textOf(panel)).toContain("mango");
		expect(textOf(panel)).toContain("Daily streak");
		expect(JSON.stringify(panel)).not.toContain('"value":"streak"');
	});

	/** Discord refuses a whole message past 40 components or 4,000 characters. */
	it("fits Discord's limits at its fullest, on the post and on its panels", () => {
		expect(EVERYTHING).toHaveLength(REQUIREMENT_LIMITS.maxPerGiveaway);
		for (const anyRequirement of [false, true]) {
			const full = giveaway({
				prize: "*".repeat(GIVEAWAY_LIMITS.maxPrize),
				description: "x".repeat(GIVEAWAY_LIMITS.maxDescription),
				requirements: EVERYTHING,
				anyRequirement,
			});
			const staff = [requirementsScreen(full, [], OWNER, "Saved."), requirementRolesScreen(full, "roles", OWNER)];
			const missing = EVERYTHING.map((requirement) => ({ requirement, met: false, have: 1, from: new Date() }));

			for (const message of [giveawayPost(full, 1_000_000), notYetCard(full, missing), ...staff]) {
				expect(textOf(message).length).toBeLessThan(4000);
			}
			for (const panel of staff) {
				expect(idsOf(panel).filter((id) => parseCustomId(id).args.at(-1) !== OWNER)).toEqual([]);
			}
		}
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
