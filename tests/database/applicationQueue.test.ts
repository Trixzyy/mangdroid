import { describeWithMongo } from "../helpers/mongo";
import {
	applicationStats,
	castVote,
	countWaiting,
	decideApplication,
	findApplication,
	saveApplicationConfig,
	getApplicationConfig,
	saveDraft,
	submitDraft,
	waitingOrder,
} from "@database/repositories/applicationRepository";
import { EMPTY_WEEK } from "@testify/shared";

const GUILD = "900000000000000001";
const READER = "100000000000000001";

async function sent(userId: string, hour: number): Promise<string> {
	const common = { answers: {}, version: 1, timezone: "UTC", ageConfirmed: false, retentionDays: 30 };
	const at = new Date(Date.UTC(2026, 11, 1, hour));
	await saveDraft({
		...common,
		guildId: GUILD,
		userId,
		username: userId,
		avatar: null,
		expiresAt: new Date(Date.now() + 86_400_000),
	});
	const application = await submitDraft(GUILD, userId, {
		...common,
		questions: [],
		eligibility: { eligible: true, checks: [] },
		at,
		reviewBy: new Date(Date.now() + 86_400_000),
	});
	return application?.id ?? "";
}

describeWithMongo("the queue of applications", () => {
	/** The menu told a reviewer who had applied themselves that something waited, and the list then showed nothing. */
	it("never counts or steps to the reader's own application", async () => {
		const older = await sent("200000000000000001", 1);
		await sent(READER, 2);
		const newer = await sent("200000000000000002", 3);

		expect(await countWaiting(GUILD, READER)).toBe(2);
		expect(await countWaiting(GUILD)).toBe(3);
		expect((await waitingOrder(GUILD, READER)).map(({ id }) => id)).toEqual([newer, older]);
	});

	it("reads the votes on what waits, and leaves out what is decided", async () => {
		const [open, done] = [await sent("200000000000000001", 1), await sent("200000000000000002", 2)];
		const vote = { reviewerId: READER, reviewerName: "me", level: "admin", vote: "approve", comment: "" } as const;
		await castVote(GUILD, open, { ...vote, at: new Date() }, true);
		await castVote(GUILD, done, { ...vote, at: new Date() }, true);
		const decision = {
			status: "accepted",
			by: READER,
			byName: "me",
			at: new Date(),
			message: "",
			override: false,
			explanation: "",
			againAt: null,
		} as const;
		await decideApplication(GUILD, done, decision);

		const { waiting } = await applicationStats(GUILD, null);
		expect(waiting.map(({ votes }) => votes.map((cast) => cast.reviewerId))).toEqual([[READER]]);
		// Whoever decides second changes nothing, whatever their page still showed.
		expect(await decideApplication(GUILD, done, { ...decision, status: "rejected" })).toBeNull();
		expect((await findApplication(GUILD, done))?.status).toBe("accepted");
	});

	it("keeps the hours the team wants covered", async () => {
		const cover = { week: { ...EMPTY_WEEK, mon: [{ start: "17:00", end: "22:00" }] }, timezone: "Europe/London" };
		await saveApplicationConfig(GUILD, { cover }, null);

		expect((await getApplicationConfig(GUILD))?.cover).toEqual(cover);
	});

	/** Changing a vote used to throw away the reason given for the first one. */
	it("keeps what was said with a vote when it is changed", async () => {
		const id = await sent("200000000000000001", 1);
		const vote = { reviewerId: READER, reviewerName: "me", level: "admin" } as const;
		await castVote(GUILD, id, { ...vote, vote: "reject", comment: "Too new.", at: new Date(1) }, true);
		await castVote(GUILD, id, { ...vote, vote: "approve", comment: "", at: new Date(2) }, true);

		const [cast] = (await findApplication(GUILD, id))?.votes ?? [];
		expect(cast).toMatchObject({ vote: "approve", comment: "" });
		expect(cast?.history).toEqual([{ vote: "reject", comment: "Too new.", at: new Date(1) }]);
	});
});
