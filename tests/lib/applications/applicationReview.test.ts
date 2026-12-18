import { type Guild } from "discord.js";
import { type TestifyClient } from "@core/client";
import {
	castVote,
	decideApplication,
	findApplication,
	getApplicationConfig,
	type StoredApplication,
} from "@database/repositories/applicationRepository";
import { managerAccess, reviewerOf } from "@lib/applications/applicationAccess.util";
import { decideOn, noteOn, ReviewRefusal, voteOn } from "@lib/applications/applicationReview.util";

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

const guild = { id: GUILD, name: "Server" } as unknown as Guild;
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
