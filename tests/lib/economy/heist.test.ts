import heistButton from "@buttons/heist";
import { ECONOMY } from "@config/constants";
import { checkOpenControl } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { type HeistRecord } from "@database/models/heist.schema";
import { setCooldown } from "@database/repositories/economyRepository";
import { type ContainerMessage } from "@lib/discord";
import { redrawOnce } from "@lib/discord/redrawOnce.util";
import { beginHeist, callOffHeist, playHeist, recoverHeists, sweepHeists } from "@lib/economy/heistActions.util";
import { gearFor, gearHold } from "@lib/economy/petEffects.util";
import { createMockClient } from "@tests/helpers/mocks";

/** An in-memory economy and heist store with the same atomic rules the real queries have, and a pause in every call. */
const wallets = new Map<string, number>();
const heists = new Map<string, HeistRecord>();
const pets = new Map<string, unknown>();
const lastHeists = new Map<string, Date>();
const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ paceRate: 100, payRate: 100 })),
}));
jest.mock("@core/checks", () => ({
	...jest.requireActual<object>("@core/checks"),
	checkOpenControl: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/economyRepository", () => ({
	recordDeed: jest.fn().mockResolvedValue(null),
	findAccount: jest.fn(async (_guild: string, userId: string) => {
		await tick();
		return {
			wallet: wallets.get(userId) ?? 0,
			lastHeist: lastHeists.get(userId) ?? null,
			pet: pets.get(userId) ?? null,
		};
	}),
	placeMoney: jest.fn(
		async ({ userId, amount }: { userId: string; amount: number }, accept: () => Promise<unknown>) => {
			await tick();
			const wallet = wallets.get(userId) ?? 0;
			if (wallet < amount) return { outcome: "short" };
			wallets.set(userId, wallet - amount);
			const record = await accept();
			if (record !== null) return { outcome: "placed", record };
			wallets.set(userId, (wallets.get(userId) ?? 0) + amount);
			return { outcome: "refused" };
		},
	),
	payWallet: jest.fn(async (_guild: string, userId: string, parts: Record<string, number>) => {
		await tick();
		wallets.set(
			userId,
			Object.values(parts).reduce((sum, part) => sum + part, wallets.get(userId) ?? 0),
		);
		return {};
	}),
	setCooldown: jest.fn(() => Promise.resolve()),
	incrementCounters: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/heistRepository", () => {
	const copy = (record: HeistRecord | undefined): HeistRecord | null =>
		record === undefined ? null : { ...record, crew: [...record.crew] };
	const take = async (guildId: string, userId: string): Promise<boolean> => {
		await tick();
		const record = heists.get(guildId);
		const before = record?.crew.length ?? 0;
		if (record !== undefined) record.crew = record.crew.filter((member) => member.userId !== userId);
		return (record?.crew.length ?? 0) < before;
	};
	return {
		makeHeistPlace: jest.fn(() => Promise.resolve()),
		openHeist: jest.fn(async (start: Omit<HeistRecord, "crew">) => {
			await tick();
			if (heists.has(start.guildId)) return null;
			const record = {
				...start,
				messageId: "700000000000000001",
				status: "forming",
				crew: [{ userId: start.leaderId, joinedAt: new Date() }],
			} as HeistRecord;
			heists.set(start.guildId, record);
			return copy(record);
		}),
		findHeist: jest.fn(async (guildId: string) => {
			await tick();
			return copy(heists.get(guildId));
		}),
		listHeists: jest.fn(() => Promise.resolve([...heists.values()].map((record) => copy(record)))),
		joinCrew: jest.fn(async (guildId: string, userId: string, _stake: number, max: number) => {
			await tick();
			const record = heists.get(guildId);
			if (record?.status !== "forming" || record.crew.length >= max) return null;
			if (record.crew.some((member) => member.userId === userId)) return null;
			record.crew.push({ userId, joinedAt: new Date() });
			return copy(record);
		}),
		addGear: jest.fn(async (guildId: string, gear: { userId: string; held: number }) => {
			await tick();
			const record = heists.get(guildId);
			if (record?.status !== "forming" || record.gear) return null;
			record.gear = gear;
			return copy(record);
		}),
		settleGear: jest.fn(async (guildId: string, _gear: object, price: number) => {
			await tick();
			const record = heists.get(guildId);
			const gear = record?.gear ?? null;
			if (record !== undefined) record.gear = null;
			if (gear !== null) wallets.set(gear.userId, (wallets.get(gear.userId) ?? 0) + gear.held - price);
			return gear !== null;
		}),
		claimHeist: jest.fn(async (guildId: string) => {
			await tick();
			const record = heists.get(guildId);
			if (record?.status !== "forming") return null;
			record.status = "playing";
			return copy(record);
		}),
		loseStake: jest.fn(take),
		payCrew: jest.fn(async (guildId: string, userId: string, stake: number, won: number) => {
			if (!(await take(guildId, userId))) return false;
			wallets.set(userId, (wallets.get(userId) ?? 0) + stake + won);
			return true;
		}),
		deleteHeist: jest.fn(async (guildId: string) => {
			await tick();
			heists.delete(guildId);
		}),
		refundHeist: jest.fn(async (guildId: string) => {
			const record = heists.get(guildId);
			for (const { userId } of [...(record?.crew ?? [])]) {
				if (await take(guildId, userId)) wallets.set(userId, (wallets.get(userId) ?? 0) + (record?.stake ?? 0));
			}
			const gear = record?.gear;
			if (gear) wallets.set(gear.userId, (wallets.get(gear.userId) ?? 0) + gear.held);
			heists.delete(guildId);
			return [];
		}),
	};
});

const GUILD = "900000000000000001";
const LEADER = "100000000000000001";
const STAKE = 500;

/** A channel that records each edit, and how many were in flight at once. */
function channelClient() {
	let inFlight = 0;
	let peak = 0;
	const edits: { crew: string }[] = [];
	const sent: unknown[] = [];
	const channel = {
		isTextBased: () => true,
		isSendable: () => true,
		send: jest.fn((message: unknown) => {
			sent.push(message);
			return Promise.resolve({});
		}),
		messages: {
			edit: jest.fn(async (_id: string, message: ContainerMessage) => {
				inFlight += 1;
				peak = Math.max(peak, inFlight);
				await new Promise((resolve) => setTimeout(resolve, 5));
				const crew = /\*\*Crew [^*]+\*\* ([^\n"\\]*)/.exec(JSON.stringify(message))?.[1] ?? "";
				edits.push({ crew });
				inFlight -= 1;
			}),
		},
	};
	const client = createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(channel)) } } as never);
	return { client, channel, edits, sent, peak: () => peak };
}

function press(client: unknown, userId: string, action = "join", args: string[] = [GUILD], guildId = GUILD) {
	const interaction = {
		guildId,
		user: { id: userId },
		isButton: () => true,
		deferUpdate: jest.fn(() => Promise.resolve()),
		followUp: jest.fn(() => Promise.resolve()),
	};
	return { interaction, run: heistButton.run(interaction as never, { client: client as never, action, args }) };
}

async function forming(client: never): Promise<void> {
	wallets.set(LEADER, STAKE);
	await beginHeist({ guildId: GUILD, channelId: "400000000000000001", leaderId: LEADER, stake: STAKE });
	void client;
}

beforeEach(() => {
	wallets.clear();
	heists.clear();
	pets.clear();
	lastHeists.clear();
	jest.clearAllMocks();
});

describe("a heist forming", () => {
	/** Every join raced to edit the message with its own snapshot, so a stale crew list could win, and the limit could be passed. */
	it("takes a crowd of 25 pressing at once in order: a full crew, nobody charged who is not in, one edit at a time", async () => {
		const { client, edits, peak } = channelClient();
		await forming(client as never);
		const joiners = Array.from({ length: 25 }, (_, index) => String(500000000000000000n + BigInt(index)));
		for (const userId of joiners) wallets.set(userId, 1_000);

		const presses = joiners.map((userId) => press(client, userId));
		const settled = await Promise.allSettled(presses.map((pressed) => pressed.run));

		const crew = heists.get(GUILD)?.crew.map((member) => member.userId) ?? [];
		expect(crew).toHaveLength(5);
		expect(settled.filter((result) => result.status === "fulfilled")).toHaveLength(4);
		// Everybody turned away has every coin back; everybody in has the stake held.
		for (const userId of joiners) expect(wallets.get(userId)).toBe(crew.includes(userId) ? 500 : 1_000);
		expect(peak()).toBe(1);
		expect(edits.length).toBeLessThan(25);
		expect(edits.at(-1)?.crew.split(", ")).toHaveLength(5);
		// Every press was answered before anything else was asked.
		for (const { interaction } of presses) expect(interaction.deferUpdate).toHaveBeenCalled();
	});

	it("tells whoever got in, privately, that their stake is held", async () => {
		const { client } = channelClient();
		await forming(client as never);
		wallets.set("300000000000000003", 600);

		const { interaction, run } = press(client, "300000000000000003");
		await run;

		expect(interaction.followUp).toHaveBeenCalledWith(
			expect.objectContaining({ content: expect.stringMatching(/held until the heist plays/) }),
		);
		expect(wallets.get("300000000000000003")).toBe(100);
	});

	it("refuses somebody who cannot cover the stake, and asks the open-control gates first", async () => {
		const { client } = channelClient();
		await forming(client as never);

		await expect(press(client, "300000000000000003").run).rejects.toThrow(/need \*\*500\*\* mesos/);

		jest.mocked(checkOpenControl).mockResolvedValueOnce("The bot is paused.");
		await expect(press(client, "300000000000000004").run).rejects.toEqual(new UserFacingError("The bot is paused."));
	});

	it("lets only its leader start it or call it off", async () => {
		const { client } = channelClient();
		await forming(client as never);

		await expect(press(client, "300000000000000003", "start", [GUILD, LEADER]).run).rejects.toThrow(/only the person/i);
		await expect(press(client, "300000000000000003", "calloff", [GUILD, LEADER]).run).rejects.toThrow(/only/i);
		expect(heists.get(GUILD)?.status).toBe("forming");
	});

	it("refuses a second heist in the same server, and frees the slot when the leader cannot pay", async () => {
		const { client } = channelClient();
		await forming(client as never);
		await expect(
			beginHeist({ guildId: GUILD, channelId: "4", leaderId: "300000000000000003", stake: STAKE }),
		).rejects.toThrow(/already being organised/);

		heists.clear();
		await expect(
			beginHeist({ guildId: GUILD, channelId: "4", leaderId: "300000000000000003", stake: STAKE }),
		).rejects.toThrow(/need/);
		expect(heists.has(GUILD)).toBe(false);
	});
});

describe("a heist ending", () => {
	/** The stake was only taken at the end, so anybody who had spent it meanwhile was dropped and paid nothing. */
	it("pays everybody who joined, even somebody who spent the rest of their wallet meanwhile", async () => {
		const { client } = channelClient();
		await forming(client as never);
		wallets.set("300000000000000003", 500);
		await press(client, "300000000000000003").run;
		wallets.set("300000000000000003", 0);

		await playHeist(client, GUILD, () => 0);

		expect(wallets.get(LEADER)).toBeGreaterThan(STAKE);
		expect(wallets.get("300000000000000003")).toBeGreaterThan(STAKE);
		expect(heists.has(GUILD)).toBe(false);
	});

	/** Alber asked for pets to help a heist; a well-kept pet tips a roll the crew alone would have lost. */
	it("counts each crew member's looked-after pet towards the odds, and says how much they added", async () => {
		const { client, sent } = channelClient();
		const fed = new Date();
		const legendary = { petId: "phoenix", happiness: 100, hunger: 100, lastFed: fed, lastWalked: fed };
		pets.set(LEADER, legendary);
		pets.set("300000000000000003", legendary);
		await forming(client as never);
		wallets.set("300000000000000003", 500);
		await press(client, "300000000000000003").run;

		// Two people alone have 44%; two legendaries add three points each.
		await playHeist(client, GUILD, () => 0.48);

		expect(wallets.get(LEADER)).toBeGreaterThan(STAKE);
		expect(JSON.stringify(sent)).toContain("6% of it from the crew's pets");
	});

	it("plays once when the timer and Start now arrive together", async () => {
		const { client, sent } = channelClient();
		await forming(client as never);
		wallets.set("300000000000000003", 500);
		await press(client, "300000000000000003").run;

		await Promise.all([playHeist(client, GUILD, () => 0), playHeist(client, GUILD, () => 0)]);

		expect(sent).toHaveLength(1);
	});

	it("gives every stake back when it is called off, or too few joined, or the bot restarted", async () => {
		const { client } = channelClient();
		await forming(client as never);
		expect(wallets.get(LEADER)).toBe(0);
		await playHeist(client, GUILD);
		expect(wallets.get(LEADER)).toBe(STAKE);

		await forming(client as never);
		await callOffHeist(client, GUILD, "Changed their mind.");
		expect(wallets.get(LEADER)).toBe(STAKE);

		await forming(client as never);
		await recoverHeists(client);
		expect(wallets.get(LEADER)).toBe(STAKE);
		expect(heists.size).toBe(0);
	});

	/** A database that went away as the heist played left it recorded until the next restart, so nobody could start another. */
	it("refunds one long past its start, and leaves one still forming alone", async () => {
		const { client } = channelClient();
		await forming(client as never);
		heists.get(GUILD)!.status = "playing";

		await sweepHeists(client);
		expect(heists.size).toBe(1);

		await sweepHeists(client, Date.now() + 15 * 60_000);
		expect(heists.size).toBe(0);
		expect(wallets.get(LEADER)).toBe(STAKE);
	});
});

/** Both the server and the leader in a custom ID are the presser's to forge. */
describe("a heist button whose custom ID was changed", () => {
	it("touches no heist in a server other than the one pressed in", async () => {
		const { client } = channelClient();
		await forming(client as never);
		wallets.set("100000000000000009", STAKE);

		await expect(press(client, "100000000000000009", "join", [GUILD], "900000000000000009").run).rejects.toBeInstanceOf(
			UserFacingError,
		);

		expect(heists.get(GUILD)?.crew).toHaveLength(1);
		expect(wallets.get("100000000000000009")).toBe(STAKE);
	});

	it("lets nobody but the recorded leader call it off", async () => {
		const { client } = channelClient();
		await forming(client as never);

		await expect(press(client, "100000000000000009", "calloff", [GUILD, "100000000000000009"]).run).rejects.toThrow(
			"Only the person who started the heist",
		);
		expect(heists.has(GUILD)).toBe(true);
	});
});

describe("the heist cooldown", () => {
	const JOINER = "300000000000000003";

	/** Alber asked for this: a member whose own heist just played could not join anybody else's crew. */
	it("lets somebody on cooldown join another member's crew, with their stake held", async () => {
		const { client } = channelClient();
		await forming(client as never);
		lastHeists.set(JOINER, new Date());
		wallets.set(JOINER, 600);

		const { interaction, run } = press(client, JOINER);
		await run;

		expect(heists.get(GUILD)?.crew.map((member) => member.userId)).toContain(JOINER);
		expect(wallets.get(JOINER)).toBe(100);
		expect(interaction.followUp).toHaveBeenCalledWith(
			expect.objectContaining({ content: expect.stringMatching(/held until the heist plays/) }),
		);
		expect(setCooldown).not.toHaveBeenCalled();
	});

	it("still refuses somebody on cooldown who cannot cover the stake, or a crew that has finished", async () => {
		const { client } = channelClient();
		await forming(client as never);
		lastHeists.set(JOINER, new Date());
		wallets.set(JOINER, 100);
		await expect(press(client, JOINER).run).rejects.toThrow(/need \*\*500\*\* mesos/);
		expect(wallets.get(JOINER)).toBe(100);

		await playHeist(client, GUILD);
		wallets.set(JOINER, 1_000);
		await expect(press(client, JOINER).run).rejects.toThrow(/already finished/);
		expect(wallets.get(JOINER)).toBe(1_000);
	});

	it("does not let a full crew take the money of somebody on cooldown", async () => {
		const { client } = channelClient();
		await forming(client as never);
		for (let index = 0; index < 4; index += 1) {
			const userId = String(500000000000000000n + BigInt(index));
			wallets.set(userId, 500);
			await press(client, userId).run;
		}
		lastHeists.set(JOINER, new Date());
		wallets.set(JOINER, 1_000);

		await expect(press(client, JOINER).run).rejects.toThrow(/already full/);
		expect(wallets.get(JOINER)).toBe(1_000);
	});

	it("sets every crew member's cooldown when the heist plays, whether it succeeds or fails", async () => {
		for (const roll of [0, 0.99]) {
			jest.mocked(setCooldown).mockClear();
			const { client } = channelClient();
			await forming(client as never);
			lastHeists.set(JOINER, new Date());
			wallets.set(JOINER, 500);
			await press(client, JOINER).run;

			await playHeist(client, GUILD, () => roll);

			const cooled = jest.mocked(setCooldown).mock.calls.map(([, userId, kind]) => `${userId}:${kind}`);
			expect(cooled.sort()).toEqual([`${LEADER}:heist`, `${JOINER}:heist`]);
		}
	});

	it("hands the stake back and starts no cooldown when the heist is called off", async () => {
		const { client } = channelClient();
		await forming(client as never);
		lastHeists.set(JOINER, new Date());
		wallets.set(JOINER, 500);
		await press(client, JOINER).run;

		await callOffHeist(client, GUILD, "Changed their mind.");

		expect(wallets.get(JOINER)).toBe(500);
		expect(setCooldown).not.toHaveBeenCalled();
	});

	it("still refuses to let somebody on cooldown start a heist of their own", async () => {
		lastHeists.set(JOINER, new Date());
		wallets.set(JOINER, STAKE);

		await expect(
			beginHeist({ guildId: GUILD, channelId: "400000000000000001", leaderId: JOINER, stake: STAKE }),
		).rejects.toThrow(/heat has not died down/);
		expect(wallets.get(JOINER)).toBe(STAKE);
		expect(heists.has(GUILD)).toBe(false);
	});
});

describe("heist gear", () => {
	const JOINER = "100000000000000002";
	const HELD = 125;

	it("holds the most it can cost, then charges 5% of the real pot and gives the rest back", async () => {
		const { client, sent } = channelClient();
		await forming(client as never);
		wallets.set(JOINER, STAKE + 1_000);
		await press(client, JOINER).run;

		await press(client, JOINER, "gear").run;
		expect(wallets.get(JOINER)).toBe(1_000 - HELD);

		await playHeist(client, GUILD, () => 0.99);
		expect(wallets.get(JOINER)).toBe(1_000 - 50);
		expect(JSON.stringify(sent)).toContain("**Gear** +3% for 50 mesos");
	});

	/** A crew of two wins 44% of the time, so a roll between that and 47% is one only the gear wins. */
	it("wins a heist the crew would have lost without it", async () => {
		for (const geared of [false, true]) {
			const { client, sent } = channelClient();
			await forming(client as never);
			wallets.set(JOINER, 5_000);
			await press(client, JOINER).run;
			if (geared) await press(client, JOINER, "gear").run;
			await playHeist(client, GUILD, () => 0.455);
			expect(JSON.stringify(sent)).toContain(geared ? "The heist succeeded" : "The heist failed");
		}
	});

	it("is bought once, by somebody in the crew, and a second press takes nothing", async () => {
		const { client } = channelClient();
		await forming(client as never);
		wallets.set(JOINER, 5_000);
		await expect(press(client, JOINER, "gear").run).rejects.toThrow(/Join the crew first/);
		await press(client, JOINER).run;
		const before = wallets.get(JOINER)!;

		const presses = await Promise.allSettled([press(client, JOINER, "gear").run, press(client, JOINER, "gear").run]);

		expect(presses.filter((result) => result.status === "fulfilled")).toHaveLength(1);
		expect(wallets.get(JOINER)).toBe(before - HELD);
	});

	it("gives everything back when the heist is called off", async () => {
		const { client } = channelClient();
		await forming(client as never);
		wallets.set(JOINER, 5_000);
		await press(client, JOINER).run;
		await press(client, JOINER, "gear").run;

		await callOffHeist(client, GUILD, "Changed their mind.");
		expect(wallets.get(JOINER)).toBe(5_000);
	});

	it("refuses a crew that is already at the cap, and one that cannot pay", async () => {
		const { client } = channelClient();
		await forming(client as never);
		wallets.set(JOINER, STAKE);
		await press(client, JOINER).run;
		await expect(press(client, JOINER, "gear").run).rejects.toThrow(/You need \*\*125\*\*/);

		const now = new Date();
		const phoenix = { petId: "phoenix", happiness: 100, hunger: 100, lastFed: now, lastWalked: now };
		wallets.set(JOINER, 5_000);
		for (const extra of ["3", "4", "5"]) {
			const member = `10000000000000000${extra}`;
			wallets.set(member, STAKE);
			pets.set(member, phoenix);
			await press(client, member).run;
		}
		await expect(press(client, JOINER, "gear").run).rejects.toThrow(/already at 70%/);
		expect(wallets.get(JOINER)).toBe(5_000);
	});

	/** Pinned: what the three points cost and what they are worth to a crew. */
	it("costs 5% of the pot for three points, less for fewer, and nothing at the cap", () => {
		expect(gearFor(0.58, 5_000, 4)).toEqual({ bonus: 0.03, price: 1_000 });
		expect(gearFor(0.69, 5_000, 4)).toEqual({ bonus: 0.01, price: 334 });
		expect(gearFor(0.7, 5_000, 4)).toEqual({ bonus: 0, price: 0 });
		expect(gearHold(5_000)).toBe(1_250);

		const averageWin = (ECONOMY.heistPayMin + ECONOMY.heistPayMax) / 2;
		expect(0.03 * averageWin * 20_000).toBeCloseTo(1_020);
	});
});

describe("redrawing a heist message", () => {
	it("runs one draw at a time, and one more for everything that asked meanwhile", async () => {
		let draws = 0;
		let release: () => void = () => undefined;
		const first = redrawOnce("k", async () => {
			draws += 1;
			if (draws === 1) await new Promise<void>((resolve) => (release = resolve));
		});
		const later = Array.from({ length: 10 }, () => redrawOnce("k", () => Promise.resolve(void (draws += 1))));
		await Promise.all(later);
		release();
		await first;

		expect(draws).toBe(2);
	});
});
