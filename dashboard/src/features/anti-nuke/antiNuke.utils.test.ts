import { DEFAULT_ANTI_NUKE, type HealthCheck, HEALTH_KEYS } from "@testify/shared";
import {
	healthText,
	incidentCounts,
	incidentStatus,
	lostItems,
	patched,
	planItems,
	trustedIdFrom,
	undoable,
} from "@/features/anti-nuke/antiNuke.utils";
import { i18next } from "@/i18n";

describe("the anti-nuke rules", () => {
	it("applies a patch as the server would, keeping what it does not name", () => {
		const current = {
			...DEFAULT_ANTI_NUKE,
			alertChannelId: "200000000000000001",
			botMissing: [],
			incidents: [],
			alarmUntil: null,
		};
		expect(patched(current, { alertChannelId: null, tier: "strict" })).toEqual({
			...current,
			alertChannelId: null,
			tier: "strict",
		});
		expect(patched(current, { enabled: false }).alertChannelId).toBe("200000000000000001");
	});

	it("reads an id or a mention once, and nothing else", () => {
		expect(trustedIdFrom(" <@100000000000000004> ", [])).toBe("100000000000000004");
		expect(trustedIdFrom("100000000000000004", ["100000000000000004"])).toBeNull();
		expect(trustedIdFrom("rogue", [])).toBeNull();
	});

	it("words an attack, and what undoing it would and would not do", () => {
		const t = i18next.getFixedT("en");
		expect(incidentCounts({ counts: { channel: 2, ban: 5 } }, t)).toEqual(["Bans: 5", "Channels deleted: 2"]);
		expect(incidentStatus({ status: "undone", undoneByName: "kit" }, t)).toBe("Undone by kit");
		expect(incidentStatus({ status: "interrupted", undoneByName: null }, t)).toBe("Cut short by a restart");
		expect(undoable({ status: "interrupted" })).toBe(true);
		expect(undoable({ status: "undoing" })).toBe(false);

		const plan = { unban: 0, roles: ["Mods"], channels: [], webhooks: 2, kicks: 3, pruned: true };
		expect(planItems(plan, t)).toEqual([
			"Make these roles again and give them back: Mods",
			"Delete webhooks they made: 2",
		]);
		expect(lostItems(plan, t)).toHaveLength(3);
		expect(lostItems({ ...plan, roles: [], kicks: 0, pruned: false }, t)).toEqual([]);
	});

	it("words every health check at every level it can reach, naming roles and permissions", () => {
		const t = i18next.getFixedT("en");
		const name = (id: string) => (id === "1" ? "Mods" : "a deleted role");
		const check = (key: HealthCheck["key"], level: HealthCheck["level"], extra: Partial<HealthCheck> = {}) =>
			healthText({ key, level, roleIds: [], permissions: [], hidden: [], ...extra }, t, name);
		const rows: [string, string, RegExp][] = [
			["botRole ok", check("botRole", "ok"), /sits above every staff role/],
			["botRole bad", check("botRole", "bad", { roleIds: ["1", "2"] }), /Mods, a deleted role/],
			["permissions bad", check("botPermissions", "bad", { permissions: ["BanMembers"] }), /missing Ban Members/],
			["permissions ok", check("botPermissions", "ok"), /every permission it needs/],
			["watchdog off", check("watchdog", "warn"), /nothing is watched/],
			["watchdog on", check("watchdog", "ok"), /^Anti-nuke is on/],
			["alerts", check("alerts", "warn"), /only reach the owner/],
			["alerts ok", check("alerts", "ok"), /posted in a channel/],
			["everyone bad", check("everyone", "bad", { permissions: ["Administrator"] }), /@everyone holds Administrator/],
			["everyone ok", check("everyone", "ok"), /no dangerous permission/],
			["staff off", check("staff", "info"), /Staff levels are off/],
			["staff on", check("staff", "ok"), /Staff levels are on/],
			["powerful warn", check("powerfulRoles", "warn", { roleIds: ["1"] }), /still hold.*Mods/],
			["powerful none", check("powerfulRoles", "info"), /No role holds/],
			["powerful some", check("powerfulRoles", "info", { roleIds: ["1"] }), /hold a dangerous permission: Mods/],
			["commands unread", check("commandsHidden", "info"), /could not read/],
			["commands ok", check("commandsHidden", "ok"), /Every staff role can see/],
			[
				"commands hidden",
				check("commandsHidden", "warn", { hidden: [{ roleId: "1", commands: ["ban", "kick"] }] }),
				/Mods cannot see \/ban, \/kick/,
			],
		];
		expect(rows.filter(([, said, expected]) => !expected.test(said)).map(([row]) => row)).toEqual([]);
		expect(new Set(rows.map(([row]) => row.split(" ")[0]))).toHaveProperty("size", 8);
		expect(HEALTH_KEYS).toHaveLength(8);
	});
});
