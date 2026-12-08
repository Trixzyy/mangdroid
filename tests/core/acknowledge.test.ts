import { type BaseInteraction, MessageFlags } from "discord.js";
import { INTERACTION } from "@config/constants";
import { acknowledge, ageOf } from "@core/acknowledge";
import { UserFacingError } from "@core/errors";

/** A stand-in for a Discord interaction that records each answer and when it was given. */
interface Fake {
	deferred: boolean;
	replied: boolean;
	ephemeral: boolean | null;
}

function fakeInteraction(ageMs = 0) {
	const sent: { method: string; at: number; options?: unknown }[] = [];
	const created = Date.now() - ageMs;
	const record = (method: string, after?: (self: Fake) => void) =>
		jest.fn((options?: unknown) => {
			sent.push({ method, at: Date.now() - created, options });
			after?.(fake);
			return Promise.resolve();
		});
	const fake = {
		id: "1",
		createdTimestamp: created,
		locale: "en-GB",
		deferred: false,
		replied: false,
		ephemeral: null as boolean | null,
		reply: record("reply", (self) => (self.replied = true)),
		deferReply: record("deferReply", (self) => {
			self.deferred = true;
			self.ephemeral = false;
		}),
		deferUpdate: record("deferUpdate", (self) => (self.deferred = true)),
		update: record("update", (self) => (self.replied = true)),
		showModal: record("showModal", (self) => (self.replied = true)),
		editReply: record("editReply"),
		followUp: record("followUp"),
		deleteReply: record("deleteReply"),
	};
	return { fake, sent, asInteraction: fake as unknown as BaseInteraction };
}

/** Stands in for a MongoDB read that takes as long as Atlas did on the day of the 10062s. */
const slowRead = (ms: number) => new Promise((done) => setTimeout(done, ms));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("acknowledge", () => {
	it("leaves a fast handler's own reply alone", async () => {
		const { sent, asInteraction } = fakeInteraction();
		const ack = acknowledge(asInteraction, { kind: "reply", ephemeral: false });

		await (ack.interaction as unknown as { reply(o: unknown): Promise<unknown> }).reply({ content: "hi" });
		await jest.advanceTimersByTimeAsync(5_000);
		await ack.finish();

		expect(sent.map((one) => one.method)).toEqual(["reply"]);
		expect(ack.autoDeferred).toBe(false);
	});

	/** A command behind a 2.5-second database read answered Discord after its three seconds and got 10062. */
	it("answers Discord inside its window for a handler behind a slow read, and turns the reply into an edit", async () => {
		const { sent, asInteraction } = fakeInteraction();
		const ack = acknowledge(asInteraction, { kind: "reply", ephemeral: false });
		const live = ack.interaction as unknown as { reply(o: unknown): Promise<unknown> };

		const handler = (async () => {
			await slowRead(2_500);
			await live.reply({ content: "done", flags: MessageFlags.IsComponentsV2 });
		})();
		await jest.advanceTimersByTimeAsync(3_000);
		await handler;
		await ack.finish();

		expect(sent.map((one) => one.method)).toEqual(["deferReply", "editReply"]);
		expect(sent[0]!.at).toBeLessThan(3_000);
		expect(ack.autoDeferred).toBe(true);
	});

	it("defers privately for a private command, and at once for an interaction that arrived late", async () => {
		const { fake, asInteraction } = fakeInteraction(INTERACTION.autoDeferMs + 100);
		acknowledge(asInteraction, { kind: "reply", ephemeral: true });
		await jest.advanceTimersByTimeAsync(0);

		expect(fake.deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
	});

	it("takes a public thinking message down before a private answer, so the channel never sees it", async () => {
		const { sent, asInteraction } = fakeInteraction();
		const ack = acknowledge(asInteraction, { kind: "reply", ephemeral: false });
		await jest.advanceTimersByTimeAsync(INTERACTION.autoDeferMs);

		await (ack.interaction as unknown as { reply(o: unknown): Promise<unknown> }).reply({
			content: "only you",
			flags: MessageFlags.Ephemeral,
		});

		expect(sent.map((one) => one.method)).toEqual(["deferReply", "deleteReply", "followUp"]);
	});

	it("keeps a button's message: a late update edits it and a late reply follows up", async () => {
		const { sent, asInteraction } = fakeInteraction();
		const ack = acknowledge(asInteraction, { kind: "update", ephemeral: false });
		const live = ack.interaction as unknown as {
			update(o: unknown): Promise<unknown>;
			reply(o: unknown): Promise<unknown>;
		};
		await jest.advanceTimersByTimeAsync(INTERACTION.autoDeferMs);

		await live.update({ content: "new state" });
		await live.reply({ content: "and a note" });

		expect(sent.map((one) => one.method)).toEqual(["deferUpdate", "editReply", "followUp"]);
	});

	it("waits for a defer already on its way rather than answering twice", async () => {
		const { fake, sent, asInteraction } = fakeInteraction();
		let release = (): void => undefined;
		fake.deferReply.mockImplementationOnce(() => {
			sent.push({ method: "deferReply", at: 0 });
			return new Promise<void>((done) => {
				release = () => {
					fake.deferred = true;
					done();
				};
			});
		});
		const ack = acknowledge(asInteraction, { kind: "reply", ephemeral: false });
		await jest.advanceTimersByTimeAsync(INTERACTION.autoDeferMs);

		const replying = (ack.interaction as unknown as { reply(o: unknown): Promise<unknown> }).reply({ content: "x" });
		release();
		await replying;

		expect(sent.map((one) => one.method)).toEqual(["deferReply", "editReply"]);
	});

	it("refuses a form that comes after the defer in words, and holding the timer keeps a form possible", async () => {
		const late = fakeInteraction();
		const lateAck = acknowledge(late.asInteraction, { kind: "update", ephemeral: false });
		await jest.advanceTimersByTimeAsync(INTERACTION.autoDeferMs);
		await expect(
			(lateAck.interaction as unknown as { showModal(m: unknown): Promise<unknown> }).showModal({}),
		).rejects.toBeInstanceOf(UserFacingError);

		const held = fakeInteraction();
		const heldAck = acknowledge(held.asInteraction, { kind: "reply", ephemeral: false });
		heldAck.hold();
		await jest.advanceTimersByTimeAsync(INTERACTION.autoDeferMs + 500);
		await (heldAck.interaction as unknown as { showModal(m: unknown): Promise<unknown> }).showModal({});
		expect(held.sent.map((one) => one.method)).toEqual(["showModal"]);
	});

	/** A handler that posted to the channel itself left "thinking…" up for ever once the bot answered for it. */
	it("takes down a thinking message the handler never replaced", async () => {
		const { sent, asInteraction } = fakeInteraction();
		const ack = acknowledge(asInteraction, { kind: "reply", ephemeral: false });
		await jest.advanceTimersByTimeAsync(INTERACTION.autoDeferMs);
		await ack.finish();

		expect(sent.map((one) => one.method)).toEqual(["deferReply", "deleteReply"]);
	});

	it("logs a late answer as slow and an ordinary one quietly", async () => {
		const logger = { debug: jest.fn(), warn: jest.fn() };
		const late = fakeInteraction(INTERACTION.slowAckMs + 100);
		const ack = acknowledge(late.asInteraction, { kind: "reply", ephemeral: false }, logger);
		await jest.advanceTimersByTimeAsync(0);
		await ack.finish();
		expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ auto: true }), expect.any(String));

		const quick = fakeInteraction();
		const quickAck = acknowledge(quick.asInteraction, { kind: "reply", ephemeral: false }, logger);
		await (quickAck.interaction as unknown as { reply(o: unknown): Promise<unknown> }).reply({});
		expect(logger.debug).toHaveBeenCalledWith(expect.objectContaining({ how: "reply" }), expect.any(String));
	});

	it("never reports a negative age when this host's clock runs behind Discord's", () => {
		expect(ageOf({ createdTimestamp: Date.now() + 5_000 })).toBe(0);
	});
});
