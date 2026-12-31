import { type Message } from "discord.js";
import { isBlank } from "@events/command/messageCreate.event";

const message = (extra: object = {}): Message =>
	({
		content: "",
		attachments: { size: 0 },
		stickers: { size: 0 },
		poll: null,
		messageSnapshots: { size: 0 },
		...extra,
	}) as unknown as Message;

describe("a message that arrives with no text", () => {
	it("is blank when there is nothing in it, as without the Message Content intent", () => {
		expect(isBlank(message())).toBe(true);
	});

	it.each([
		["text", { content: "hello" }],
		["a file", { attachments: { size: 1 } }],
		["a sticker", { stickers: { size: 1 } }],
		["a poll", { poll: {} }],
		["a forwarded message", { messageSnapshots: { size: 1 } }],
	])("is not blank with %s", (_what, extra) => {
		expect(isBlank(message(extra))).toBe(false);
	});
});
