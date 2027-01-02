import { type WelcomeSettings } from "@database/models/welcome.schema";
import { escapeMarkdown } from "@lib/format/format.util";
import { type WelcomeConfig } from "@lib/welcome/welcome.types";
import {
	DEFAULT_WELCOME_MESSAGE,
	fillTemplate,
	type GreetingContext,
	isWelcomeStyle,
	WELCOME_LIMITS,
	WELCOME_PLACEHOLDERS,
	type WelcomePlaceholder,
	WELCOME_STYLES,
} from "@testify/shared";

/** The rules of the welcome system, with no Discord objects in sight. */

// Declared in `@testify/shared` so the dashboard's form validates against the same rules.
export {
	DEFAULT_WELCOME_MESSAGE,
	fillTemplate,
	type GreetingContext,
	isWelcomeStyle,
	WELCOME_LIMITS,
	WELCOME_PLACEHOLDERS,
	WELCOME_STYLES,
};

/** What each placeholder stands for, in the words the Discord panel prints beside it. */
export const PLACEHOLDER_HELP: Record<WelcomePlaceholder, string> = {
	"{user}": "Mentions them",
	"{username}": "Their name, unlinked",
	"{server}": "This server's name",
	"{count}": "How many members there are now",
};

const CODE = /(```[\s\S]*?```|`[^`\n]+`)/;
export const PLACEHOLDER_LINE = `Placeholders: ${WELCOME_PLACEHOLDERS.map((token) => `\`${token}\` ${PLACEHOLDER_HELP[token]}`).join(" · ")}.`;

/** Fills a template for Discord with names shown as written: escaped in the text, but not in code, where an escape shows. */
export function fillPost(template: string, context: Parameters<typeof fillTemplate>[1]): string {
	const escaped = {
		...context,
		username: escapeMarkdown(context.username),
		serverName: escapeMarkdown(context.serverName),
	};
	return template
		.split(CODE)
		.map((part, index) => fillTemplate(part, index % 2 === 1 ? context : escaped))
		.join("");
}

export type StoredWelcomeSettings = Omit<WelcomeSettings, "style" | "background"> & {
	style?: WelcomeSettings["style"];
	/** Its bytes are missing when it was read with `picture: false`. */
	background?: Partial<NonNullable<WelcomeSettings["background"]>> | null;
};

/** Folds the old `isEmbed` flag into the three-way style, so no other file knows it existed. */
export function normaliseWelcome(settings: StoredWelcomeSettings | null): WelcomeConfig | null {
	if (settings === null) return null;
	const { background = null } = settings;

	return {
		channelId: settings.channelId,
		message: settings.message,
		style: settings.style ?? (settings.isEmbed ? "embed" : "text"),
		hasBackground: background !== null && background.data?.byteLength !== 0,
	};
}

interface BackgroundCheck {
	ok: boolean;
	reason?: string;
}

/** Whether an uploaded file can be used as a card background. */
export function checkBackground(file: {
	contentType: string | null;
	size: number;
	width?: number | null;
}): BackgroundCheck {
	if (!file.contentType?.startsWith("image/")) {
		return { ok: false, reason: "That is not an image. Upload a PNG, JPG or WebP." };
	}

	if (file.contentType.includes("gif")) {
		return { ok: false, reason: "Animated GIFs cannot be used — the card is a still image. Try a PNG or JPG." };
	}

	if (file.size > WELCOME_LIMITS.maxBackgroundBytes) {
		const megabytes = Math.round(WELCOME_LIMITS.maxBackgroundBytes / 1024 / 1024);
		return { ok: false, reason: `That image is too large. Keep it under ${megabytes} MB.` };
	}

	return { ok: true };
}
