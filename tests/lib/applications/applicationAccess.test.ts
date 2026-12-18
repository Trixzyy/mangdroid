import { type Guild } from "discord.js";
import { type TestifyClient } from "@core/client";
import { findSuspension } from "@database/repositories/staffRequestRepository";
import { reviewerOf } from "@lib/applications/applicationAccess.util";
import { readStaffSettings } from "@lib/staff/staffAccess.util";
import { DEFAULT_REVIEW_LEVELS, type StaffSettings } from "@testify/shared";

jest.mock("@lib/staff/staffAccess.util", () => ({ readStaffSettings: jest.fn() }));
jest.mock("@database/repositories/staffRequestRepository", () => ({ findSuspension: jest.fn() }));

const GUILD = "100000000000000001";
const OWNER = "100000000000000002";
const LEVEL_ROLES = {
	helper: "200000000000000001",
	moderator: "200000000000000002",
	senior: "200000000000000003",
	admin: "200000000000000004",
};

function member(id: string, roleIds: string[], manages = false) {
	return {
		id,
		roles: { cache: new Map(roleIds.map((roleId) => [roleId, {}])) },
		permissions: { has: () => manages },
	};
}

function guildWith(members: ReturnType<typeof member>[]): Guild {
	return {
		id: GUILD,
		ownerId: OWNER,
		members: {
			fetch: jest.fn((id: string) => {
				const found = members.find((candidate) => candidate.id === id);
				return found === undefined ? Promise.reject(new Error("Unknown Member")) : Promise.resolve(found);
			}),
		},
	} as unknown as Guild;
}

function clientWith(owners: string[] = [], off: string[] = []): TestifyClient {
	return { isOwner: (id: string) => owners.includes(id), featuresOff: new Set(off) } as unknown as TestifyClient;
}

const config = { enabled: true, interviews: true, levels: { ...DEFAULT_REVIEW_LEVELS } };

beforeEach(() => {
	jest.mocked(readStaffSettings).mockResolvedValue({
		enabled: true,
		levels: {
			helper: [LEVEL_ROLES.helper],
			moderator: [LEVEL_ROLES.moderator],
			senior: [LEVEL_ROLES.senior],
			admin: [LEVEL_ROLES.admin],
		},
	} as unknown as StaffSettings);
	jest.mocked(findSuspension).mockResolvedValue(null);
});

describe("reviewerOf", () => {
	/** With the defaults, a moderator reads and votes, a senior also interviews, and only an admin decides. */
	it("gives each staff level exactly what the server's levels reach", async () => {
		const people = Object.values(LEVEL_ROLES).map((roleId, index) => member(`30000000000000000${index}`, [roleId]));
		const guild = guildWith(people);

		const access = await Promise.all(
			people.map(async (person) => (await reviewerOf(clientWith(), guild, person.id, config))?.access.can ?? null),
		);

		expect(access).toEqual([
			null,
			{ view: true, vote: true, note: true, interview: false, decide: false },
			{ view: true, vote: true, note: true, interview: true, decide: false },
			{ view: true, vote: true, note: true, interview: true, decide: true },
		]);
	});

	it("lets managers, the server's owner and the bot's owners do everything", async () => {
		const manager = member("300000000000000010", [], true);
		const owner = member(OWNER, []);
		const guild = guildWith([manager, owner]);
		const botOwner = "300000000000000011";

		const results = await Promise.all([
			reviewerOf(clientWith(), guild, manager.id, config),
			reviewerOf(clientWith(), guild, owner.id, config),
			reviewerOf(clientWith([botOwner]), guild, botOwner, config),
		]);

		expect(results.map((result) => result?.access.manager)).toEqual([true, true, true]);
		expect(results[2]?.member).toBeNull();
	});

	/** Access is read on every request, so somebody who loses their level or is suspended loses it at once. */
	it("turns staff away when the staff feature, applications or their standing say no", async () => {
		const moderator = member("300000000000000020", [LEVEL_ROLES.moderator]);
		const guild = guildWith([moderator]);

		const answers = [
			await reviewerOf(clientWith([], ["anti-nuke"]), guild, moderator.id, config),
			await reviewerOf(clientWith(), guild, moderator.id, { ...config, enabled: false }),
			await reviewerOf(clientWith(), guild, "300000000000000099", config),
		];
		jest.mocked(findSuspension).mockResolvedValueOnce({} as Awaited<ReturnType<typeof findSuspension>>);
		answers.push(await reviewerOf(clientWith(), guild, moderator.id, config));
		jest.mocked(readStaffSettings).mockResolvedValueOnce({ enabled: false, levels: {} } as unknown as StaffSettings);
		answers.push(await reviewerOf(clientWith(), guild, moderator.id, config));

		expect(answers).toEqual([null, null, null, null, null]);
	});

	it("keeps interviews from everybody while the server has them off", async () => {
		const manager = member("300000000000000030", [], true);
		const reviewer = await reviewerOf(clientWith(), guildWith([manager]), manager.id, { ...config, interviews: false });

		expect(reviewer?.access.can.interview).toBe(false);
	});
});
