import { type PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { permissionCount, permissionSections } from "@lib/info/permissionText.util";

const of = (...flags: (keyof typeof PermissionFlagsBits)[]): PermissionsBitField => new PermissionsBitField(flags);
const drawn = (permissions: PermissionsBitField, missing = true): Record<string, string> =>
	Object.fromEntries(permissionSections(permissions, { missing }).map(({ title, lines }) => [title, lines.join("\n")]));

describe("permission sections", () => {
	it("says an administrator can do everything rather than listing it", () => {
		expect(permissionCount(of("Administrator"))).toContain("everything");
		expect(permissionSections(of("Administrator"), { missing: true })).toEqual([]);
	});

	it("puts what is held and what is not under what it is about, held first", () => {
		const { Moderating = "", Voice = "" } = drawn(of("BanMembers", "Speak"));
		expect(Moderating.indexOf("Ban members")).toBeLessThan(Moderating.indexOf("Kick members"));
		expect(Moderating.split("\n\n")).toHaveLength(2);
		expect(Voice).toContain("`Speak`");
	});

	it("leaves out what is missing when only what a role allows is asked for", () => {
		const sections = drawn(of("BanMembers"), false);
		expect(sections.Moderating).toContain("`Ban members`");
		expect(sections.Moderating).not.toContain("Kick");
		expect(sections.Voice).toBe("");
	});

	/** A permission in no group would vanish from the card without anybody noticing. */
	it("shows every permission Discord has exactly once", () => {
		const names =
			Object.values(drawn(of()))
				.join(" ")
				.match(/`[^`]+`/g) ?? [];
		expect(new Set(names).size).toBe(names.length);
		expect(permissionCount(of())).toBe(`**0** of ${String(names.length)} permissions`);
	});
});
