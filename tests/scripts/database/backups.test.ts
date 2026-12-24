import { countProblems, madeAt, toDelete } from "../../../scripts/database/backups";
import { nightlyLine, withNightly } from "../../../scripts/database/nightly";
import { DAY_MS } from "@config/constants";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const named = (at: number): string =>
	`mangdroid-${new Date(at).toISOString().slice(0, 19).replace(/[:T]/g, "-")}.archive.gz`;
const nightly = (days: number, now = NOW): string[] =>
	Array.from({ length: days }, (_, day) => named(now - day * DAY_MS));

describe("which backups are kept", () => {
	it("keeps every one while there are only a few", () => {
		expect(toDelete(nightly(7), NOW)).toEqual([]);
	});

	it("thins a year of nights to a handful that still reaches back two months", () => {
		const all = nightly(365);
		const gone = new Set(toDelete(all, NOW));
		const kept = all.filter((name) => !gone.has(name));

		expect(kept.slice(0, 7)).toEqual(all.slice(0, 7));
		expect(kept.length).toBeLessThanOrEqual(14);
		expect(NOW - (madeAt(kept.at(-1) ?? "")?.getTime() ?? NOW)).toBeGreaterThan(50 * DAY_MS);
		expect(NOW - (madeAt(kept.at(-1) ?? "")?.getTime() ?? 0)).toBeLessThan(93 * DAY_MS);
	});

	/** Thinning runs every night on what the last night left, which is not the same as thinning a full year once. */
	it("still reaches back when it runs every night", () => {
		let kept: string[] = [];
		for (let day = 120; day >= 0; day -= 1) {
			const now = NOW - day * DAY_MS;
			kept.push(named(now));
			const gone = new Set(toDelete(kept, now));
			kept = kept.filter((name) => !gone.has(name));
		}
		const oldest = Math.min(...kept.map((name) => madeAt(name)?.getTime() ?? NOW));
		expect(NOW - oldest).toBeGreaterThan(50 * DAY_MS);
		expect(kept.length).toBeLessThanOrEqual(14);
	});

	it("keeps one made before a hand edit when another is made after it", () => {
		expect(toDelete([named(NOW), named(NOW - 5 * 60_000), named(NOW - 10 * 60_000)], NOW)).toEqual([]);
	});

	it("deletes nothing just because the machine was off for half a year", () => {
		expect(toDelete(nightly(3, NOW - 180 * DAY_MS), NOW)).toEqual([]);
	});

	it("drops what a restore put aside after a month, and never a file that is not its own", () => {
		const old = "before-restore-2026-10-01-04-30-00.archive.gz";
		expect(toDelete([old, "replaced-2026-12-20-04-30-00.archive.gz", "photos.zip", "backup.log"], NOW)).toEqual([old]);
	});
});

it("says which collection a restore lost, and which came back short", () => {
	expect(countProblems({ economies: 5, cases: 2, afks: 0 }, { economies: 4, afks: 0 })).toEqual([
		"economies has 4 of 5 records",
		"cases is missing",
	]);
});

describe("the nightly line", () => {
	const line = nightlyLine("/home/me/it's 100% mine", "/usr/bin/node", "/usr/bin:/bin");

	it("survives a folder with a space, a quote and a % in its name", () => {
		expect(line).toContain("cd '/home/me/it'\\''s 100\\% mine'");
	});

	it("is there once however often it is installed, beside what was there before", () => {
		const mine = "MAILTO=me\n0 1 * * * something\n";
		const once = withNightly(mine, line);
		expect(withNightly(once, line)).toBe(once);
		expect(once.startsWith(mine)).toBe(true);
		expect(withNightly(once, null)).toBe(mine);
	});
});
