import { createCanvas } from "@napi-rs/canvas";
import { asBuffer, checkImage, sniffImage } from "@lib/applications/applicationImages.util";

function png(width = 4, height = 3): Buffer {
	const canvas = createCanvas(width, height);
	const context = canvas.getContext("2d");
	context.fillStyle = "#c0392b";
	context.fillRect(0, 0, width, height);
	return canvas.toBuffer("image/png");
}

describe("checkImage", () => {
	/** Each row is a file somebody could upload as a "picture"; only a real one of the declared type is kept. */
	it("refuses anything that is not a real picture of the type it claims", async () => {
		const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
		const html = Buffer.from("<html><body>hi</body></html>");
		const truncated = png().subarray(0, 20);

		expect(
			await Promise.all([
				checkImage("image/svg+xml", svg),
				checkImage("image/png", svg),
				checkImage("text/html", html),
				checkImage("image/jpeg", png()),
				checkImage("image/png", Buffer.alloc(0)),
				checkImage("image/png", truncated),
				checkImage("image/png", png(5_000, 1)),
			]),
		).toEqual(["type", "content", "type", "content", "size", "content", "dimensions"]);
	});

	/** Anything after the picture's own end, such as an appended archive, is dropped by drawing it again. */
	it("keeps only the bot's own drawing of the picture", async () => {
		const original = png();
		const smuggled = Buffer.concat([original, Buffer.from("PK\u0003\u0004 hidden archive")]);
		const checked = await checkImage("image/png; charset=binary", smuggled);

		if (typeof checked === "string") throw new Error(`refused: ${checked}`);
		expect(checked).toMatchObject({ contentType: "image/png", width: 4, height: 3 });
		expect(checked.data.includes(Buffer.from("hidden archive"))).toBe(false);
		expect(sniffImage(checked.data)).toBe("image/png");
		expect(checked.sha256).toMatch(/^[a-f\d]{64}$/);
	});
});

describe("asBuffer", () => {
	it("reads a stored binary whichever shape the driver hands back", () => {
		const bytes = Buffer.from([1, 2, 3]);

		expect([
			asBuffer(bytes),
			asBuffer(new Uint8Array([1, 2, 3])),
			asBuffer({ buffer: new Uint8Array([1, 2, 3]) }),
			asBuffer(null),
		]).toEqual([bytes, bytes, bytes, Buffer.alloc(0)]);
	});
});
