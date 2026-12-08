import { randomBytes } from "node:crypto";
import { type TextChannel } from "discord.js";
import { listTranscripts, saveTranscript } from "@database/repositories/ticketTranscriptRepository";
import {
	attachmentLinks,
	copyImages,
	fetchTranscriptImage,
	hostTranscript,
	imageType,
	MEDIA_PLACEHOLDER,
	mayReadTranscript,
	newTranscriptToken,
	pageFor,
	readTranscriptList,
	TOKEN_PATTERN,
	transcriptTokenHash,
} from "@lib/tickets/transcript.util";
import { TRANSCRIPT_LIMITS } from "@testify/shared";

jest.mock("@database/repositories/ticketTranscriptRepository", () => ({
	saveTranscript: jest.fn(() => Promise.resolve()),
	listTranscripts: jest.fn(),
}));

const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
	"base64",
);
const LINK_A = "https://cdn.discordapp.com/attachments/1/2/a.png?ex=1&amp;is=2";
const LINK_B = "https://media.discordapp.net/attachments/1/3/b.png";
const AVATAR = "https://cdn.discordapp.com/avatars/1/x.png";
const channel = {} as TextChannel;

beforeEach(() => jest.clearAllMocks());

describe("the transcript token", () => {
	it("is 128 random bits, never the same twice, and stored only as its digest", () => {
		const one = newTranscriptToken();
		const two = newTranscriptToken();
		expect(one).toMatch(TOKEN_PATTERN);
		expect(Buffer.from(one, "base64url")).toHaveLength(16);
		expect(one).not.toBe(two);
		expect(transcriptTokenHash(one)).toMatch(/^[0-9a-f]{64}$/);
		expect(transcriptTokenHash(one)).not.toContain(one);
	});
});

describe("attachmentLinks", () => {
	it("finds each attachment once and leaves avatars on Discord", () => {
		const html = `<img src="${LINK_A}"><img src="${LINK_A}"><a href="${LINK_B}"></a><img src="${AVATAR}">`;
		expect(attachmentLinks(html)).toEqual([LINK_A, LINK_B]);
	});
});

describe("imageType", () => {
	it("names a picture by its header and refuses anything else", () => {
		expect(imageType(PNG)).toBe("image/png");
		expect(imageType(Buffer.from("<script>alert(1)</script>"))).toBeNull();
	});
});

describe("fetchTranscriptImage", () => {
	it("asks nothing of a host other than Discord's CDN, or over plain http", async () => {
		const fetchSpy = jest.spyOn(globalThis, "fetch");
		await expect(fetchTranscriptImage("https://example.com/attachments/a.png")).resolves.toBeNull();
		await expect(fetchTranscriptImage("http://cdn.discordapp.com/attachments/a.png")).resolves.toBeNull();
		await expect(fetchTranscriptImage("not a url")).resolves.toBeNull();
		expect(fetchSpy).not.toHaveBeenCalled();
		fetchSpy.mockRestore();
	});

	it("refuses a body that says it is larger than the cap, without following redirects", async () => {
		const fetchSpy = jest
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(
				new Response("x", { headers: { "content-length": String(TRANSCRIPT_LIMITS.imageBytes + 1) } }),
			);
		await expect(fetchTranscriptImage(LINK_B)).resolves.toBeNull();
		expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({ redirect: "error" });
		fetchSpy.mockRestore();
	});

	it("answers with the bytes of a picture that fits", async () => {
		const fetchSpy = jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response(PNG));
		await expect(fetchTranscriptImage(LINK_B)).resolves.toEqual(PNG);
		fetchSpy.mockRestore();
	});
});

describe("copyImages", () => {
	it("points the page at its copies, decoding &amp; before it asks, and keeps a link it could not copy", async () => {
		const asked: string[] = [];
		const html = `<img src="${LINK_A}"><img src="${LINK_B}">`;
		const { html: page, images } = await copyImages(html, (url) => {
			asked.push(url);
			return Promise.resolve(url === LINK_B ? Buffer.from("not a picture") : PNG);
		});

		expect(asked[0]).toBe("https://cdn.discordapp.com/attachments/1/2/a.png?ex=1&is=2");
		expect(images).toEqual([{ index: 0, contentType: "image/png", data: PNG }]);
		expect(page).toBe(`<img src="${MEDIA_PLACEHOLDER}0"><img src="${LINK_B}">`);
	});

	it("stops copying at the total cap and at the count cap", async () => {
		const big = Buffer.concat([PNG, Buffer.alloc(TRANSCRIPT_LIMITS.totalImageBytes - PNG.length)]);
		const two = await copyImages(`<img src="${LINK_A}"><img src="${LINK_B}">`, () => Promise.resolve(big));
		expect(two.images).toHaveLength(1);

		const many = Array.from(
			{ length: TRANSCRIPT_LIMITS.images + 5 },
			(_, i) => `<img src="https://cdn.discordapp.com/attachments/1/${String(i)}/p.png">`,
		).join("");
		const fetchImage = jest.fn(() => Promise.resolve(PNG));
		const result = await copyImages(many, fetchImage);
		expect(fetchImage).toHaveBeenCalledTimes(TRANSCRIPT_LIMITS.images);
		expect(result.images).toHaveLength(TRANSCRIPT_LIMITS.images);
	});
});

describe("hostTranscript", () => {
	const record = {
		guildId: "900000000000000001",
		ticketId: "0007",
		ownerId: "100000000000000001",
		ownerName: "sam",
		memberIds: [],
		roleIds: [],
		handlerRoleId: "300000000000000003",
		closedById: "100000000000000002",
		closedByName: "alex",
	};

	it("stores the page gzipped with its digest and expiry, and hands back a token that matches it", async () => {
		const now = new Date("2026-12-06T00:00:00Z");
		const token = await hostTranscript(
			{ channel, settings: { copyImages: true, keepDays: 30 }, record, now },
			() => Promise.resolve(`<p>hi</p><img src="${LINK_B}">`),
			() => Promise.resolve(PNG),
		);

		expect(token).toMatch(TOKEN_PATTERN);
		const [stored, images] = jest.mocked(saveTranscript).mock.calls[0] ?? [];
		expect(stored).toMatchObject({
			...record,
			tokenHash: transcriptTokenHash(token ?? ""),
			imagesKept: 1,
			closedAt: now,
			expiresAt: new Date("2027-01-05T00:00:00Z"),
		});
		expect(JSON.stringify(stored)).not.toContain(token);
		expect(images).toHaveLength(1);
		expect(pageFor({ page: stored?.page ?? Buffer.alloc(0) }, "/t/abc/m/")).toBe('<p>hi</p><img src="/t/abc/m/0">');
	});

	it("copies nothing when the server keeps no images", async () => {
		const fetchImage = jest.fn(() => Promise.resolve(PNG));
		await hostTranscript(
			{ channel, settings: { copyImages: false, keepDays: 30 }, record },
			() => Promise.resolve(`<img src="${LINK_B}">`),
			fetchImage,
		);
		expect(fetchImage).not.toHaveBeenCalled();
		expect(jest.mocked(saveTranscript).mock.calls[0]?.[1]).toEqual([]);
	});

	/** A page past the cap is refused whole rather than cut short, so the ticket falls back to the file. */
	it("stores nothing and answers null for a page too large to keep", async () => {
		const noise = randomBytes(TRANSCRIPT_LIMITS.pageBytes).toString("base64");
		const token = await hostTranscript({ channel, settings: { copyImages: false, keepDays: 30 }, record }, () =>
			Promise.resolve(noise),
		);
		expect(token).toBeNull();
		expect(saveTranscript).not.toHaveBeenCalled();
	});
});

describe("mayReadTranscript", () => {
	const transcript = {
		ownerId: "1",
		memberIds: ["2"],
		roleIds: ["r-added"],
		handlerRoleId: "r-staff-then",
	};
	const reader = (userId: string, roles: string[] = [], managesServer = false) => ({
		userId,
		managesServer,
		roleIds: new Set(roles),
	});
	const closed = { openerCanView: false, membersCanView: false };
	const open = { openerCanView: true, membersCanView: true };

	it("lets exactly the right people in", () => {
		const cases: [string, boolean, boolean][] = [
			["signed out", mayReadTranscript(transcript, open, null, "r-staff"), false],
			["manager", mayReadTranscript(transcript, closed, reader("9", [], true), null), true],
			["staff then", mayReadTranscript(transcript, closed, reader("9", ["r-staff-then"]), "r-staff"), true],
			["staff now", mayReadTranscript(transcript, closed, reader("9", ["r-staff"]), "r-staff"), true],
			["opener, allowed", mayReadTranscript(transcript, { ...closed, openerCanView: true }, reader("1"), null), true],
			["opener, not allowed", mayReadTranscript(transcript, closed, reader("1"), null), false],
			[
				"added member, allowed",
				mayReadTranscript(transcript, { ...closed, membersCanView: true }, reader("2"), null),
				true,
			],
			["added member, not allowed", mayReadTranscript(transcript, closed, reader("2"), null), false],
			[
				"added role, allowed",
				mayReadTranscript(transcript, { ...closed, membersCanView: true }, reader("8", ["r-added"]), null),
				true,
			],
			[
				"opener when only members may",
				mayReadTranscript(transcript, { ...closed, membersCanView: true }, reader("1"), null),
				false,
			],
			["stranger", mayReadTranscript(transcript, open, reader("7"), "r-staff"), false],
		];
		const wrong = cases.filter(([, got, want]) => got !== want).map(([name]) => name);
		expect(wrong).toEqual([]);
	});
});

describe("readTranscriptList", () => {
	it("answers in the shape the dashboard reads, with a page count", async () => {
		const closedAt = new Date("2026-12-01T00:00:00Z");
		jest.mocked(listTranscripts).mockResolvedValue({
			rows: [
				{
					_id: { toString: () => "a".repeat(24) },
					ticketId: "0007",
					ownerId: "1",
					ownerName: "sam",
					closedById: "2",
					closedByName: "alex",
					closedAt,
					expiresAt: closedAt,
					bytes: 10,
					imagesKept: 0,
				},
			],
			total: TRANSCRIPT_LIMITS.perPage + 1,
		} as never);

		const list = await readTranscriptList("g", undefined, 1);
		expect(list.pages).toBe(2);
		expect(list.transcripts[0]).toMatchObject({ id: "a".repeat(24), closedAt: closedAt.toISOString() });
	});
});
