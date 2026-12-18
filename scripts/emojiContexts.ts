import { ButtonStyle } from "discord.js";
import type { IconName } from "@config/icons";
import { buttonIcon, expectedEmojiNames, forgetIcons, icon, inlineIcon, rememberIcons } from "@core/emoji";
import { balancePanel, SHOP_ITEMS, shopScreen } from "@lib/economy";
import { formatMesos } from "@lib/format";
import { ticketControls } from "@lib/tickets";

/** The icons drawn where Discord draws them, from the bot's own renderers, for preview.html. */

const THEMES = [
	{ label: "Dark", page: "#313338", card: "#2B2D31", text: "#DBDEE1", muted: "#949BA4", secondary: "#4E5058" },
	{ label: "Light", page: "#FFFFFF", card: "#F2F3F5", text: "#313338", muted: "#5C5E66", secondary: "#E3E5E8" },
] as const;

type Theme = (typeof THEMES)[number];

const SOLID: Record<number, string> = {
	[ButtonStyle.Primary]: "#5865F2",
	[ButtonStyle.Success]: "#248046",
	[ButtonStyle.Danger]: "#DA373C",
};

type Json = Record<string, unknown>;

const escape = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function emojiImage(name: string, animated: boolean, size: number): string {
	return `<img src="dist/${name}.${animated ? "gif" : "png"}" width="${String(size)}" height="${String(size)}" alt=":${name}:" title="${name}">`;
}

/** Markdown as Discord draws it, enough of it for these panels: headings, subtext, bold, links and emoji. */
function markdown(content: string): string {
	return content
		.split("\n")
		.map((line) => {
			const [, mark = "", rest = line] = /^(#{1,3} |-# )?(.*)$/.exec(line) ?? [];
			const body = escape(rest)
				.replaceAll(/&lt;(a?):(\w+):\d+&gt;/g, (_, animated: string, name: string) =>
					emojiImage(name, animated === "a", mark.startsWith("#") ? 24 : 22),
				)
				.replaceAll(/\*\*(.+?)\*\*/g, "<b>$1</b>")
				.replaceAll(/\[([^\]]+)\]\([^)]+\)/g, "<u>$1</u>")
				.replaceAll(/&lt;t:\d+:R&gt;/g, "in 2 hours");
			if (mark === "## ") return `<div class="h2">${body}</div>`;
			if (mark === "### ") return `<div class="h3">${body}</div>`;
			if (mark === "-# ") return `<div class="sub">${body}</div>`;
			return `<div>${body === "" ? "&nbsp;" : body}</div>`;
		})
		.join("");
}

function buttonHtml(button: Json, theme: Theme): string {
	if (button.type === 11) return `<span class="avatar" style="background:${theme.secondary}"></span>`;
	const style = button.style as number;
	const fill = SOLID[style] ?? theme.secondary;
	const ink = SOLID[style] === undefined ? theme.text : "#FFFFFF";
	const emoji = button.emoji as { id?: string; name?: string; animated?: boolean } | undefined;
	const glyph =
		emoji === undefined
			? ""
			: emoji.id === undefined
				? escape(emoji.name ?? "")
				: emojiImage(emoji.name!, emoji.animated === true, 18);
	const label = typeof button.label === "string" ? escape(button.label) : "";
	return `<span class="button${button.disabled === true ? " off" : ""}" style="background:${fill};color:${ink}">${glyph}${label}</span>`;
}

function componentHtml(part: Json, theme: Theme): string {
	switch (part.type) {
		case 17:
			return `<div class="card" style="background:${theme.card};border-left-color:#${(part.accent_color as number | undefined)?.toString(16).padStart(6, "0") ?? "4E5058"}">${(part.components as Json[]).map((child) => componentHtml(child, theme)).join("")}</div>`;
		case 10:
			return `<div class="text">${markdown(part.content as string)}</div>`;
		case 14:
			return part.divider === false ? '<div class="gap"></div>' : `<hr style="border-color:${theme.secondary}">`;
		case 9:
			return `<div class="section"><div>${(part.components as Json[]).map((child) => componentHtml(child, theme)).join("")}</div>${buttonHtml(part.accessory as Json, theme)}</div>`;
		case 1:
			return `<div class="row">${(part.components as Json[]).map((child) => (child.type === 2 ? buttonHtml(child, theme) : `<span class="select" style="background:${theme.page}">${escape((child.placeholder as string | undefined) ?? "Select")}</span>`)).join("")}</div>`;
		default:
			return "";
	}
}

function panel(components: { toJSON(): unknown }[], theme: Theme): string {
	return components.map((component) => componentHtml(component.toJSON() as Json, theme)).join("");
}

const SHOWN: readonly IconName[] = [
	"check",
	"cross",
	"lock",
	"unlock",
	"plus",
	"star",
	"mesos",
	"trash",
	"refresh",
	"gift",
];

function contexts(theme: Theme): string {
	const styles = [ButtonStyle.Primary, ButtonStyle.Success, ButtonStyle.Danger, ButtonStyle.Secondary] as const;
	const names = {
		[ButtonStyle.Primary]: "Primary",
		[ButtonStyle.Success]: "Success",
		[ButtonStyle.Danger]: "Danger",
		[ButtonStyle.Secondary]: "Secondary",
	};
	const buttons = styles
		.map(
			(style) =>
				`<div class="row"><span class="label">${names[style]}</span>${SHOWN.map((name) => buttonHtml({ style, label: name, emoji: buttonIcon(name, style) }, theme)).join("")}</div>`,
		)
		.join("");
	const rich = {
		wallet: 1_250_000,
		ownsHouse: false,
		ownedBusinessIds: [],
		ownedItemIds: SHOP_ITEMS.map((item) => item.id),
		job: "Unemployed",
		hasPet: false,
		rolesForSale: [],
	};
	const lines = [
		`You earned ${formatMesos(2_450, { bold: true, icon: "animated" })} for your shift.`,
		`Your wallet holds ${formatMesos(18_200, { bold: true, icon: true })}; the Fishing Rod costs ${formatMesos(2_500, { bold: true })}.`,
	];
	return `<section style="background:${theme.page};color:${theme.text}">
<h2>${theme.label}: buttons</h2>
${buttons}
<h2>${theme.label}: a heading and a line with an amount</h2>
<div class="card" style="background:${theme.card}"><div class="text">${markdown(`### ${icon("bank")} Bank upgraded\n${lines.join("\n")}\n${inlineIcon("wallet")} **Wallet** ${formatMesos(18_200)}`)}</div></div>
<h2>${theme.label}: /balance</h2>
${panel(balancePanel({ wallet: 18_200, bank: 250_000, username: "Mango", avatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png", own: true, dailyReady: true }, "1").components, theme)}
<h2>${theme.label}: shop, pets</h2>
${panel(shopScreen({ section: "pets", rarity: "rare" }, rich, "1").components, theme)}
<h2>${theme.label}: ticket controls</h2>
<div class="card" style="background:${theme.card}">${componentHtml(ticketControls().toJSON() as unknown as Json, theme)}</div>
</section>`;
}

/** Every section, drawn as if every version had been uploaded. */
export function contextsHtml(): string {
	rememberIcons(
		expectedEmojiNames().map((name, index) => ({ id: String(index + 1), name, animated: name.endsWith("_anim") })),
	);
	try {
		return THEMES.map(contexts).join("\n");
	} finally {
		forgetIcons();
	}
}

export const CONTEXT_CSS = `
.card { border-left: 4px solid; border-radius: 8px; padding: 12px 16px; max-width: 560px; margin-bottom: 8px; }
.text { margin: 4px 0; }
.h2 { font-size: 20px; font-weight: 700; margin: 4px 0; }
.h3 { font-size: 16px; font-weight: 700; margin: 4px 0; }
.sub { font-size: 12px; opacity: 0.7; }
.section { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.row { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; align-items: center; }
.label { width: 80px; font-size: 12px; }
.button { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 14px; border-radius: 8px; font-weight: 500; white-space: nowrap; }
.button.off { opacity: 0.5; }
.select { display: inline-block; padding: 8px 12px; border-radius: 8px; min-width: 240px; opacity: 0.8; }
.text img, .button img { vertical-align: -5px; }
hr { border: 0; border-top: 1px solid; margin: 8px 0; }
.gap { height: 8px; }
.avatar { width: 64px; height: 64px; border-radius: 8px; flex: none; }
`;
