import { type Message } from "discord.js";

type Shown = Pick<Message, "content" | "attachments" | "embeds" | "components" | "stickers">;

/** A forwarded message is empty itself; the original's words and files come in a snapshot. */
export function shownIn(message: Shown & Pick<Message, "messageSnapshots">): Shown {
	const original = message.messageSnapshots.first();
	if (original === undefined) return message;

	const { content, attachments, embeds, components, stickers } = original;
	return { content: `-# Forwarded\n${content}`.trimEnd(), attachments, embeds, components, stickers };
}

/** Every word a message puts in front of people, its own and any it forwards, for a filter to read. */
export function wordsIn(message: Pick<Message, "content" | "messageSnapshots">): string {
	const forwarded = message.messageSnapshots.map((snapshot) => snapshot.content);
	return [message.content, ...forwarded].filter((words) => words !== "").join("\n");
}
