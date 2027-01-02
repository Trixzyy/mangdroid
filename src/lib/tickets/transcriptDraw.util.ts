import { Worker } from "node:worker_threads";
import { type ExportReturnType } from "discord-html-transcripts";
import { AttachmentBuilder, type Message, type TextChannel } from "discord.js";
import { SECOND_MS } from "@config/constants";
import { shownIn } from "@lib/discord/forwards.util";
import { drawHeadings, markEmbed, markHeadings } from "@lib/tickets/transcriptHeadings.util";
import { withSafeLinks } from "@lib/tickets/transcriptLinks.util";

const PAGE = 100;

/** Past this many marks, line breaks and emoji the page would hold the bot up as it is drawn, so its words are kept instead. */
const MAX_MARKS = 100_000;
const MARKS = /[`*_~|<\n]|\p{Extended_Pictographic}/gu;

/** Under the smallest upload Discord allows. */
const MAX_FILE_BYTES = 9 * 1024 * 1024;

const FINISH_TIMEOUT_MS = 30 * SECOND_MS;
const FINISH_MAX_MB = 512;

/** Longer than anybody formats with, and short enough that the renderer's patterns stay quick on any message. */
const LONGEST_RUN = 100;
const MARKUP_RUN = new RegExp(`[\`*_~|>]{${String(LONGEST_RUN)},}`, "g");
const BLANK_RUN = new RegExp(`\\s{${String(LONGEST_RUN)},}`, "g");

/**
 * A message's text with its endless runs of markup shown as typed and its endless gaps cut short. The renderer's
 * patterns back up over such a run many times, so one message could hold up every server while its ticket closed.
 */
export function tameMarkup(content: string): string {
	return content
		.replace(MARKUP_RUN, (run) => run.replace(/./g, String.raw`\$&`))
		.replace(BLANK_RUN, (run) => run.slice(0, LONGEST_RUN));
}

/** Every message in the channel, oldest first. */
async function readMessages(channel: TextChannel): Promise<Message[]> {
	const read: Message[] = [];
	for (;;) {
		const before = read.at(-1)?.id;
		const page = await channel.messages.fetch({ limit: PAGE, ...(before === undefined ? {} : { before }) });
		read.push(...page.values());
		if (page.size < PAGE) return read.reverse();
	}
}

/** A view over the message rather than a change to it, since discord.js keeps the one it handed over in its cache. */
function tamed(message: Message): Message {
	const { content, attachments, embeds, components, stickers } = shownIn(message);
	return Object.create(message, {
		content: { value: markHeadings(tameMarkup(content)) },
		attachments: { value: attachments },
		embeds: { value: embeds.map(markEmbed) },
		components: { value: components },
		stickers: { value: stickers },
	}) as Message;
}

/** What the library writes into the page for the browser, where a name holding `</script>` would end the script early. */
function profilesScript(json: string): string {
	return `<script>window.$discordMessage={profiles:${json}}</script>`;
}

const BROWSER_COMPONENTS = /<script type="module" src="https:\/\/cdn\.jsdelivr\.net\/[^"]*"><\/script>/;

async function draw(messages: readonly Message[], channel: TextChannel): Promise<{ html: string; profiles: string }> {
	const views = messages.map(tamed);
	const marks = views.reduce((total, view) => total + (view.content.match(MARKS)?.length ?? 0), 0);
	if (marks > MAX_MARKS) throw new Error("The ticket holds too much formatting to draw.");

	// Loaded on first use: the renderer takes half a second to load, and only a closing ticket needs it.
	const { generateFromMessages } = await import("discord-html-transcripts");
	const { buildProfiles } = await import("discord-html-transcripts/dist/utils/buildProfiles.js");
	const html = await generateFromMessages(views, channel, {
		returnType: "string" as ExportReturnType.String,
		hydrate: false,
		poweredBy: false,
		saveImages: false,
	});

	const written = JSON.stringify(await buildProfiles(views));
	// A name is kept as it is written: nothing in it may end the script, nor be taken for a heading's mark.
	const profiles = written.replace(
		/[<\uE001-\uE004]/g,
		(char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
	);
	return { html: drawHeadings(html.replace(profilesScript(written), () => profilesScript(profiles))), profiles };
}

/** Runs as a program of its own, so it is written in plain JavaScript and finds the library from the bot's own file. */
const FINISH = `
const { createRequire } = require("node:module");
const { parentPort, workerData } = require("node:worker_threads");
const library = createRequire(createRequire(workerData.from).resolve("discord-html-transcripts"));
const { renderToString } = library("@derockdev/discord-components-core/hydrate");
renderToString(workerData.html, {
	beforeHydrate(document) {
		document.defaultView.$discordMessage = { profiles: JSON.parse(workerData.profiles) };
	},
}).then((result) => parentPort.postMessage(result.html));
`;

/**
 * Turns the library's components into plain HTML, so the page needs no script. It takes seconds for a message of a
 * thousand short lines, so it runs on a thread of its own, within a time and a size, and every server keeps its bot.
 */
async function finish(html: string, profiles: string, timeoutMs: number): Promise<string> {
	const worker = new Worker(FINISH, {
		eval: true,
		workerData: { from: __filename, html, profiles },
		resourceLimits: { maxOldGenerationSizeMb: FINISH_MAX_MB },
	});
	let timer: NodeJS.Timeout | undefined;
	try {
		return await new Promise<string>((resolve, reject) => {
			timer = setTimeout(() => {
				reject(new Error("The transcript took too long to draw."));
			}, timeoutMs);
			worker.once("message", resolve);
			worker.once("error", reject);
			worker.once("exit", () => {
				reject(new Error("The transcript could not be drawn."));
			});
		});
	} finally {
		clearTimeout(timer);
		await worker.terminate();
	}
}

/** The page the dashboard hosts, which needs no script to be read. */
export async function drawPage(channel: TextChannel, timeoutMs = FINISH_TIMEOUT_MS): Promise<string> {
	const { html, profiles } = await draw(await readMessages(channel), channel);
	const markup = html.replace(profilesScript(profiles), "").replace(BROWSER_COMPONENTS, "");
	return withSafeLinks(await finish(markup, profiles, timeoutMs));
}

function plainLine(message: Message): string {
	const { content, attachments } = shownIn(message);
	const files = [...attachments.values()].map((file) => file.url);
	return `[${message.createdAt.toISOString()}] ${message.author.username}: ${[content, ...files].join(" ")}`;
}

/** The transcript as a file: the page, or its words alone when it cannot be drawn or is too large to send. */
export async function drawFile(channel: TextChannel, name: string): Promise<AttachmentBuilder> {
	const messages = await readMessages(channel);
	const page = await draw(messages, channel).then(
		({ html }) => Buffer.from(withSafeLinks(html)),
		() => null,
	);
	if (page !== null && page.length <= MAX_FILE_BYTES) return new AttachmentBuilder(page, { name: `${name}.html` });

	const words = Buffer.from(messages.map(plainLine).join("\n"));
	return new AttachmentBuilder(words.subarray(0, MAX_FILE_BYTES), { name: `${name}.txt` });
}
