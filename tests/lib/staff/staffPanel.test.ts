import { parseCustomId } from "@core/button";
import { withLevels } from "@lib/staff/staffActions.util";
import { staffPanel } from "@lib/staff/staffPanel.util";
import { DEFAULT_STAFF, type StaffOverview } from "@testify/shared";
import { idsOf, textOf } from "@tests/helpers/containers";

const OWNER = "100000000000000001";
const MODS = "300000000000000002";

const overview: StaffOverview = {
	...DEFAULT_STAFF,
	enabled: true,
	levels: { helper: [], moderator: [MODS], senior: [], admin: [] },
	aboveBot: [MODS],
	stillHolding: [{ roleId: MODS, permissions: ["BanMembers"] }],
	suspended: [],
};

function countComponents(value: unknown): number {
	if (typeof value !== "object" || value === null) return 0;
	const node = value as { components?: unknown[]; accessory?: unknown };
	return (
		1 +
		(node.components ?? []).reduce<number>((sum, child) => sum + countComponents(child), 0) +
		countComponents(node.accessory)
	);
}

describe("the staff levels panel", () => {
	/** Discord refuses a Components V2 message past 40 components, and this panel is close to it with an action picked. */
	it("stays inside Discord's 40 components with every level button showing", () => {
		const message = staffPanel(overview, OWNER, { picked: "ban", note: "Saved." });
		const json = message.components.map((component) => component.toJSON());

		expect(json.reduce((sum, component) => sum + countComponents(component), 0)).toBeLessThanOrEqual(40);
	});

	it("puts the person who opened it last in every control, so nobody else can press it", () => {
		const ids = idsOf(staffPanel(overview, OWNER, { picked: "kick" }));

		expect(ids.length).toBeGreaterThan(5);
		for (const id of ids) expect(parseCustomId(id).args.at(-1)).toBe(OWNER);
	});

	it("warns about a staff role above the bot and one that still holds Ban Members, and pings nobody", () => {
		const message = staffPanel(overview, OWNER);
		const words = textOf(message);

		expect(words).toContain("sit at or above my role");
		expect(words).toContain("still hold Discord's own moderation permissions");
		expect(message.allowedMentions).toEqual({ parse: [] });
	});

	/** A role in two levels would have two answers for what its holders may do. */
	it("moves a role given another level out of the one it held", () => {
		const levels = withLevels(overview.levels, { senior: [MODS] });

		expect(levels.moderator).toEqual([]);
		expect(levels.senior).toEqual([MODS]);
	});
});
