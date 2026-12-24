import { type CollectionSnapshot, compare, type Snapshot, twoBots } from "../../../scripts/database/compare";

const NOW = 1_000_000_000;

function collection(records: Record<string, string>, more: Partial<CollectionSnapshot> = {}): CollectionSnapshot {
	return {
		records: new Map(Object.entries(records).map(([id, hash]) => [id, { hash, expiresAt: null }])),
		indexes: new Map([["guildId_1", "unique"]]),
		options: "{}",
		...more,
	};
}

const only = (one: CollectionSnapshot): Snapshot => new Map([["economies", one]]);
const run = (before: CollectionSnapshot, copy: CollectionSnapshot, after = before) =>
	compare(only(before), only(copy), only(after), NOW);

describe("whether a copy is the original", () => {
	it("says so when every record, index and option is the same", () => {
		expect(run(collection({ a: "1", b: "2" }), collection({ a: "1", b: "2" }))).toMatchObject({
			matches: true,
			changed: 0,
		});
	});

	it("notices a record that is missing and one that is not the same", () => {
		const { matches, collections } = run(collection({ a: "1", b: "2" }), collection({ a: "9" }));
		expect(matches).toBe(false);
		expect(collections[0]).toMatchObject({ missing: 1, different: 1 });
	});

	it("notices an index that is gone or built another way, and other options", () => {
		const whole = collection({ a: "1" });
		for (const broken of [{ indexes: new Map() }, { indexes: new Map([["guildId_1", "plain"]]) }, { options: "x" }]) {
			expect(run(whole, collection({ a: "1" }, broken)).matches).toBe(false);
		}
	});

	it("notices a whole collection that is missing, even an empty one", () => {
		const whole = only(collection({}));
		expect(compare(whole, new Map(), whole, NOW).matches).toBe(false);
	});

	/** With the bot running that is expected; with it stopped it is another copy of the bot. */
	it("counts what was written while the copy was made, without calling the copy wrong", () => {
		const during = run(collection({ a: "1", b: "1" }), collection({ a: "1", b: "1" }), collection({ a: "2", c: "1" }));
		expect(during).toMatchObject({ matches: true, changed: 3 });
	});

	it("does not mind a record that expired on one side", () => {
		const expiring = collection({});
		expiring.records.set("a", { hash: "1", expiresAt: NOW });
		expect(run(expiring, collection({}))).toMatchObject({ matches: true, changed: 0 });
		expect(run(expiring, collection({})).collections[0]?.expired).toBe(1);
	});

	it("does mind when the record had longer to live", () => {
		const kept = collection({});
		kept.records.set("a", { hash: "1", expiresAt: NOW + 60 * 60_000 });
		expect(run(kept, collection({})).matches).toBe(false);
	});
});

it("knows two bots by their heartbeats, and allows one bot a few restarts", () => {
	expect(twoBots(12)).toBe(false);
	expect(twoBots(16)).toBe(false);
	expect(twoBots(24)).toBe(true);
});
