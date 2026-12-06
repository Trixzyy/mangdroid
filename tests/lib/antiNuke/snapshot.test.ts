import { Collection, type Guild } from "discord.js";
import { interruptCutShort, saveSnapshot } from "@database/repositories/antiNukeIncidentRepository";
import { getAntiNukeSettings } from "@database/repositories/antiNukeRepository";
import { reportCutShort } from "@lib/antiNuke/antiNukeActions.util";
import { snapshotOf, takeAntiNukeSnapshots } from "@lib/antiNuke/snapshot.util";
import { DEFAULT_ANTI_NUKE } from "@testify/shared";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/antiNukeRepository", () => ({ getAntiNukeSettings: jest.fn() }));
jest.mock("@database/repositories/antiNukeIncidentRepository", () => ({
	saveSnapshot: jest.fn(() => Promise.resolve(true)),
	interruptCutShort: jest.fn(() => Promise.resolve([])),
}));

const GUILD = "900000000000000001";

function guildWith(memberCount: number) {
	const role = (id: string, managed: boolean, members: string[]) => ({
		id,
		managed,
		members: new Collection(members.map((member) => [member, {}])),
	});
	const channel = (id: string, thread: boolean) => ({ id, rawPosition: 2, parentId: null, isThread: () => thread });
	return {
		id: GUILD,
		memberCount,
		roles: {
			cache: new Collection([
				[GUILD, role(GUILD, false, ["1", "2"])],
				["301", role("301", false, ["1"])],
				["302", role("302", true, ["9"])],
			]),
		},
		channels: {
			cache: new Collection([
				["401", channel("401", false)],
				["402", channel("402", true)],
			]),
		},
		members: { fetch: jest.fn(() => Promise.resolve()) },
	};
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getAntiNukeSettings).mockResolvedValue(DEFAULT_ANTI_NUKE);
});

describe("snapshotOf", () => {
	it("notes who holds each role a member can hold and where each channel sits, leaving out threads", () => {
		expect(snapshotOf(guildWith(5) as unknown as Guild)).toEqual({
			holders: [{ roleId: "301", memberIds: ["1"] }],
			channels: [{ channelId: "401", position: 2, parentId: null }],
		});
	});
});

describe("takeAntiNukeSnapshots", () => {
	/** Fetching every member of a big server each hour would cost Discord far more than the cache already knows. */
	it("fetches a small server whole, reads a big one from the cache, and skips one that switched anti-nuke off", async () => {
		const small = guildWith(5);
		const big = { ...guildWith(50_000), id: "900000000000000002" };
		const off = { ...guildWith(5), id: "900000000000000003" };
		jest
			.mocked(getAntiNukeSettings)
			.mockImplementation((id) => Promise.resolve({ ...DEFAULT_ANTI_NUKE, enabled: id !== off.id } as never));
		const client = createMockClient({
			guilds: {
				cache: new Collection([
					[small.id, small],
					[big.id, big],
					[off.id, off],
				]),
			},
		} as never);

		await takeAntiNukeSnapshots(client);

		expect(small.members.fetch).toHaveBeenCalled();
		expect(big.members.fetch).not.toHaveBeenCalled();
		expect(saveSnapshot).toHaveBeenCalledTimes(2);
	});
});

describe("reportCutShort", () => {
	it("tells each server whose response a restart cut short, with the way to undo it", async () => {
		const send = jest.fn(() => Promise.resolve());
		const guild = {
			id: GUILD,
			channels: { fetch: jest.fn(() => Promise.resolve({ isSendable: () => true, send })) },
			fetchOwner: jest.fn(() => Promise.resolve(null)),
		};
		jest.mocked(getAntiNukeSettings).mockResolvedValue({ ...DEFAULT_ANTI_NUKE, alertChannelId: "200000000000000001" });
		jest.mocked(interruptCutShort).mockResolvedValue([
			{ id: "c".repeat(24), guildId: GUILD, executorId: "5", executorName: "rogue", detail: "banned a member" },
			{ id: "d".repeat(24), guildId: "900000000000000009", executorId: "5", executorName: "rogue", detail: "x" },
		] as never);
		const client = createMockClient({ guilds: { cache: new Collection([[GUILD, guild]]) } } as never);

		await reportCutShort(client);

		expect(send).toHaveBeenCalledTimes(1);
		const sent = JSON.stringify(send.mock.calls[0]);
		expect(sent).toContain("cut short");
		expect(sent).toContain(`antiundo:plan:${GUILD}:${"c".repeat(24)}`);
	});
});
