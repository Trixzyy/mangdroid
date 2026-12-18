import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildEmoji, indexFrame, tilePalette } from "../../scripts/build-emoji";
import { duplicateNames, EMOJI_DIST, fileProblems, imageHeader } from "../../scripts/emojiFiles";

describe("emoji files", () => {
	it("reads a PNG's and a GIF's size from its header", () => {
		expect(imageHeader(readFileSync(join(EMOJI_DIST, "md_check.png")))).toEqual({
			kind: "png",
			width: 128,
			height: 128,
		});
		expect(imageHeader(readFileSync(join(EMOJI_DIST, "md_star_anim.gif")))).toEqual({
			kind: "gif",
			width: 128,
			height: 128,
		});
		expect(imageHeader(new Uint8Array([1, 2, 3]))).toBeNull();
	});

	it("refuses an oversized, misnamed or mistyped file", () => {
		const big = Buffer.alloc(300 * 1024);
		readFileSync(join(EMOJI_DIST, "md_check.png")).copy(big);
		big.writeUInt32BE(256, 16);
		expect(fileProblems("md_big", false, big)).toEqual([
			"md_big: 307200 bytes is over Discord's 262144",
			"md_big: 256×128 is bigger than 128×128",
		]);
		expect(fileProblems("check", false, readFileSync(join(EMOJI_DIST, "md_check.png")))).toEqual([
			"check: every icon's name starts with md_",
		]);
		expect(duplicateNames(["md_a", "md_b", "md_a"])).toEqual(["md_a"]);
	});

	/** A GIF frame is one tile colour mixed with white, so its first frame matches the still PNG. */
	it("keeps the tile colour exact in an animation's palette", () => {
		const palette = tilePalette("#FF9F1C");
		expect(palette[1]).toEqual([255, 159, 28]);
		expect(palette.at(-1)).toEqual([255, 255, 255]);
		const frame = indexFrame(new Uint8Array([255, 159, 28, 255, 0, 0, 0, 10]), "#FF9F1C");
		expect([...frame]).toEqual([1, 0]);
	});

	it("builds the committed set again exactly", () => {
		const built = buildEmoji({ write: false });
		for (const file of built.files)
			expect(Buffer.compare(file.bytes, readFileSync(join(EMOJI_DIST, file.name)))).toBe(0);
	});
});
