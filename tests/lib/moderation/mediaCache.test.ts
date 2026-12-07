import { type HeldMessage, MediaCache } from "@lib/moderation/mediaCache.util";

function held(guildId: string, bytes: number, overrides: Partial<HeldMessage> = {}): HeldMessage {
	return {
		guildId,
		authorId: "u1",
		adultOnly: false,
		files: [{ attachmentId: "a1", name: "a.png", data: Buffer.alloc(bytes), spoiler: false }],
		expiresAt: 1_000,
		...overrides,
	};
}

describe("the media cache", () => {
	it("hands a message's files back once, then forgets them", () => {
		const cache = new MediaCache(100, 100, () => 0);
		cache.hold("m1", held("g1", 10));

		expect(cache.take("m1")?.files).toHaveLength(1);
		expect(cache.take("m1")).toBeNull();
		expect(cache.bytes).toBe(0);
	});

	/** A copy past the time its server chose is gone, not merely unlisted. */
	it("drops a copy once its time is up", () => {
		let now = 0;
		const cache = new MediaCache(100, 100, () => now);
		cache.hold("m1", held("g1", 10, { expiresAt: 50 }));
		now = 50;

		expect(cache.take("m1")).toBeNull();
		expect(cache.bytes).toBe(0);
	});

	it("makes room in a full server by dropping that server's oldest copies, and nobody else's", () => {
		const cache = new MediaCache(100, 30, () => 0);
		cache.hold("other", held("g2", 20));
		cache.hold("old", held("g1", 20));
		cache.hold("new", held("g1", 20));

		expect(cache.take("old")).toBeNull();
		expect(cache.take("other")).not.toBeNull();
		expect(cache.take("new")).not.toBeNull();
	});

	it("drops the oldest copies anywhere when the bot's whole limit is reached", () => {
		const cache = new MediaCache(40, 40, () => 0);
		cache.hold("a", held("g1", 20));
		cache.hold("b", held("g2", 20));
		cache.hold("c", held("g3", 20));

		expect(cache.take("a")).toBeNull();
		expect(cache.bytes).toBe(40);
	});

	it("refuses what could never fit, and holds nothing for an empty list or a closed cache", () => {
		const cache = new MediaCache(100, 30, () => 0);

		expect(cache.hold("big", held("g1", 31))).toBe(false);
		expect(cache.hold("none", held("g1", 0, { files: [] }))).toBe(false);
		expect(new MediaCache(0, 30).open).toBe(false);
		expect(cache.open).toBe(true);
	});

	/** An edit that removes one of two pictures re-posts that one and keeps the other for later. */
	it("takes only the files an edit removed", () => {
		const cache = new MediaCache(100, 100, () => 0);
		cache.hold(
			"m1",
			held("g1", 0, {
				files: [
					{ attachmentId: "a1", name: "a.png", data: Buffer.alloc(5), spoiler: false },
					{ attachmentId: "a2", name: "b.png", data: Buffer.alloc(7), spoiler: false },
				],
			}),
		);

		expect(cache.take("m1", ["a1"])?.files.map((file) => file.name)).toEqual(["a.png"]);
		expect(cache.bytes).toBe(7);
		expect(cache.take("m1", ["zz"])).toBeNull();
		expect(cache.take("m1", ["a2"])?.files.map((file) => file.name)).toEqual(["b.png"]);
		expect(cache.bytes).toBe(0);
	});

	/** Delete my data reaches what is held in memory too. */
	it("forgets one person's copies, or one server's, at once", () => {
		const cache = new MediaCache(100, 100, () => 0);
		cache.hold("m1", held("g1", 5, { authorId: "u1" }));
		cache.hold("m2", held("g1", 5, { authorId: "u2" }));
		cache.hold("m3", held("g2", 5, { authorId: "u2" }));

		cache.forgetUser("u1");
		expect(cache.take("m1")).toBeNull();
		cache.forgetGuild("g2");
		expect(cache.take("m3")).toBeNull();
		expect(cache.take("m2")).not.toBeNull();

		cache.hold("m4", held("g1", 5));
		cache.clear();
		expect(cache.bytes).toBe(0);
	});
});
