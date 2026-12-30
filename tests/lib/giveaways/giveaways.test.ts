import { MessageFlags } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { UserFacingError } from "@core/errors";
import { Giveaway, GiveawayEntry } from "@database/models/giveaway.schema";
import { LegacyGiveaway } from "@database/models/legacyGiveaway.schema";
import { countEntries, findGiveaway, type StoredGiveaway } from "@database/repositories/giveawayRepository";
import {
	changeGiveaway,
	deleteGiveaway,
	endFrom,
	endGiveaway,
	extendGiveaway,
	giveawayFrom,
	listGiveaways,
	rerollGiveaway,
	startGiveaway,
	startGiveawayNow,
} from "@lib/giveaways/giveawayActions.util";
import { enterGiveaway, leaveGiveaway } from "@lib/giveaways/giveawayEntries.util";
import { resumeGiveaways, runDueGiveaways } from "@lib/giveaways/giveawayRun.util";
import { GIVEAWAY_TIMING } from "@lib/giveaways/giveaways.constants";
import {
	CHANNEL,
	discordError,
	type FakeDiscord,
	fakeDiscord,
	GUILD,
	HOST,
	people,
	saidIn,
} from "@tests/helpers/giveaways";
import { describeWithMongo } from "@tests/helpers/mongo";

const DRAFT = {
	channelId: CHANNEL,
	prize: "Nitro",
	description: "",
	winnerCount: 1,
	durationMs: 60 * MINUTE_MS,
	startAt: null,
	hostedBy: HOST,
	gift: null,
};
const STAFF = { mayGive: true };

describeWithMongo("giveaways", () => {
	let discord: FakeDiscord;

	beforeEach(() => {
		discord = fakeDiscord();
	});

	afterEach(() => {
		discord.client.timers.stopAll();
	});

	const start = (draft: Partial<Parameters<typeof startGiveaway>[2]> = {}): Promise<StoredGiveaway> =>
		startGiveaway(discord.client, discord.guild, { ...DRAFT, ...draft }, STAFF);
	const enter = (id: string, userId: string) => enterGiveaway(discord.client, GUILD, id, userId);
	const stored = async (id: string): Promise<StoredGiveaway> => {
		const found = await findGiveaway(GUILD, id);
		if (found === null) throw new Error("The giveaway is gone.");
		return found;
	};
	/** Lets its time run out, and any claim on it. */
	const expire = (id: string) =>
		Giveaway.updateOne({ _id: id }, { $set: { endAt: new Date(Date.now() - 1), claimedUntil: null } }).exec();

	describe("a crowd entering at once", () => {
		/** A real giveaway grew from 100 to 200 entries in about five seconds. */
		it("counts all of 300 people pressing together, and edits the post once for them", async () => {
			const giveaway = await start();
			const crowd = people(300);
			const every = jest.spyOn(discord.client.timers, "after");

			const outcomes = await Promise.all(crowd.map((userId) => enter(giveaway.id, userId)));

			expect(outcomes.every((outcome) => outcome.kind === "entered")).toBe(true);
			expect(await countEntries(giveaway.id)).toBe(300);
			expect(discord.edit).not.toHaveBeenCalled();
			expect(every).toHaveBeenCalledTimes(1);
			expect(every).toHaveBeenCalledWith(expect.any(String), GIVEAWAY_TIMING.countEveryMs, expect.any(Function));

			await every.mock.calls[0]?.[2]();
			expect(discord.edit).toHaveBeenCalledTimes(1);
			expect(saidIn(discord.edit.mock.calls[0])).toContain("**Entries** 300");
		});

		it("enters somebody hammering the button once, and says they are already in", async () => {
			const giveaway = await start();
			const [person = ""] = people(1);

			const outcomes = await Promise.all(Array.from({ length: 20 }, () => enter(giveaway.id, person)));

			expect(outcomes.filter((outcome) => outcome.kind === "entered")).toHaveLength(1);
			expect(outcomes.filter((outcome) => outcome.kind === "already")).toHaveLength(19);
			expect(await countEntries(giveaway.id)).toBe(1);
		});

		/** Being told "you are in" and then left out of the draw is the one thing this must never do. */
		it("has everybody it told they were in among those drawn from, when it ends in the middle of a rush", async () => {
			const giveaway = await start({ winnerCount: 20 });
			const crowd = people(150);

			const rush = crowd.map(async (userId, index) => {
				await new Promise((done) => setTimeout(done, index % 30));
				return { userId, outcome: await enter(giveaway.id, userId) };
			});
			await new Promise((done) => setTimeout(done, 12));
			await endGiveaway(discord.client, GUILD, giveaway.id);
			const told = (await Promise.all(rush)).filter(({ outcome }) => outcome.kind === "entered");

			const { entryCount } = await stored(giveaway.id);
			expect(entryCount).toBeGreaterThanOrEqual(told.length);
			expect((await enter(giveaway.id, "299999999999999999")).kind).toBe("closed");
		});
	});

	describe("leaving and entering again", () => {
		it("takes somebody out, and lets them back in", async () => {
			const giveaway = await start();
			const [person = ""] = people(1);
			await enter(giveaway.id, person);

			expect((await leaveGiveaway(discord.client, discord.guild, giveaway.id, person)).outcome.kind).toBe("left");
			expect(await countEntries(giveaway.id)).toBe(0);
			expect((await enter(giveaway.id, person)).kind).toBe("entered");
		});

		it("says a deleted giveaway is gone, and keeps no entry for it", async () => {
			const giveaway = await start();
			await deleteGiveaway(discord.client, GUILD, giveaway.id);

			expect((await enter(giveaway.id, people(1)[0] ?? "")).kind).toBe("gone");
			expect(await GiveawayEntry.countDocuments()).toBe(0);
			expect(discord.remove).toHaveBeenCalledWith(giveaway.messageId);
		});

		it("does not enter anybody in another server's giveaway", async () => {
			const giveaway = await start();

			expect((await enterGiveaway(discord.client, "900000000000000009", giveaway.id, HOST)).kind).toBe("gone");
		});
	});

	describe("drawing", () => {
		it("draws from who entered, pings only the winners, and shows the result on the post", async () => {
			const giveaway = await start({ winnerCount: 2, prize: "@everyone Nitro" });
			const crowd = people(5);
			for (const userId of crowd) await enter(giveaway.id, userId);
			await expire(giveaway.id);

			await runDueGiveaways(discord.client);

			const drawn = await stored(giveaway.id);
			expect(drawn).toMatchObject({ status: "ended", entryCount: 5, announcePending: false, claimedUntil: null });
			expect(new Set(drawn.winnerIds).size).toBe(2);
			expect(crowd).toEqual(expect.arrayContaining(drawn.winnerIds));
			expect(discord.send).toHaveBeenLastCalledWith(
				expect.objectContaining({
					allowedMentions: { parse: [], users: drawn.winnerIds, repliedUser: false },
					reply: { messageReference: giveaway.messageId, failIfNotExists: false },
				}),
			);
			expect(saidIn(discord.edit.mock.lastCall)).toContain("Won by");
		});

		it("draws once however many ask at the same moment", async () => {
			const giveaway = await start();
			await enter(giveaway.id, people(1)[0] ?? "");
			await expire(giveaway.id);

			await Promise.all([1, 2, 3].map(() => runDueGiveaways(discord.client)));

			// The giveaway's own post, then one message for the winner.
			expect(discord.send).toHaveBeenCalledTimes(2);
		});

		/** The old library announced that nobody had entered when Discord failed to answer it. */
		it("waits and tries again when Discord does not answer, rather than passing anybody over", async () => {
			const giveaway = await start();
			await enter(giveaway.id, people(1)[0] ?? "");
			await expire(giveaway.id);
			discord.memberError = discordError(0, 503);

			await runDueGiveaways(discord.client);
			expect((await stored(giveaway.id)).status).toBe("running");

			discord.memberError = null;
			await expire(giveaway.id);
			await runDueGiveaways(discord.client);
			expect((await stored(giveaway.id)).winnerIds).toHaveLength(1);
		});

		it("announces the same winners after a restart that came between the draw and the message", async () => {
			const giveaway = await start();
			for (const userId of people(20)) await enter(giveaway.id, userId);
			await expire(giveaway.id);
			discord.send.mockRejectedValueOnce(discordError(0, 503));
			await runDueGiveaways(discord.client);
			const { winnerIds, announcePending } = await stored(giveaway.id);
			expect(announcePending).toBe(true);

			await Giveaway.updateOne({ _id: giveaway.id }, { $set: { claimedUntil: null } });
			await runDueGiveaways(discord.client);

			expect((await stored(giveaway.id)).winnerIds).toEqual(winnerIds);
			expect(saidIn(discord.send.mock.lastCall)).toContain(winnerIds[0]);
			expect((await stored(giveaway.id)).announcePending).toBe(false);
		});

		it("leaves out whoever has left, and says so when nobody is left", async () => {
			const giveaway = await start({ winnerCount: 3 });
			const [stays = "", ...leavers] = people(10);
			for (const userId of [stays, ...leavers]) await enter(giveaway.id, userId);
			leavers.forEach((userId) => discord.left.add(userId));

			expect((await endGiveaway(discord.client, GUILD, giveaway.id))?.winnerIds).toEqual([stays]);

			const empty = await start();
			await enter(empty.id, leavers[0] ?? "");
			await endGiveaway(discord.client, GUILD, empty.id);
			expect(saidIn(discord.send.mock.lastCall)).toContain("still in the server");
		});

		it("tells the host who won when the channel is gone", async () => {
			const giveaway = await start();
			const [person = ""] = people(1);
			await enter(giveaway.id, person);
			await expire(giveaway.id);
			discord.channelError = discordError(10_003);

			await runDueGiveaways(discord.client);

			expect(discord.dm).toHaveBeenCalledWith(
				HOST,
				expect.objectContaining({ content: expect.stringContaining(person) }),
			);
			expect((await stored(giveaway.id)).announcePending).toBe(false);
		});

		it("keeps who entered for 30 days after the draw", async () => {
			const giveaway = await start();
			await enter(giveaway.id, people(1)[0] ?? "");
			await endGiveaway(discord.client, GUILD, giveaway.id);

			const entry = await GiveawayEntry.findOne().lean();
			expect(entry?.expiresAt?.getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 60 * MINUTE_MS);
		});
	});

	describe("changing one that is running", () => {
		it("changes the words, the winners and the end, and shows them on the post", async () => {
			const giveaway = await start();
			const endAt = new Date(Date.now() + 5 * 60 * MINUTE_MS);

			await changeGiveaway(
				discord.client,
				discord.guild,
				giveaway.id,
				{
					prize: "A mug",
					description: "Posted anywhere",
					winnerCount: 4,
					endAt,
				},
				STAFF,
			);

			expect(await stored(giveaway.id)).toMatchObject({ prize: "A mug", winnerCount: 4, endAt });
			const post = saidIn(discord.edit.mock.lastCall);
			expect(post).toContain("A mug");
			expect(post).toContain("Posted anywhere");
			expect(post).toContain(String(Math.floor(endAt.getTime() / 1000)));
		});

		it("keeps the entries, and never lets a change through once it is due", async () => {
			const giveaway = await start();
			await enter(giveaway.id, people(1)[0] ?? "");
			await extendGiveaway(discord.client, discord.guild, giveaway.id, 10 * MINUTE_MS);
			expect(await countEntries(giveaway.id)).toBe(1);

			await expire(giveaway.id);
			await expect(
				changeGiveaway(
					discord.client,
					discord.guild,
					giveaway.id,
					{ endAt: new Date(Date.now() + 60 * MINUTE_MS) },
					STAFF,
				),
			).rejects.toThrow(/just ended/);
		});

		it("saves two people's changes to different things", async () => {
			const giveaway = await start();

			await Promise.all([
				changeGiveaway(discord.client, discord.guild, giveaway.id, { prize: "A mug" }, STAFF),
				changeGiveaway(discord.client, discord.guild, giveaway.id, { winnerCount: 7 }, STAFF),
			]);

			expect(await stored(giveaway.id)).toMatchObject({ prize: "A mug", winnerCount: 7 });
		});

		it("refuses an end under a minute away or over 30 days, and a prize with nothing in it", async () => {
			const giveaway = await start();
			const refused = (changes: object) =>
				expect(changeGiveaway(discord.client, discord.guild, giveaway.id, changes, STAFF)).rejects.toThrow(
					UserFacingError,
				);

			await refused({ endAt: new Date(Date.now() + 1000) });
			await refused({ endAt: new Date(Date.now() + 31 * 24 * 60 * MINUTE_MS) });
			await refused({ endAt: new Date(Number.NaN) });
			await refused({ prize: "\u200b " });
			await refused({ winnerCount: Number.NaN });
		});
	});

	describe("scheduling", () => {
		const inTwoHours = () => new Date(Date.now() + 120 * MINUTE_MS);

		it("posts nothing until its time, then runs for its whole length", async () => {
			const giveaway = await start({ startAt: inTwoHours() });
			await runDueGiveaways(discord.client);
			expect(discord.send).not.toHaveBeenCalled();

			// Two hours late, as after the bot was off, so its length counts from the post.
			await Giveaway.updateOne({ _id: giveaway.id }, { $set: { startAt: new Date(Date.now() - 120 * MINUTE_MS) } });
			await runDueGiveaways(discord.client);

			const running = await stored(giveaway.id);
			expect(running.status).toBe("running");
			expect((running.endAt?.getTime() ?? 0) - Date.now()).toBeGreaterThan(59 * MINUTE_MS);
			expect(discord.send).toHaveBeenCalledTimes(1);
			expect((await enter(giveaway.id, people(1)[0] ?? "")).kind).toBe("entered");
		});

		it("can be changed, started early or refused a time that has gone", async () => {
			const giveaway = await start({ startAt: inTwoHours() });
			await changeGiveaway(
				discord.client,
				discord.guild,
				giveaway.id,
				{ durationMs: 5 * MINUTE_MS, prize: "A mug" },
				STAFF,
			);
			await expect(
				changeGiveaway(discord.client, discord.guild, giveaway.id, { startAt: new Date(Date.now() - 1) }, STAFF),
			).rejects.toThrow(UserFacingError);

			const running = await startGiveawayNow(discord.client, discord.guild, giveaway.id);

			expect(running).toMatchObject({ status: "running", prize: "A mug" });
			await expect(startGiveawayNow(discord.client, discord.guild, giveaway.id)).rejects.toThrow(/already started/);
		});

		it("tells the host when it could not be posted, and takes a new time once that is fixed", async () => {
			const giveaway = await start({ startAt: inTwoHours() });
			await Giveaway.updateOne({ _id: giveaway.id }, { $set: { startAt: new Date() } });
			discord.channelError = discordError(50_001, 403);

			await runDueGiveaways(discord.client);
			expect((await stored(giveaway.id)).status).toBe("failed");
			expect(discord.dm).toHaveBeenCalledTimes(1);

			discord.channelError = null;
			await changeGiveaway(discord.client, discord.guild, giveaway.id, { startAt: inTwoHours() }, STAFF);
			expect((await stored(giveaway.id)).status).toBe("scheduled");
		});
	});

	it("leaves no record of one that could not be posted", async () => {
		discord.send.mockRejectedValueOnce(discordError(50_013, 403));

		await expect(start()).rejects.toThrow(UserFacingError);
		expect(await Giveaway.countDocuments()).toBe(0);
	});

	it("holds a server to 25 open giveaways", async () => {
		const row = (index: number) => ({
			guildId: GUILD,
			channelId: CHANNEL,
			messageId: `6${String(index).padStart(17, "0")}`,
			prize: "Nitro",
			status: "running" as const,
			startAt: new Date(),
			durationMs: MINUTE_MS,
		});
		await Giveaway.create(Array.from({ length: 25 }, (_, index) => row(index)));

		await expect(start()).rejects.toThrow(/25 giveaways/);
	});

	describe("drawing again", () => {
		async function finished(entrants: string[], winnerCount: number): Promise<StoredGiveaway> {
			const giveaway = await start({ winnerCount });
			for (const userId of entrants) await enter(giveaway.id, userId);
			await endGiveaway(discord.client, GUILD, giveaway.id);
			return stored(giveaway.id);
		}

		it("replaces one winner and leaves the others where they are", async () => {
			const before = await finished(people(6), 3);
			const [first, second = "", third] = before.winnerIds;

			const after = await rerollGiveaway(discord.client, discord.guild, before.id, second, STAFF);

			expect([after.winnerIds[0], after.winnerIds[2]]).toEqual([first, third]);
			expect(before.winnerIds).not.toContain(after.winnerIds[1]);
			expect(discord.send.mock.lastCall?.[0]).toMatchObject({ allowedMentions: { users: [after.winnerIds[1]] } });
		});

		/** The old library forgot everybody but the last winners, so a second reroll could hand the prize back to the first. */
		it("never draws anybody twice over any number of rerolls, then says nobody is left", async () => {
			const giveaway = await finished(people(3), 1);
			const seen = [...giveaway.winnerIds];
			for (let round = 0; round < 2; round += 1) {
				seen.push(...(await rerollGiveaway(discord.client, discord.guild, giveaway.id, null, STAFF)).winnerIds);
			}

			expect(seen.sort()).toEqual(people(3));
			await expect(rerollGiveaway(discord.client, discord.guild, giveaway.id, null, STAFF)).rejects.toThrow(
				/nobody left/,
			);
			expect((await stored(giveaway.id)).winnerIds).toHaveLength(1);
		});

		it("lets only one of two at the same moment through", async () => {
			const giveaway = await finished(people(30), 1);

			const results = await Promise.allSettled(
				[1, 2].map(() => rerollGiveaway(discord.client, discord.guild, giveaway.id, null, STAFF)),
			);

			expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
		});

		it("refuses one still running, somebody who did not win, and one whose entries have gone", async () => {
			const running = await start();
			await expect(rerollGiveaway(discord.client, discord.guild, running.id, null, STAFF)).rejects.toThrow(/not ended/);

			const giveaway = await finished(people(4), 1);
			await expect(rerollGiveaway(discord.client, discord.guild, giveaway.id, HOST, STAFF)).rejects.toThrow(
				/not one of/,
			);

			await Giveaway.updateOne({ _id: giveaway.id }, { $set: { endedAt: new Date(0) } });
			await expect(rerollGiveaway(discord.client, discord.guild, giveaway.id, null, STAFF)).rejects.toThrow(/30 days/);
		});
	});

	describe("giveaways from the reaction system", () => {
		const legacy = (extra: object = {}) =>
			LegacyGiveaway.create({
				messageId: "500000000000000001",
				channelId: CHANNEL,
				guildId: GUILD,
				startAt: Date.now() - MINUTE_MS,
				endAt: Date.now() + 60 * MINUTE_MS,
				winnerCount: 1,
				prize: "Nitro",
				hostedBy: `<@${HOST}>`,
				...extra,
			});
		const carried = async () => giveawayFrom(GUILD, "500000000000000001");

		it("enters everybody who had reacted, bots aside, and gives the post a button", async () => {
			discord.reacted = [...people(250), "bot"];
			await legacy();

			await resumeGiveaways(discord.client);
			await resumeGiveaways(discord.client);

			const giveaway = await carried();
			expect(giveaway).toMatchObject({ status: "running", hostedBy: HOST });
			expect(await countEntries(giveaway.id)).toBe(250);
			expect(discord.patch).toHaveBeenCalledTimes(1);
			expect(discord.patch.mock.calls[0]?.[1]).toMatchObject({
				body: { content: null, embeds: null, flags: MessageFlags.IsComponentsV2 },
			});
			expect((await enter(giveaway.id, "299999999999999999")).kind).toBe("entered");
		});

		it("counts a reaction added later, and takes one off for somebody who leaves", async () => {
			const [first = "", late = ""] = people(2);
			discord.reacted = [first];
			await legacy();
			await resumeGiveaways(discord.client);
			const { id } = await carried();

			await leaveGiveaway(discord.client, discord.guild, id, first);
			discord.reacted = [...discord.reacted, late];

			expect((await endGiveaway(discord.client, GUILD, id))?.winnerIds).toEqual([late]);
		});

		it("draws one that ended while the bot was away, and can redraw one that finished before", async () => {
			const crowd = people(3);
			discord.reacted = crowd;
			await legacy({ endAt: Date.now() - 1000 });
			await legacy({ messageId: "500000000000000002", ended: true, winnerIds: [crowd[0]] });

			await resumeGiveaways(discord.client);
			await runDueGiveaways(discord.client);

			expect((await carried()).winnerIds).toHaveLength(1);
			const old = await giveawayFrom(GUILD, "https://discord.com/channels/1/2/500000000000000002");
			const again = await rerollGiveaway(discord.client, discord.guild, old.id, null, STAFF);
			expect(again.winnerIds).not.toContain(crowd[0]);
			expect(again.entryCount).toBe(3);
		});
	});

	it("lists what is open first, with its entries, and none of another server's", async () => {
		const ended = await start({ prize: "Old" });
		await endGiveaway(discord.client, GUILD, ended.id);
		const running = await start({ prize: "New" });
		await enter(running.id, people(1)[0] ?? "");
		await Giveaway.create({
			guildId: "900000000000000009",
			channelId: CHANNEL,
			prize: "Theirs",
			status: "running",
			startAt: new Date(),
			durationMs: 1,
		});

		const rows = await listGiveaways(discord.client, GUILD);

		expect(rows.map((row) => [row.prize, row.status, row.entries, row.canReroll])).toEqual([
			["New", "running", 1, false],
			["Old", "ended", 0, false],
		]);
	});
});

describe("endFrom", () => {
	const now = new Date("2026-12-27T12:00:00Z");
	const endAt = new Date("2026-12-27T18:00:00Z");

	it("reads a plain length from now, and a signed one from when it was due to end", () => {
		const read = (typed: string): string => endFrom(typed, endAt, now).toISOString().slice(11, 16);

		expect(["2h", "+1h30m", "-30m", "− 1h"].map(read)).toEqual(["14:00", "19:30", "17:30", "17:00"]);
		expect(() => endFrom("soon", endAt, now)).toThrow(UserFacingError);
		expect(() => endFrom("+", endAt, now)).toThrow(UserFacingError);
	});
});
