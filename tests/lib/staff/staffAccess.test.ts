import { normaliseStaff, staffActionFor, stillMissing } from "@lib/staff/staffAccess.util";
import { actionsOf, DEFAULT_STAFF, staffLevelOf, type StaffSettings } from "@testify/shared";

const HELPERS = "300000000000000001";
const SENIORS = "300000000000000003";

const settings: StaffSettings = {
	enabled: true,
	levels: { helper: [HELPERS], moderator: [], senior: [SENIORS], admin: [] },
	actions: { ...DEFAULT_STAFF.actions },
	limits: { ...DEFAULT_STAFF.limits },
	requestChannelId: null,
};

describe("who a staff level lets through", () => {
	it("takes the highest level any of a member's roles holds", () => {
		expect(staffLevelOf([HELPERS, SENIORS], settings.levels)).toBe("senior");
		expect(staffLevelOf([HELPERS], settings.levels)).toBe("helper");
		expect(staffLevelOf(["300000000000000099"], settings.levels)).toBeNull();
	});

	it("lists what a level may do by default, each level adding to the one below", () => {
		expect(actionsOf("helper", settings.actions)).toEqual(["warn", "timeout", "cases"]);
		expect(actionsOf("senior", settings.actions)).toContain("ban");
		expect(actionsOf("senior", settings.actions)).not.toContain("roles");
	});

	it("stands in for the permission a command's action covers, and only for that one", () => {
		const ban = staffActionFor("ban");
		expect(stillMissing(settings, [SENIORS], ban, ["BanMembers"])).toEqual([]);
		expect(stillMissing(settings, [HELPERS], ban, ["BanMembers"])).toEqual(["BanMembers"]);
		// `/warn punishments` asks Manage Server on top of what `/warn` asks, which no level stands in for.
		expect(
			stillMissing(settings, [HELPERS], staffActionFor("warn", "punishments"), ["ModerateMembers", "ManageGuild"]),
		).toEqual(["ManageGuild"]);
	});

	/** Off is off: a server that never turned staff levels on keeps Discord's own permissions as the only gate. */
	it("lets nobody through while staff levels are off, or for a command no action covers", () => {
		expect(stillMissing({ ...settings, enabled: false }, [SENIORS], "ban", ["BanMembers"])).toEqual(["BanMembers"]);
		expect(staffActionFor("modmail", "close")).toBe("purge");
		expect(staffActionFor("modmail", "setup")).toBeNull();
		expect(staffActionFor("announce")).toBeNull();
		expect(stillMissing(settings, [SENIORS], null, ["ManageGuild"])).toEqual(["ManageGuild"]);
	});

	it("reads a record missing a level or holding an unknown level as the default", () => {
		const read = normaliseStaff({
			enabled: true,
			levels: { senior: [SENIORS] },
			actions: { ban: "moderator", kick: "owner" as never },
		});

		expect(read.levels.helper).toEqual([]);
		expect(read.actions.ban).toBe("moderator");
		expect(read.actions.kick).toBe("moderator");
		expect(normaliseStaff(null)).toEqual(DEFAULT_STAFF);
	});
});
