import { type Guild } from "discord.js";
import { type TestifyClient } from "@core/client";
import {
	applicationStats,
	castVote,
	decideApplication,
	findApplication,
	getApplicationConfig,
	listApplications,
	type StoredApplication,
} from "@database/repositories/applicationRepository";
import { managerAccess, reviewerOf } from "@lib/applications/applicationAccess.util";
import {
	besideOf,
	decideOn,
	noteOn,
	readReviewInbox,
	ReviewRefusal,
	voteOn,
	waitingFor,
} from "@lib/applications/applicationReview.util";

jest.mock("@database/repositories/applicationRepository");
jest.mock("@database/repositories/levelRepository");
jest.mock("@lib/applications/applicationAccess.util", () => ({
	...jest.requireActual<object>("@lib/applications/applicationAccess.util"),
	reviewerOf: jest.fn(),
}));

const GUILD = "100000000000000001";
const APPLICANT = "100000000000000002";
const REVIEWER = { id: "100000000000000003", name: "reviewer" };
const ID = "a".repeat(24);

const guild = { id: GUILD, name: "Server", iconURL: () => null } as unknown as Guild;
const client = {} as TestifyClient;

function application(overrides: Partial<StoredApplication> = {}): StoredApplication {
	return {
		id: ID,
		guildId: GUILD,
		userId: APPLICANT,
		status: "submitted",
		votes: [],
		...overrides,
	} as StoredApplication;
}

function asModerator(): void {
	jest.mocked(reviewerOf).mockResolvedValue({
		access: {
			level: "moderator",
			manager: false,
			can: { view: true, vote: true, note: true, interview: false, decide: false },
		},
		member: null,
	});
}

beforeEach(() => {
	jest.mocked(getApplicationConfig).mockResolvedValue(null);
	jest.mocked(findApplication).mockResolvedValue(application());
	jest.mocked(reviewerOf).mockResolvedValue({ access: managerAccess({ interviews: true }), member: null });
});

describe("the review rules", () => {
	/** Nobody reviews their own application: it answers as if it did not exist, so nothing about it leaks either. */
	it("refuses anybody acting on their own application", async () => {
		jest.mocked(findApplication).mockResolvedValue(application({ userId: REVIEWER.id }));

		await expect(voteOn(client, guild, REVIEWER, ID, { vote: "approve", comment: "" })).rejects.toEqual(
			new ReviewRefusal("gone"),
		);
		await expect(noteOn(client, guild, REVIEWER, ID, "mine")).rejects.toEqual(new ReviewRefusal("gone"));
		expect(castVote).not.toHaveBeenCalled();
	});

	/** With the defaults a moderator votes and writes notes, but only an admin makes the final decision. */
	it("holds each action to the staff level it needs", async () => {
		asModerator();

		await expect(
			decideOn(client, guild, REVIEWER, ID, { status: "accepted", message: "", override: true, explanation: "x" }),
		).rejects.toEqual(new ReviewRefusal("level"));
		jest.mocked(reviewerOf).mockResolvedValue(null);
		await expect(noteOn(client, guild, REVIEWER, ID, "note")).rejects.toEqual(new ReviewRefusal("not_reviewer"));
		expect(decideApplication).not.toHaveBeenCalled();
	});

	it("refuses a changed vote where the server locks votes, and a vote on a decided application", async () => {
		jest.mocked(castVote).mockResolvedValueOnce("locked").mockResolvedValueOnce("gone");

		await expect(voteOn(client, guild, REVIEWER, ID, { vote: "reject", comment: "" })).rejects.toThrow(
			"once it is cast",
		);
		await expect(voteOn(client, guild, REVIEWER, ID, { vote: "reject", comment: "" })).rejects.toThrow(
			"no longer waiting",
		);
	});
});

describe("decideOn", () => {
	/** A decision before two reviewers agree goes against the votes, so it must say so and give staff a reason. */
	it("refuses an override that does not say it is one", async () => {
		await expect(
			decideOn(client, guild, REVIEWER, ID, { status: "accepted", message: "", override: false, explanation: "" }),
		).rejects.toThrow("goes against the votes");
		expect(decideApplication).not.toHaveBeenCalled();
	});

	/** The store claims the decision, so a second decision on the same application is refused, never applied twice. */
	it("records the override with its reason and refuses a second decision", async () => {
		jest.mocked(decideApplication).mockResolvedValue(null);

		await expect(
			decideOn(client, guild, REVIEWER, ID, {
				status: "rejected",
				message: "Not this time.",
				override: true,
				explanation: "Rude in the interview.",
			}),
		).rejects.toThrow("already been decided");
		expect(jest.mocked(decideApplication).mock.calls[0]?.[2]).toMatchObject({
			status: "rejected",
			by: REVIEWER.id,
			message: "Not this time.",
			override: true,
			explanation: "Rude in the interview.",
		});
	});

	it("needs no override once the votes agree", async () => {
		jest.mocked(findApplication).mockResolvedValue(
			application({
				votes: [
					{ reviewerId: "1", vote: "approve" },
					{ reviewerId: "2", vote: "approve" },
				] as StoredApplication["votes"],
			}),
		);
		jest.mocked(decideApplication).mockResolvedValue(null);

		await expect(
			decideOn(client, guild, REVIEWER, ID, { status: "accepted", message: "", override: false, explanation: "" }),
		).rejects.toThrow("already been decided");
		expect(jest.mocked(decideApplication).mock.calls[0]?.[2]).toMatchObject({ override: false, explanation: "" });
	});
});

describe("what waits on a reader", () => {
	const dashboard = { env: { DASHBOARD_ENABLED: true }, featuresOff: new Set() } as unknown as TestifyClient;

	/** Somebody let into the inbox without being a reviewer is told nothing about who has applied. */
	it("tells somebody who may not review here nothing, and never lists the reader's own", async () => {
		jest.mocked(listApplications).mockResolvedValue({ items: [], total: 0 });
		jest.mocked(reviewerOf).mockResolvedValueOnce(null);

		expect(await waitingFor(dashboard, guild, REVIEWER.id, 5)).toEqual({ total: 0, items: [] });
		expect(listApplications).not.toHaveBeenCalled();

		await waitingFor(dashboard, guild, REVIEWER.id, 5);
		expect(listApplications).toHaveBeenCalledWith(GUILD, "waiting", { skip: 0, limit: 5 }, REVIEWER.id);
	});

	/** One vote used to count as ready to decide, in a server that asks for two. */
	it("counts as ready only what enough people have voted on", async () => {
		const votes = (...ids: string[]) => ({ votes: ids.map((reviewerId) => ({ reviewerId, vote: "approve" })) });
		jest.mocked(listApplications).mockResolvedValue({ items: [], total: 0 });
		jest.mocked(applicationStats).mockResolvedValue({
			byStatus: { submitted: 1, reviewing: 2 },
			waiting: [votes(), votes("1"), votes("1", REVIEWER.id)],
			decided: { count: 0, hours: 0 },
		} as never);

		const inbox = await readReviewInbox(dashboard, guild, REVIEWER.id, { status: "waiting", page: 1, perPage: 20 });

		expect(inbox.stats).toMatchObject({ waiting: 3, needYou: 2, ready: 1 });
	});
});

describe("besideOf", () => {
	const sent = (id: string, hour: number) => ({ id, submittedAt: new Date(Date.UTC(2026, 11, 1, hour)) });
	const waiting = [sent("c", 3), sent("b", 2), sent("a", 1)];

	it("steps through the list as it is shown, and stops at both ends", () => {
		expect(besideOf(waiting, sent("b", 2))).toEqual({ previous: "c", next: "a" });
		expect(besideOf(waiting, sent("c", 3))).toEqual({ previous: null, next: "b" });
	});

	it("still leads on from one that has just been decided", () => {
		expect(besideOf([sent("c", 3), sent("a", 1)], sent("b", 2))).toEqual({ previous: "c", next: "a" });
	});
});
