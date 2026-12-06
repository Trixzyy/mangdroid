import { type BaseInteraction, MessageFlags, MessageFlagsBitField, type MessageFlagsResolvable } from "discord.js";
import { INTERACTION } from "@config/constants";
import { UserFacingError } from "@core/errors";
import { readerLanguage, say } from "@core/language";
import { type Logger } from "@core/logger";

/** Answers Discord for a slow handler before its three seconds run out, and keeps the handler's own answers working. */

type Responder = BaseInteraction & {
	deferred: boolean;
	replied: boolean;
	ephemeral?: boolean | null;
	reply(options: unknown): Promise<unknown>;
	editReply(options: unknown): Promise<unknown>;
	followUp(options: unknown): Promise<unknown>;
	deleteReply(): Promise<unknown>;
	deferReply(options?: unknown): Promise<unknown>;
	deferUpdate?(options?: unknown): Promise<unknown>;
	update?(options: unknown): Promise<unknown>;
	showModal?(modal: unknown): Promise<unknown>;
};

/** `reply` keeps a new message; `update` keeps the message a button sits on. */
export type AckKind = "reply" | "update";

export interface AckPlan {
	kind: AckKind;
	/** Whether a deferred reply should be private, as a `private` command's answers are. */
	ephemeral: boolean;
}

type State = "waiting" | "deferring" | "deferred" | "answered";

const STARTERS = new Set(["reply", "deferReply", "deferUpdate", "update", "showModal"]);
const LATER = new Set(["editReply", "followUp", "deleteReply"]);

export interface Acknowledger<T> {
	/** The interaction to hand to handlers: every first answer goes through the guard. */
	readonly interaction: T;
	/** Whether the guard answered Discord itself because the handler was slow. */
	readonly autoDeferred: boolean;
	/** Answers Discord now, for a handler known to take a while. */
	deferNow(): Promise<void>;
	/** Stops the timer, for a handler that answers with a form and must be the first answer. */
	hold(): void;
	/** Once the handler is done: clears the timer, and takes down a "thinking…" the handler never replaced. */
	finish(): Promise<void>;
}

function wantsEphemeral(options: unknown): boolean {
	if (typeof options !== "object" || options === null || !("flags" in options)) return false;
	const flags = (options as { flags?: unknown }).flags;
	if (flags === undefined || flags === null) return false;
	return new MessageFlagsBitField(flags as MessageFlagsResolvable).has(MessageFlags.Ephemeral);
}

function withoutEphemeral(options: unknown): unknown {
	if (typeof options !== "object" || options === null || !("flags" in options)) return options;
	const flags = (options as { flags?: unknown }).flags;
	if (flags === undefined || flags === null) return options;
	const kept = new MessageFlagsBitField(flags as MessageFlagsResolvable).remove(MessageFlags.Ephemeral);
	return { ...options, flags: kept.bitfield };
}

/** Milliseconds since Discord created the interaction, never negative when this host's clock runs behind. */
export function ageOf(interaction: { createdTimestamp: number }, now = Date.now()): number {
	return Math.max(0, now - interaction.createdTimestamp);
}

export function acknowledge<T extends BaseInteraction>(
	interaction: T,
	plan: AckPlan,
	logger?: Pick<Logger, "debug" | "warn">,
): Acknowledger<T> {
	const target = interaction as unknown as Responder;
	let state: State = "waiting";
	let deferring: Promise<void> | null = null;
	let autoDeferred = false;
	let timer: NodeJS.Timeout | undefined;
	let touched = false;

	const noteAcknowledged = (how: string): void => {
		const ackMs = ageOf(target);
		const context = { interaction: target.id, how, ackMs, auto: autoDeferred };
		if (ackMs > INTERACTION.slowAckMs) logger?.warn(context, "[INTERACTION] Answered Discord late.");
		else logger?.debug(context, "[INTERACTION] Answered Discord.");
	};

	const defer = (): Promise<void> => {
		if (state !== "waiting") return deferring ?? Promise.resolve();
		clearTimeout(timer);
		state = "deferring";
		const flags = plan.ephemeral ? { flags: MessageFlags.Ephemeral } : undefined;
		const sent =
			plan.kind === "update" && target.deferUpdate !== undefined ? target.deferUpdate() : target.deferReply(flags);
		deferring = sent.then(
			() => {
				state = "deferred";
				noteAcknowledged(plan.kind === "update" ? "deferUpdate" : "deferReply");
			},
			(error: unknown) => {
				// Somebody else answered first or Discord dropped it; either way the handler's own answer decides.
				state = "answered";
				logger?.debug({ err: error, interaction: target.id }, "[INTERACTION] Could not defer.");
			},
		);
		return deferring;
	};

	const late = (): void => {
		autoDeferred = true;
		void defer();
	};

	const remaining = INTERACTION.autoDeferMs - ageOf(target);
	if (remaining <= 0) late();
	else {
		timer = setTimeout(late, remaining);
		timer.unref();
	}

	const afterDefer = (property: string, args: unknown[]): Promise<unknown> => {
		const [options] = args;
		switch (property) {
			case "deferReply":
			case "deferUpdate":
				return Promise.resolve();
			case "showModal":
				return Promise.reject(new UserFacingError(say(readerLanguage(target), "formTooLate")));
			case "update":
				return target.editReply(options);
			case "reply":
				if (plan.kind === "update") return target.followUp(options);
				if (wantsEphemeral(options) && target.ephemeral !== true) {
					// The public "thinking…" would show a private answer to the channel, so it goes first.
					return target.deleteReply().then(() => target.followUp(options));
				}
				return target.editReply(withoutEphemeral(options));
			default:
				return Promise.resolve();
		}
	};

	const call = (property: string, args: unknown[]): Promise<unknown> => {
		const method = Reflect.get(target, property) as (...given: unknown[]) => Promise<unknown>;
		return Reflect.apply(method, target, args);
	};

	const start = async (property: string, args: unknown[]): Promise<unknown> => {
		touched = true;
		if (state === "waiting") {
			clearTimeout(timer);
			state = "answered";
			const answered = await call(property, args);
			noteAcknowledged(property);
			return answered;
		}
		if (state === "deferring") await deferring;
		if (state === "deferred") return afterDefer(property, args);
		return call(property, args);
	};

	const proxy = new Proxy(target, {
		get(object, property) {
			if (
				typeof property === "string" &&
				STARTERS.has(property) &&
				typeof Reflect.get(object, property) === "function"
			) {
				return (...args: unknown[]) => start(property, args);
			}
			if (typeof property === "string" && LATER.has(property)) touched = true;
			const value: unknown = Reflect.get(object, property);
			return typeof value === "function" ? (value as (...given: unknown[]) => unknown).bind(object) : value;
		},
	}) as unknown as T;

	return {
		interaction: proxy,
		get autoDeferred() {
			return autoDeferred;
		},
		deferNow: defer,
		hold() {
			clearTimeout(timer);
		},
		async finish() {
			clearTimeout(timer);
			if (deferring !== null) await deferring;
			if (autoDeferred && !touched && state === "deferred" && plan.kind === "reply") {
				await target.deleteReply().catch(() => undefined);
			}
		},
	};
}
