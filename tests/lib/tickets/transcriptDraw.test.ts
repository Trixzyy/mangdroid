import { type AttachmentBuilder, Collection, type Embed, type TextChannel } from "discord.js";
import { drawFile, drawPage, tameMarkup } from "@lib/tickets/transcriptDraw.util";

const DISCORD_LIMIT = 2_000;
const NITRO_LIMIT = 4_000;

interface FakeMessage {
	id: string;
	content: string;
}

function message(index: number, content: string, displayName: string): FakeMessage {
	const author = {
		id: "100000000000000001",
		username: "sam",
		displayName,
		bot: false,
		displayAvatarURL: () => "https://cdn.discordapp.com/embed/avatars/0.png",
	};
	return {
		id: String(index),
		content,
		author,
		member: null,
		attachments: new Collection(),
		reactions: { cache: new Collection() },
		mentions: { everyone: false },
		messageSnapshots: new Collection(),
		embeds: [],
		components: [],
		createdAt: new Date(index * 1_000),
		type: 0,
		system: false,
	} as unknown as FakeMessage;
}

/** Newest first and a hundred at a time, as Discord answers. */
function channelOf(contents: string[], displayName = "Sam"): TextChannel {
	const newestFirst = contents.map((content, index) => message(index + 1, content, displayName)).reverse();
	return {
		name: "ticket-7",
		guild: { name: "Test Server", iconURL: () => null },
		client: {},
		isTextBased: () => true,
		isDMBased: () => false,
		isThread: () => false,
		isVoiceBased: () => false,
		messages: {
			fetch: jest.fn(({ limit, before }: { limit: number; before?: string }) => {
				const rest = before === undefined ? newestFirst : newestFirst.filter((one) => Number(one.id) < Number(before));
				return Promise.resolve(new Collection(rest.slice(0, limit).map((one) => [one.id, one])));
			}),
		},
	} as unknown as TextChannel;
}

const textOf = (file: AttachmentBuilder): string => (file.attachment as Buffer).toString("utf8");

const run = (piece: string, length: number): string => piece.repeat(length).slice(0, length);

describe("drawing a transcript", () => {
	it("draws every message once, oldest first, past Discord's page of a hundred", async () => {
		const page = await drawPage(channelOf(Array.from({ length: 150 }, (_, index) => `number-${String(index)}.`)));

		const drawn = [...page.matchAll(/number-(\d+)\./g)].map((match) => Number(match[1]));
		expect(drawn).toEqual(Array.from({ length: 150 }, (_, index) => index));
	});

	it("keeps the words and files of a message forwarded into the ticket", async () => {
		const channel = channelOf([""]);
		const [forwarded] = [...(await channel.messages.fetch({ limit: 1 })).values()];
		const file = { url: "https://cdn.discordapp.com/attachments/1/2/proof.zip", name: "proof.zip", size: 1 };
		Object.assign(forwarded!, {
			messageSnapshots: new Collection([
				[
					"9",
					{
						content: "Pay me or else",
						attachments: new Collection([["2", file]]),
						embeds: [],
						components: [],
						stickers: new Collection(),
					},
				],
			]),
		});

		const page = await drawPage(channel);

		expect(page).toContain("Pay me or else");
		expect(page).toContain("proof.zip");
	});

	it("keeps ordinary formatting", async () => {
		const page = await drawPage(channelOf(["**loud** and `code`"]));

		expect(page).toMatch(/<strong[^>]*>(<!--[^>]*-->)*loud</);
		expect(page).toMatch(/<code[^>]*>(<!--[^>]*-->)*code</);
		expect(page).not.toContain("cdn.jsdelivr.net/npm");
	});

	it("draws headings and small print, in a message and in an embed, and ends each with its line", async () => {
		const channel = channelOf(["# Big\nplain\n-# small", "", "> ### Quoted\n> under"]);
		const second = [...(await channel.messages.fetch({ limit: 3 })).values()][1]!;
		const embed = { description: "## Your **ticket**\nTell us more", fields: [{ name: "Field", value: "### Inner" }] };
		Object.assign(second, { embeds: [embed as unknown as Embed] });

		for (const html of [await drawPage(channel), textOf(await drawFile(channel, "ticket-7"))]) {
			const page = html.replace(/<!--[^>]*-->/g, "");
			expect(page).toMatch(/<h1 [^>]*>Big<\/h1>plain<br[^>]*><div [^>]*>small<\/div>/);
			expect(page).toMatch(/<h2 [^>]*>Your .*ticket.*<\/h2>Tell us more/);
			expect(page).toMatch(/<h3 [^>]*>Inner<\/h3>/);
			expect(page).toMatch(/<h3 [^>]*>Quoted<\/h3>under/);
			expect(page).not.toMatch(/>-?#{1,3} /);
		}
	});

	it("leaves hashes in code, escaped, mid-line or without a space as they were typed", async () => {
		const typed = ["```\n## fenced\n```", "`\n## ticked`", String.raw`\## escaped`, "a ## b", "##tag", "\uE002forged"];

		const page = textOf(await drawFile(channelOf(typed), "ticket-7"));

		expect(page).not.toMatch(/<h[1-3]/);
		expect(page).toContain("## fenced");
		expect(page).toContain("## ticked");
		expect(page).toContain("## escaped");
		expect(page).not.toMatch(/[\uE001-\uE004]/);
	});

	/** Twenty of these held every server up for seconds, and a member can post hundreds in their own ticket. */
	it.each([
		["ticks and then blank lines", run("`", 1_000) + run("\n", 999) + "a"],
		["code fences and then blank lines", run("```", 1_000) + run("\n", 999) + "a"],
		["stars", run("*", DISCORD_LIMIT)],
		["short lines", run("a\n", DISCORD_LIMIT)],
		["words in italics", run("*a* ", DISCORD_LIMIT)],
	])("is not held up by a ticket full of %s", async (_name, content) => {
		await drawFile(channelOf(["warm up"]), "ticket-7");

		const start = performance.now();
		await drawFile(channelOf(Array.from({ length: 20 }, () => content)), "ticket-7");
		expect(performance.now() - start).toBeLessThan(5_000);
	});

	/** Turning the page into plain HTML takes seconds for one message of short lines, all of it on the bot's own thread. */
	/** The library turns `<scheme:/…>` into a live link, so a member could leave script for staff to click. */
	it("keeps no script link somebody typed, in the page or in the file", async () => {
		jest.spyOn(console, "error").mockImplementation(() => undefined);
		const typed = channelOf(["logs <javascript://%0Aalert(1)> and <https://discord.com/terms>"]);

		for (const html of [await drawPage(typed), textOf(await drawFile(typed, "ticket-7"))]) {
			expect(html).not.toMatch(/(?:href|url|src)="\s*javascript:/i);
			expect(html).toContain('href="https://discord.com/terms"');
		}
	});

	it("goes on answering while the hosted page is finished, and gives up on one that takes too long", async () => {
		let longest = 0;
		let last = performance.now();
		const heartbeat = setInterval(() => {
			longest = Math.max(longest, performance.now() - last);
			last = performance.now();
		}, 10);
		const content = run("a\n", DISCORD_LIMIT);

		try {
			await drawFile(channelOf(["warm up"]), "ticket-7");
			last = performance.now();
			longest = 0;
			await expect(drawPage(channelOf(Array.from({ length: 10 }, () => content)), 3_000)).rejects.toThrow("too long");
		} finally {
			clearInterval(heartbeat);
		}
		expect(longest).toBeLessThan(1_000);
	});

	it("keeps only the words of a ticket with more formatting than the page could be drawn with", async () => {
		const file = await drawFile(channelOf(Array.from({ length: 101 }, () => run("a\n", DISCORD_LIMIT))), "ticket-7");

		expect(file.name).toBe("ticket-7.txt");
	});

	/** The page carries every name inside a script, where a name could end it and start one of its own. */
	it("lets no name out of the script that holds it", async () => {
		for (const name of ["</script><b>x", "\uE002</script><b>x"]) {
			const channel = channelOf(["hello"], name);

			expect(textOf(await drawFile(channel, "ticket-7"))).not.toContain("</script><b>x");
			expect(await drawPage(channel)).not.toContain("$discordMessage=");
		}
	});

	/** The longest message Discord takes, all of one mark, ran the renderer out of stack. */
	it.each(["*", "**", "_"])("draws a message of nothing but %s", async (mark) => {
		const file = await drawFile(channelOf([run(mark, NITRO_LIMIT)]), "ticket-7");

		expect(file.name).toBe("ticket-7.html");
	});

	it("falls back to the words alone when the page cannot be drawn", async () => {
		const channel = channelOf(["please help"]);
		Object.assign(channel, { guild: null });

		const file = await drawFile(channel, "ticket-7");

		expect(file.name).toBe("ticket-7.txt");
		expect(textOf(file)).toContain("sam: please help");
	});
});

describe("tameMarkup", () => {
	it("leaves what people write alone, dividers and tables included", () => {
		const table = "```\n| a | b |\n|___|___|\n```\n" + "_".repeat(60);
		expect(tameMarkup(table)).toBe(table);
	});

	it("shows an endless run of marks as it was typed, and cuts an endless gap short", () => {
		expect(tameMarkup("*".repeat(150))).toBe(String.raw`\*`.repeat(150));
		expect(tameMarkup(`a${"\n".repeat(500)}b`)).toBe(`a${"\n".repeat(100)}b`);
	});
});
