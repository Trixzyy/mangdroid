import { BOUNTIES } from "@config/constants";
import { type BountyRecord } from "@database/models/bounty.schema";
import {
	afterFee,
	bountiesRefusal,
	raidableAt,
	raidChance,
	raidStake,
	raidTake,
	shareEach,
} from "@lib/economy/bounty.util";
import { bountyBoard, bountyPoster, raidForming, raidJoinAnswer, raidView } from "@lib/economy/bountyActions.util";
import { idsOf } from "@tests/helpers/containers";

const GUILD = "900000000000000001";
const TARGET = "100000000000000009";
const LEADER = "100000000000000001";
const NOW = Date.UTC(2026, 11, 8, 12);

function record(overrides: Partial<BountyRecord> = {}): BountyRecord {
	return {
		guildId: GUILD,
		targetId: TARGET,
		pot: 20_000,
		posters: [{ userId: "100000000000000005", amount: 20_000 }],
		status: "open",
		raid: null,
		lastRaidAt: null,
		createdAt: new Date(NOW),
		updatedAt: new Date(NOW),
		...overrides,
	};
}

describe("the bounty rules", () => {
	it("needs both robbing and bounties on", () => {
		expect(bountiesRefusal({ robbing: true, bounties: true })).toBeNull();
		expect(bountiesRefusal({ robbing: true, bounties: false })).toContain("Bounties are turned off");
		expect(bountiesRefusal({ robbing: false, bounties: true })).toContain("Robbing is turned off");
	});

	/** Odds the plan promised: 35% plus 8 a member, pets on top, a guard off, and never past 75%. */
	it("works out the crew's chance within its bounds", () => {
		expect(raidChance(2, [], 0)).toBeCloseTo(0.51);
		expect(raidChance(3, [0.01, 0.02], 0)).toBeCloseTo(0.62);
		expect(raidChance(2, [], 0.25)).toBeCloseTo(0.41);
		expect(raidChance(5, [0.03, 0.03, 0.03, 0.03, 0.03], 0)).toBe(BOUNTIES.chanceCap);
		expect(raidChance(0, [], 10)).toBe(0);
	});

	it("takes a rolled share of what they have, capped at three times the pot", () => {
		expect(raidTake(100_000, 50_000, 0)).toBe(10_000);
		expect(raidTake(100_000, 50_000, 1)).toBe(15_000);
		expect(raidTake(10_000_000, 5000, 1)).toBe(15_000);
		expect(raidTake(0, 5000, 0.5)).toBe(0);
		expect(raidTake(100_000, 50_000, 7)).toBe(15_000);
	});

	it("holds a tenth of a raider's wallet, never less than the minimum", () => {
		expect(raidStake(50_000)).toBe(5000);
		expect(raidStake(200)).toBe(BOUNTIES.minStake);
	});

	it("splits, refunds and times the rest", () => {
		expect(afterFee(10_000)).toBe(9000);
		expect(shareEach(10_001, 2)).toBe(5000);
		expect(shareEach(100, 0)).toBe(0);
		expect(raidableAt(null)).toBe(0);
		expect(raidableAt(new Date(NOW))).toBe(NOW + BOUNTIES.raidEveryMs);
	});
});

describe("what bounties show", () => {
	it("lists who is wanted, and what each can expect", () => {
		const text = JSON.stringify(
			bountyBoard(
				[
					record(),
					record({ targetId: "100000000000000010", lastRaidAt: new Date(NOW - 1000) }),
					record({ targetId: "100000000000000011", status: "raiding", pot: 7000 }),
				],
				NOW,
			).data,
		);
		expect(text).toContain("can be raided now");
		expect(text).toContain("can be raided <t:");
		expect(text).toContain("a raid is under way");
		expect(text).toContain("20,000");
	});

	it("posts who is wanted and for how much, with a button that opens a raid", () => {
		const message = bountyPoster(GUILD, TARGET, 5000, 20_000);
		expect(idsOf({ components: message.components } as never)).toEqual([`bounty:open:${GUILD}:${TARGET}`]);
		const text = JSON.stringify(message);
		expect(text).toContain("20,000");
		expect(text).toContain("just added **5,000");
		expect(text).toContain("up to 60,000");
		expect(JSON.stringify(bountyPoster(GUILD, TARGET, 5000, 5000))).not.toContain("just added");
	});

	it("says nobody is wanted on an empty board", () => {
		expect(bountyBoard([], NOW).data.description).toContain("Nobody is wanted");
	});

	/** The Vault Lock button carries no owner, because the handler checks the presser is the target. */
	it("draws the forming raid with its four buttons", () => {
		const view = raidView(
			record({
				status: "raiding",
				raid: {
					channelId: "400000000000000001",
					messageId: null,
					leaderId: LEADER,
					crew: [{ userId: LEADER, stake: 1000, joinedAt: new Date(NOW) }],
					startsAt: new Date(NOW + 60_000),
					outcome: null,
					odds: null,
					pot: 0,
					posters: [],
				},
			}),
		);
		expect(view.pot).toBe(20_000);
		const message = raidForming(view);
		expect(idsOf({ components: message.components } as never)).toEqual([
			`bounty:join:${GUILD}:${TARGET}`,
			`bounty:lock:${GUILD}:${TARGET}`,
			`bounty:start:${GUILD}:${TARGET}:${LEADER}`,
			`bounty:calloff:${GUILD}:${TARGET}:${LEADER}`,
		]);
		expect(JSON.stringify(message)).toContain(`<@${TARGET}>, a **Vault Lock** stops this`);
	});

	it("answers every way a join can go", () => {
		const kinds = ["already", "full", "finished", "target", "poster"] as const;
		for (const kind of kinds) expect(raidJoinAnswer({ kind })).not.toBe("");
		expect(raidJoinAnswer({ kind: "joined", stake: 1500 })).toContain("1,500");
		expect(raidJoinAnswer({ kind: "broke", stake: 1000 })).toContain("1,000");
	});
});
