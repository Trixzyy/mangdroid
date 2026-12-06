import { DEFAULT_ANTI_NUKE } from "@testify/shared";
import {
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
});
