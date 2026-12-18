// Every icon in the pack, with what it is for. The manifest, the sheet and the files are all built from this list.
import {
	circle,
	dot,
	ellipse,
	f,
	glyph,
	ink,
	INK,
	line,
	part,
	path,
	rect,
	rounded,
	shineMark,
	star,
	TONES,
} from "./draw.mjs";

const T = TONES;

const check = "M78 132 L112 166 L178 98";
const cross = "M90 90 L166 166 M166 90 L90 166";

const badge = (ctx, tone, mark, width = 28) =>
	part(ctx, [circle(128, 128, 104)], tone, {
		shine: "M58 104 A74 74 0 0 1 96 60",
		inner: [glyph(mark, width, T[tone].shade)],
	});

const tile = (ctx, mark) =>
	part(ctx, [rect(24, 24, 208, 208, 54)], "orange", {
		shine: "M56 92 L56 76 A24 24 0 0 1 80 52 L96 52",
		inner: [glyph(mark, 28, T.orange.shade)],
	});

const leafPath = (x, y, s, turn = 0) =>
	`M${x} ${y} C${f(x - 14 * s)} ${f(y - 30 * s)} ${f(x + 10 * s)} ${f(y - 54 * s)} ${f(x + 44 * s)} ${f(y - 58 * s)} C${f(x + 50 * s)} ${f(y - 26 * s)} ${f(x + 30 * s)} ${f(y - 2 * s)} ${x} ${y} Z`;

const mangoBody =
	"M128 62 C196 52 234 118 212 174 C192 224 122 240 76 216 C34 194 30 134 60 100 C80 76 100 64 128 62 Z";

const shackle = (open) =>
	open ? line("M172 118 V86 A44 44 0 0 0 84 86 V98", 26) : line("M84 118 V90 A44 44 0 0 1 172 90 V118", 26);

const keyhole = [dot(128, 158, 16, INK), `<rect x="120" y="160" width="16" height="36" rx="8" fill="${INK}"/>`];

function gear(cx, cy, outer, teeth) {
	const pts = [];
	const step = 360 / teeth;
	for (let i = 0; i < teeth; i += 1) {
		const a = i * step;
		for (const [da, r] of [
			[-step * 0.5, outer - 22],
			[-step * 0.22, outer - 22],
			[-step * 0.14, outer],
			[step * 0.14, outer],
			[step * 0.22, outer - 22],
		]) {
			const rad = ((a + da) * Math.PI) / 180;
			pts.push([cx + r * Math.cos(rad), cy + r * Math.sin(rad)]);
		}
	}
	return rounded(pts, 6);
}

function refresh() {
	const cx = 128;
	const cy = 132;
	const r = 72;
	const p = (deg, rad = r) => [cx + rad * Math.cos((deg * Math.PI) / 180), cy + rad * Math.sin((deg * Math.PI) / 180)];
	const [sx, sy] = p(-40);
	const [ex, ey] = p(232);
	const end = (232 * Math.PI) / 180;
	const t = [-Math.sin(end), Math.cos(end)];
	const n = [Math.cos(end), Math.sin(end)];
	const tip = [ex + t[0] * 40, ey + t[1] * 40];
	const a = [ex + n[0] * 38 - t[0] * 4, ey + n[1] * 38 - t[1] * 4];
	const b = [ex - n[0] * 38 - t[0] * 4, ey - n[1] * 38 - t[1] * 4];
	return [line(`M${f(sx)} ${f(sy)} A${r} ${r} 0 1 1 ${f(ex)} ${f(ey)}`, 30), rounded([tip, a, b], 8)];
}

/** Every icon: the key it answers to in the bot, what it is, and how it is drawn. */
export const ICONS = [
	// 1. Core interface and status
	{
		file: "success",
		group: "core",
		keys: ["theme.emoji.success"],
		purpose: "A command or action worked.",
		refs: ["src/config/theme.ts (emoji.success)", "6 uses of theme.emoji.success", "✅ in 22 places"],
		essential: true,
		draw: (c) => badge(c, "green", check),
	},
	{
		file: "error",
		group: "core",
		keys: ["theme.emoji.error"],
		purpose: "A command failed or was refused.",
		refs: ["src/config/theme.ts (emoji.error)", "5 uses of theme.emoji.error", "❌ in 7 places"],
		essential: true,
		draw: (c) => badge(c, "red", cross),
	},
	{
		file: "warning",
		group: "core",
		keys: ["theme.emoji.warning"],
		purpose: "Something needs attention but nothing failed.",
		refs: ["src/config/theme.ts (emoji.warning)", "4 uses of theme.emoji.warning", "⚠️ in 37 places"],
		essential: true,
		draw: (c) =>
			part(c, [rounded([[128, 30], [234, 216], [22, 216]], 30)], "yellow", {
				shine: "M98 96 L114 68",
				inner: [ink("M128 96 V146", 26), dot(128, 182, 15, INK)],
			}),
	},
	{
		file: "info",
		group: "core",
		keys: ["theme.emoji.info"],
		purpose: "A neutral note or explanation.",
		refs: ["src/config/theme.ts (emoji.info)", "ℹ️ in help and notices"],
		essential: true,
		draw: (c) =>
			part(c, [circle(128, 128, 104)], "blue", {
				shine: "M58 104 A74 74 0 0 1 96 60",
				inner: [dot(128, 80, 18, "#fff", T.blue.shade, 7), glyph("M128 122 V182", 30, T.blue.shade)],
			}),
	},
	{
		file: "tick",
		group: "core",
		keys: ["theme.emoji.tick"],
		purpose: "A plain tick beside a confirmed choice or a done item in a list.",
		refs: ["src/config/theme.ts (emoji.tick)", "✓ in lists"],
		essential: true,
		draw: (c) => part(c, [line("M52 136 L102 186 L204 80", 40)], "green", { drop: 10 }),
	},
	{
		file: "arrow",
		group: "core",
		keys: ["theme.emoji.arrow"],
		purpose: "Points at a result, a next step or a field.",
		refs: ["src/config/theme.ts (emoji.arrow)", "➜ in 3 places"],
		essential: true,
		draw: (c) => part(c, [line("M46 128 H198 M144 72 L202 128 L144 184", 36)], "orange", { drop: 10 }),
	},
	{
		file: "first",
		group: "core",
		keys: ["theme.emoji.first"],
		purpose: "Go to the first page.",
		refs: ["src/config/theme.ts (emoji.first)", "src/lib/discord pagination"],
		essential: true,
		draw: (c) => tile(c, "M126 80 L78 128 L126 176 M178 80 L130 128 L178 176"),
	},
	{
		file: "previous",
		group: "core",
		keys: ["theme.emoji.previous"],
		purpose: "Go back one page.",
		refs: ["src/config/theme.ts (emoji.previous)", "⬅️ and ⏮️ on paged panels"],
		essential: true,
		draw: (c) => tile(c, "M150 78 L100 128 L150 178"),
	},
	{
		file: "next",
		group: "core",
		keys: ["theme.emoji.next"],
		purpose: "Go forward one page.",
		refs: ["src/config/theme.ts (emoji.next)", "➡️ and ⏭️ on paged panels"],
		essential: true,
		draw: (c) => tile(c, "M106 78 L156 128 L106 178"),
	},
	{
		file: "last",
		group: "core",
		keys: ["theme.emoji.last"],
		purpose: "Go to the last page.",
		refs: ["src/config/theme.ts (emoji.last)", "src/lib/discord pagination"],
		essential: true,
		draw: (c) => tile(c, "M130 80 L178 128 L130 176 M78 80 L126 128 L78 176"),
	},
	{
		file: "maintenance",
		group: "core",
		keys: ["theme.emoji.maintenance"],
		purpose: "A command switched off bot-wide, or the bot under maintenance.",
		refs: ["src/config/theme.ts (emoji.maintenance)", "checkSwitchedOff in src/core/checks.ts"],
		essential: true,
		draw: (c) =>
			`<g transform="rotate(45 128 128)">${part(c, [circle(128, 70, 54), rect(104, 84, 48, 152, 24)], "steel", {
				holes: [rect(110, -10, 36, 74, 6), circle(128, 206, 11)],
				shine: "M114 120 V176",
			})}</g>`,
	},
	{
		file: "lock",
		group: "core",
		keys: ["ticket lockEmoji", "channel lock"],
		purpose: "Locked: a ticket, a channel or a setting nobody can change.",
		refs: ["src/config/strings.ts (tickets.lockEmoji)", "🔒 in 9 places (channel tools, tickets)"],
		essential: true,
		draw: (c) =>
			part(c, [shackle(false)], "steel", { drop: 8 }) +
			part(c, [rect(50, 112, 156, 122, 30)], "yellow", { inner: keyhole, shine: "M74 150 V136 A12 12 0 0 1 86 124" }),
	},
	{
		file: "unlock",
		group: "core",
		keys: ["theme.emoji.verify", "ticket unlockEmoji"],
		purpose: "Unlocked or let in: verification, reopening a ticket or channel.",
		refs: ["src/config/theme.ts (emoji.verify)", "src/config/strings.ts (tickets.unlockEmoji)", "🔓 in 2 places"],
		essential: true,
		draw: (c) =>
			part(c, [shackle(true)], "steel", { drop: 8 }) +
			part(c, [rect(50, 112, 156, 122, 30)], "green", { inner: keyhole, shine: "M74 150 V136 A12 12 0 0 1 86 124" }),
	},
	{
		file: "claim",
		group: "core",
		keys: ["ticket claimEmoji"],
		purpose: "A staff member takes a ticket.",
		refs: ["src/config/strings.ts (tickets.claimEmoji)", "👋 in 5 places"],
		essential: true,
		draw: (c) =>
			`<g transform="translate(8 0)">${part(
				c,
				[
					rect(70, 112, 118, 120, 46),
					rect(74, 58, 30, 110, 15),
					rect(106, 34, 30, 120, 15),
					rect(138, 42, 30, 110, 15),
					rect(170, 66, 28, 96, 14),
					line("M88 188 L48 134", 32),
				],
				"yellow",
				{
					drop: 12,
					inner: [ink("M105 92 V140", 6, T.yellow.shade), ink("M137 76 V140", 6, T.yellow.shade), ink("M169 92 V140", 6, T.yellow.shade)],
					shine: "M88 86 V120",
				},
			)}</g>`,
	},
	{
		file: "close",
		group: "core",
		keys: ["ticket closeEmoji"],
		purpose: "Close and archive a ticket or a conversation.",
		refs: ["src/config/strings.ts (tickets.closeEmoji)", "📪 on ticket panels", "mod mail close"],
		essential: true,
		draw: (c) =>
			part(c, [rect(50, 96, 156, 134, 16)], "teal", { inner: [`<rect x="100" y="130" width="56" height="18" rx="9" fill="${INK}"/>`] }) +
			part(c, [rect(32, 52, 192, 52, 14)], "teal", { drop: 10, shine: "M52 72 H92" }),
	},
	{
		file: "add",
		group: "core",
		keys: ["manageEmoji", "add"],
		purpose: "Add something: a member to a ticket, a song to the queue, a row to a list.",
		refs: ["src/config/strings.ts (tickets.manageEmoji)", "➕ in 5 places (music, tickets)"],
		essential: true,
		draw: (c) => badge(c, "orange", "M128 78 V178 M78 128 H178", 30),
	},
	{
		file: "remove",
		group: "core",
		keys: ["delete"],
		purpose: "Delete or remove something.",
		refs: ["🗑️ in 2 places (scheduled messages, notices)"],
		essential: false,
		draw: (c) =>
			part(c, [rounded([[62, 88], [194, 88], [180, 230], [76, 230]], 18)], "red", {
				inner: [ink("M104 118 L108 200 M128 118 V200 M152 118 L148 200", 10, T.red.shade)],
				shine: "M82 108 L86 140",
			}) +
			part(c, [line("M100 56 V46 A14 14 0 0 1 114 32 H142 A14 14 0 0 1 156 46 V56", 14)], "steel", { drop: 6 }) +
			part(c, [rect(40, 56, 176, 32, 12)], "red", { drop: 8 }),
	},
	{
		file: "refresh",
		group: "core",
		keys: ["refresh"],
		purpose: "Reload a panel with fresh figures.",
		refs: ["🔄 in 2 places (music panel Refresh, owner panels)"],
		essential: false,
		draw: (c) => part(c, refresh(), "orange", { drop: 10 }),
	},
	{
		file: "search",
		fit: 0.96,
		group: "core",
		keys: ["search"],
		purpose: "Look something up: help, members, songs.",
		refs: ["🔍 in 2 places (/ask, search panels)"],
		essential: false,
		draw: (c) =>
			part(c, [line("M164 164 L216 216", 36)], "plum", { drop: 8 }) +
			part(c, [circle(108, 108, 74)], "orange", {
				inner: [`<circle cx="108" cy="108" r="46" fill="${T.glass.base}"/>`, shineMark("M80 104 A30 30 0 0 1 104 80", "#fff", 10)],
			}),
	},
	{
		file: "clock",
		group: "core",
		keys: ["time"],
		purpose: "Times and waits: reminders, cooldowns, schedules.",
		refs: ["⏰ in 7 places (reminders, scheduled messages, cooldowns)"],
		essential: false,
		draw: (c) =>
			part(c, [circle(62, 66, 28), circle(194, 66, 28)], "orange", { drop: 8 }) +
			part(c, [line("M86 200 L68 222 M170 200 L188 222", 18)], "plum", { drop: 6 }) +
			part(c, [circle(128, 138, 92)], "orange", {
				inner: [
					`<circle cx="128" cy="138" r="68" fill="${T.cream.base}"/>`,
					ink("M128 138 V94 M128 138 L160 158", 14),
					dot(128, 138, 11, INK),
				],
			}),
	},
	{
		file: "online",
		group: "core",
		keys: ["status online"],
		purpose: "On, healthy, running.",
		refs: ["🟢 in 8 places (/bot status, health and setup panels)"],
		essential: false,
		draw: (c) => `<circle cx="128" cy="128" r="112" fill="${T.green.base}" opacity="0.28"/>` + part(c, [circle(128, 128, 76)], "green", { shine: "M84 110 A46 46 0 0 1 108 84" }),
	},
	{
		file: "idle",
		group: "core",
		keys: ["status idle"],
		purpose: "Degraded, waiting or paused.",
		refs: ["🟡 in 4 places (status and health panels)"],
		essential: false,
		draw: (c) => `<circle cx="128" cy="128" r="112" fill="${T.yellow.base}" opacity="0.32"/>` + part(c, [circle(128, 128, 76)], "yellow", { shine: "M84 110 A46 46 0 0 1 108 84" }),
	},
	{
		file: "offline",
		group: "core",
		keys: ["status offline"],
		purpose: "Off, down or not set up.",
		refs: ["🔴 in 7 places (status and health panels)"],
		essential: false,
		draw: (c) => `<circle cx="128" cy="128" r="112" fill="${T.red.base}" opacity="0.28"/>` + part(c, [circle(128, 128, 76)], "red", { shine: "M84 110 A46 46 0 0 1 108 84" }),
	},

	// 2. Branding and features
	{
		file: "mango",
		group: "brand",
		keys: ["theme.emoji.confetti"],
		purpose: "The brand mark: a mango. Footers, greetings and celebrations.",
		refs: ["src/config/theme.ts (emoji.confetti, today <:mango:…>)"],
		essential: true,
		draw: (c) =>
			`<g transform="translate(128 140) scale(0.92) translate(-128 -128)">` +
			part(c, [path(leafPath(128, 66, 1.1))], "green", { drop: 8, inner: [ink("M134 58 L164 24", 5, T.green.shade)] }) +
			part(c, [path(mangoBody)], "mango", {
				drop: 22,
				inner: [`<ellipse cx="172" cy="182" rx="58" ry="40" fill="#F2611C" opacity="0.35" transform="rotate(-30 172 182)"/>`],
				shine: "M70 132 C72 112 84 96 100 88",
			}) +
			"</g>",
	},
	{
		file: "mangdroid",
		fit: 0.95,
		group: "brand",
		keys: ["brand"],
		purpose: "The mascot: a mango with a visor. The bot introducing itself, /bot info, the about page.",
		refs: ["src/commands/info (bot info)", "inviterGreeting in src/lib/bot"],
		essential: false,
		draw: (c) =>
			`<g transform="translate(128 140) scale(0.9) translate(-128 -140)">` +
			part(c, [line("M116 56 L106 26", 10)], "plum", { drop: 4 }) +
			part(c, [circle(104, 20, 14)], "pink", { drop: 6 }) +
			part(c, [path(leafPath(140, 56, 0.9))], "green", { drop: 8 }) +
			part(c, [path("M128 52 C192 52 224 102 224 152 C224 206 182 238 128 238 C74 238 32 206 32 152 C32 102 64 52 128 52 Z")], "mango", {
				drop: 22,
				inner: [
					`<rect x="58" y="118" width="140" height="58" rx="29" fill="${INK}"/>`,
					`<rect x="86" y="134" width="28" height="26" rx="10" fill="#FFE08A"/>`,
					`<rect x="142" y="134" width="28" height="26" rx="10" fill="#FFE08A"/>`,
					`<rect x="92" y="138" width="8" height="8" rx="3" fill="#fff"/>`,
					`<rect x="148" y="138" width="8" height="8" rx="3" fill="#fff"/>`,
				],
				shine: "M64 104 C70 88 82 76 98 70",
			}) +
			"</g>",
	},
	{
		file: "celebrate",
		group: "brand",
		keys: ["celebrate"],
		purpose: "Wins and milestones: a giveaway winner, a level-up, an accepted idea.",
		refs: ["🎉 in 5 places (giveaways, level-ups, quests)"],
		essential: false,
		draw: (c) =>
			part(c, [rounded([[24, 236], [76, 92], [170, 186]], 16)], "pink", {
				inner: [ink("M64 138 L124 198 M46 188 L80 222", 14, T.yellow.base)],
				shine: "M72 132 L80 116",
			}) +
			part(c, [circle(184, 56, 18)], "yellow", { drop: 6 }) +
			part(c, [circle(214, 134, 16)], "green", { drop: 6 }) +
			part(c, [rect(112, 30, 22, 46, 8, [-24, 123, 53])], "blue", { drop: 6 }) +
			part(c, [line("M150 118 Q166 94 186 108 Q206 122 222 98", 12)], "orange", { drop: 5 }),
	},
	{
		file: "coin",
		group: "brand",
		keys: ["theme.emoji.coin"],
		purpose: "The server's currency.",
		refs: ["src/config/theme.ts (emoji.coin)", "🪙 across the economy"],
		essential: true,
		draw: (c) =>
			part(c, [circle(128, 128, 104)], "yellow", {
				drop: 16,
				inner: [
					`<circle cx="128" cy="120" r="72" fill="none" stroke="${T.yellow.shade}" stroke-width="8"/>`,
					`<path d="${leafPath(110, 168, 1.25)}" fill="${T.yellow.shine}" transform="translate(0 0)"/>`,
					`<path d="${leafPath(110, 168, 1.25)}" fill="${T.yellow.shade}" transform="translate(0 6)" opacity="0.9"/>`,
					`<path d="${leafPath(110, 168, 1.25)}" fill="${T.yellow.base}" transform="translate(0 0)"/>`,
					ink("M112 162 L150 110", 6, T.yellow.shade),
				],
				shine: "M52 104 A78 78 0 0 1 92 54",
			}),
	},
	{
		file: "bank",
		group: "brand",
		keys: ["theme.emoji.bank"],
		purpose: "The bank: deposits, withdrawals, the bank balance.",
		refs: ["src/config/theme.ts (emoji.bank)", "5 uses of theme.emoji.bank"],
		essential: true,
		draw: (c) =>
			part(c, [rect(52, 104, 28, 96, 8), rect(96, 104, 28, 96, 8), rect(140, 104, 28, 96, 8), rect(184, 104, 28, 96, 8)], "cream", { drop: 8 }) +
			part(c, [rounded([[128, 24], [232, 96], [24, 96]], 16)], "orange", { drop: 10, inner: [dot(128, 70, 14, T.yellow.base)] }) +
			part(c, [rect(28, 196, 200, 36, 12)], "orange", { drop: 10 }),
	},
	{
		file: "wallet",
		fit: 0.96,
		group: "brand",
		keys: ["theme.emoji.wallet"],
		purpose: "The wallet: money in hand.",
		refs: ["src/config/theme.ts (emoji.wallet)", "5 uses of theme.emoji.wallet"],
		essential: true,
		draw: (c) =>
			part(c, [rect(50, 38, 132, 64, 10, [-8, 116, 70])], "green", { drop: 8, inner: [ink("M74 62 L160 50", 8, T.green.shade)] }) +
			part(c, [rect(26, 72, 204, 156, 32)], "leather", { shine: "M48 120 V104 A16 16 0 0 1 64 88" }) +
			part(c, [rect(136, 116, 100, 68, 26)], "leather", { drop: 8, inner: [dot(176, 146, 12, T.yellow.base, T.yellow.shade, 4)] }),
	},
	{
		file: "audit_log",
		fit: 0.95,
		group: "brand",
		keys: ["theme.emoji.auditLog"],
		purpose: "Audit logs, cases and the changes record.",
		refs: ["src/config/theme.ts (emoji.auditLog)", "📋 in 4 places", "📜 in 4 places"],
		essential: true,
		draw: (c) =>
			part(c, [rect(40, 40, 176, 196, 26)], "leather", { drop: 10 }) +
			part(c, [rect(62, 64, 132, 152, 12)], "cream", {
				drop: 8,
				inner: [
					dot(90, 108, 9, T.orange.base),
					dot(90, 140, 9, T.orange.base),
					dot(90, 172, 9, T.orange.base),
					ink("M112 108 H168 M112 140 H160 M112 172 H150", 10, T.steel.shade),
				],
			}) +
			part(c, [rect(90, 22, 76, 42, 16)], "steel", { drop: 8, inner: [dot(128, 38, 7, INK)] }),
	},
	{
		file: "counting",
		fit: 0.96,
		group: "brand",
		keys: ["theme.emoji.counting"],
		purpose: "The counting game.",
		refs: ["src/config/theme.ts (emoji.counting)", "🔢 in 2 places"],
		essential: true,
		draw: (c) =>
			part(c, [line("M66 60 V196", 24)], "purple", { drop: 8 }) +
			part(c, [line("M104 60 V196", 24)], "purple", { drop: 8 }) +
			part(c, [line("M142 60 V196", 24)], "purple", { drop: 8 }) +
			part(c, [line("M180 60 V196", 24)], "purple", { drop: 8 }) +
			part(c, [line("M36 174 L220 82", 26)], "orange", { drop: 8 }),
	},
	{
		file: "verified",
		fit: 0.95,
		group: "brand",
		keys: ["verified"],
		purpose: "Verification passed, or a trusted setting. Distinct from a plain success.",
		refs: ["/verify panel (today theme.emoji.verify)", "src/lib/settings verification"],
		essential: false,
		draw: (c) =>
			part(c, [star(128, 128, 112, 94, 12, 10)], "orange", {
				shine: "M54 104 A76 76 0 0 1 92 58",
				inner: [glyph(check, 28, T.orange.shade)],
			}),
	},
	{
		file: "star",
		group: "brand",
		keys: ["starboard"],
		purpose: "The starboard, featured items and favourites.",
		refs: ["⭐ in 20 places (starboard, quests, shop)", "src/lib/starboard/starboard.constants.ts"],
		essential: false,
		draw: (c) => part(c, [star(128, 136, 112, 52, 5, 16)], "yellow", { shine: "M100 112 L114 82" }),
	},
	{
		file: "mail",
		group: "brand",
		keys: ["mod mail"],
		purpose: "Mod mail, direct messages and the inbox.",
		refs: ["📬 in 11 places", "📨 in 5 places (mod mail, appeals, DM log)"],
		essential: false,
		draw: (c) =>
			part(c, [rect(24, 56, 208, 148, 24)], "cream", {
				inner: [ink("M40 76 L128 140 L216 76", 10, T.cream.shade)],
				shine: "M46 120 V96",
			}) + part(c, [circle(128, 142, 22)], "orange", { drop: 6 }),
	},
	{
		file: "bell",
		fit: 0.95,
		group: "brand",
		keys: ["notifications"],
		purpose: "The owners' notifications and reminders that ping.",
		refs: ["🔔 on /bot-notifications", "src/lib/notices"],
		essential: false,
		draw: (c) =>
			part(c, [circle(128, 210, 22)], "orange", { drop: 6 }) +
			part(c, [circle(128, 34, 14)], "yellow", { drop: 6 }) +
			part(c, [path("M128 40 C174 40 194 76 194 116 V154 L220 190 H36 L62 154 V116 C62 76 82 40 128 40 Z")], "yellow", {
				shine: "M84 136 V116 C84 98 92 82 104 74",
			}),
	},
	{
		file: "megaphone",
		group: "brand",
		keys: ["announce"],
		purpose: "Announcements and posts the bot makes for staff.",
		refs: ["📣 in 5 places (/announce, scheduled messages)"],
		essential: false,
		draw: (c) =>
			part(c, [line("M206 92 Q226 128 206 164", 14)], "orange", { drop: 5 }) +
			part(c, [rect(80, 140, 34, 72, 12, [-16, 97, 176])], "plum", { drop: 8 }) +
			part(c, [rounded([[60, 96], [182, 40], [182, 216], [60, 160]], 16)], "orange", { shine: "M88 110 L124 94" }) +
			part(c, [rect(26, 90, 48, 76, 16)], "plum", { drop: 8 }),
	},
	{
		file: "alert",
		group: "brand",
		keys: ["raid alert"],
		purpose: "Raid alerts, anti-nuke and anything urgent.",
		refs: ["🚨 in 7 places (raid protection, anti-nuke)"],
		essential: false,
		draw: (c) =>
			ink("M128 22 V40 M62 54 L74 68 M194 54 L182 68 M28 112 H46 M210 112 H228", 14, T.yellow.shade) +
			part(c, [path("M64 172 V124 A64 64 0 0 1 192 124 V172 Z")], "red", { shine: "M88 132 C88 110 98 96 112 88" }) +
			part(c, [rect(36, 168, 184, 54, 16)], "steel", { drop: 10 }),
	},
	{
		file: "trophy",
		group: "brand",
		keys: ["leaderboard"],
		purpose: "Leaderboards, winners and achievements.",
		refs: ["🏆 in 6 places (leaderboards, quests)"],
		essential: false,
		draw: (c) =>
			part(c, [line("M80 70 C28 70 34 138 92 132", 18), line("M176 70 C228 70 222 138 164 132", 18)], "yellow", { drop: 6 }) +
			part(c, [rect(110, 150, 36, 46, 8)], "yellow", { drop: 8 }) +
			part(c, [path("M70 44 H186 V100 C186 144 160 166 128 168 C96 166 70 144 70 100 Z")], "yellow", {
				shine: "M94 66 V104",
				inner: [star(128, 102, 28, 13, 5, 3).el.replace("/>", ` fill="${T.yellow.shine}"/>`)],
			}) +
			part(c, [rect(68, 190, 120, 40, 12)], "plum", { drop: 8 }),
	},

	// 3. Categories
	{
		file: "category_community",
		group: "category",
		keys: ["CATEGORIES.community"],
		purpose: "The Community category in /help and the dashboard's command list.",
		refs: ["src/config/categories.ts (community)", "categoryEmoji() in src/lib/info/helpPages.util.ts"],
		essential: true,
		draw: (c) =>
			part(c, [path("M120 210 C120 150 142 128 172 128 C204 128 226 150 226 210 Z")], "orange", { drop: 10 }) +
			part(c, [circle(172, 84, 34)], "orange", { drop: 10 }) +
			part(c, [path("M30 230 C30 168 58 144 100 144 C142 144 170 168 170 230 Z")], "green", { drop: 12 }) +
			part(c, [circle(100, 94, 42)], "green", { drop: 12, shine: "M76 90 A26 26 0 0 1 92 70" }),
	},
	{
		file: "category_economy",
		fit: 0.95,
		group: "category",
		keys: ["CATEGORIES.economy"],
		purpose: "The Economy category.",
		refs: ["src/config/categories.ts (economy)", "💰 in 12 places"],
		essential: true,
		draw: (c) =>
			part(c, [rounded([[88, 72], [100, 24], [128, 44], [156, 24], [168, 72]], 10)], "orange", { drop: 8 }) +
			part(c, [path("M128 80 C200 80 228 148 224 186 C220 222 190 236 128 236 C66 236 36 222 32 186 C28 148 56 80 128 80 Z")], "orange", {
				drop: 18,
				inner: [
					`<path d="${leafPath(112, 196, 1.15)}" fill="${T.yellow.shade}" transform="translate(0 6)"/>`,
					`<path d="${leafPath(112, 196, 1.15)}" fill="${T.yellow.base}"/>`,
				],
				shine: "M56 170 C58 140 70 116 88 102",
			}) +
			part(c, [rect(94, 70, 68, 22, 10)], "leather", { drop: 6 }),
	},
	{
		file: "category_fun",
		group: "category",
		keys: ["CATEGORIES.fun"],
		purpose: "The Fun category.",
		refs: ["src/config/categories.ts (fun)"],
		essential: true,
		draw: (c) =>
			`<g transform="rotate(14 166 100)">${part(c, [rect(114, 48, 104, 104, 24)], "pink", {
				drop: 10,
				inner: [dot(140, 74, 10, "#fff"), dot(166, 100, 10, "#fff"), dot(192, 126, 10, "#fff")],
			})}</g>` +
			`<g transform="rotate(-12 92 160)">${part(c, [rect(34, 102, 116, 116, 26)], "cream", {
				drop: 10,
				inner: [dot(66, 134, 11, INK), dot(118, 134, 11, INK), dot(66, 186, 11, INK), dot(118, 186, 11, INK)],
			})}</g>`,
	},
	{
		file: "category_games",
		fit: 0.9,
		group: "category",
		keys: ["CATEGORIES.games"],
		purpose: "The Games category.",
		refs: ["src/config/categories.ts (games)", "🎯 today"],
		essential: true,
		draw: (c) =>
			part(c, [path("M66 74 H190 C226 74 244 114 238 164 C232 210 198 216 182 192 L166 170 H90 L74 192 C58 216 24 210 18 164 C12 114 30 74 66 74 Z")], "indigo", {
				inner: [
					glyph("M78 104 V152 M54 128 H102", 16, T.indigo.shade),
					dot(174, 112, 12, T.yellow.base, T.indigo.shade, 5),
					dot(200, 140, 12, T.green.base, T.indigo.shade, 5),
				],
			}),
	},
	{
		file: "category_info",
		fit: 0.92,
		group: "category",
		keys: ["CATEGORIES.info"],
		purpose: "The Info category, help and docs.",
		refs: ["src/config/categories.ts (info)", "📚 in 4 places"],
		essential: true,
		draw: (c) =>
			part(c, [path("M128 226 C100 210 58 208 18 218 V70 C58 58 100 62 128 78 C156 62 198 58 238 70 V218 C198 208 156 210 128 226 Z")], "blue", { drop: 10 }) +
			part(c, [path("M128 74 C100 54 62 50 32 58 V196 C62 188 100 192 128 210 Z")], "cream", {
				drop: 8,
				inner: [ink("M54 92 C78 88 96 92 110 100 M54 124 C78 120 96 124 110 132 M54 156 C78 152 96 156 110 164", 8, T.cream.shade)],
			}) +
			part(c, [path("M128 74 C156 54 194 50 224 58 V196 C194 188 156 192 128 210 Z")], "cream", {
				drop: 8,
				inner: [ink("M146 100 C160 92 178 88 202 92 M146 132 C160 124 178 120 202 124 M146 164 C160 156 178 152 202 156", 8, T.cream.shade)],
			}),
	},
	{
		file: "category_levelling",
		fit: 0.96,
		group: "category",
		keys: ["CATEGORIES.levelling"],
		purpose: "The Levelling category, ranks and level-ups.",
		refs: ["src/config/categories.ts (levelling)", "📈 in 3 places"],
		essential: true,
		draw: (c) =>
			part(c, [rect(34, 170, 48, 60, 12)], "yellow", { drop: 8 }) +
			part(c, [rect(104, 138, 48, 92, 12)], "yellow", { drop: 8 }) +
			part(c, [rect(174, 100, 48, 130, 12)], "yellow", { drop: 8 }) +
			part(c, [line("M34 132 L96 82 L136 106 L196 46", 22), rounded([[220, 22], [222, 84], [160, 28]], 8)], "green", { drop: 8 }),
	},
	{
		file: "moderation",
		fit: 0.95,
		group: "category",
		keys: ["theme.emoji.moderation", "CATEGORIES.moderation"],
		purpose: "Moderation: the category, case posts and every sanction's embed. One shield for both.",
		refs: ["src/config/theme.ts (emoji.moderation)", "src/config/categories.ts (moderation)", "9 uses of theme.emoji.moderation", "🛡️ in 24 places"],
		essential: true,
		draw: (c) =>
			part(c, [path("M128 22 L218 54 V118 C218 180 180 220 128 238 C76 220 38 180 38 118 V54 Z")], "crimson", {
				inner: [
					`<path d="M128 22 L218 54 V118 C218 180 180 220 128 238 Z" fill="${T.crimson.shade}" opacity="0.55"/>`,
					`<path d="M128 56 L186 76 V120 C186 160 162 188 128 202 C94 188 70 160 70 120 V76 Z" fill="none" stroke="#fff" stroke-width="12" stroke-linejoin="round" opacity="0.9"/>`,
				],
			}),
	},
	{
		file: "category_music",
		group: "category",
		keys: ["CATEGORIES.music"],
		purpose: "The Music category and the player.",
		refs: ["src/config/categories.ts (music)", "🎵 in 6 places"],
		essential: true,
		draw: (c) =>
			part(
				c,
				[
					ellipse(76, 186, 34, 26, -20),
					ellipse(184, 164, 34, 26, -20),
					line("M104 180 V68 M212 158 V46", 18),
					rounded([[96, 54], [220, 30], [220, 70], [96, 94]], 10),
				],
				"purple",
				{ shine: "M56 182 A20 20 0 0 1 70 170" },
			),
	},
	{
		file: "category_settings",
		fit: 0.94,
		group: "category",
		keys: ["CATEGORIES.settings"],
		purpose: "The Settings category and every settings panel.",
		refs: ["src/config/categories.ts (settings)", "⚙️ in 4 places"],
		essential: true,
		draw: (c) => part(c, [gear(128, 128, 108, 8)], "steel", { holes: [circle(128, 128, 34)], shine: "M64 108 A66 66 0 0 1 96 70" }),
	},
	{
		file: "category_tickets",
		fit: 0.86,
		group: "category",
		keys: ["CATEGORIES.tickets"],
		purpose: "The Tickets category and ticket panels.",
		refs: ["src/config/categories.ts (tickets)", "🎫 in 5 places"],
		essential: true,
		draw: (c) =>
			`<g transform="rotate(-14 128 128)">${part(c, [rect(18, 66, 220, 124, 20)], "teal", {
				holes: [circle(18, 128, 24), circle(238, 128, 24)],
				inner: [ink("M170 84 V100 M170 120 V136 M170 156 V172", 10, T.teal.shade), star(100, 128, 34, 15, 5, 4).el.replace("/>", ' fill="#fff"/>')],
			})}</g>`,
	},
	{
		file: "category_giveaway",
		group: "category",
		keys: ["CATEGORIES.giveaway"],
		purpose: "The Giveaways category and giveaway posts.",
		refs: ["src/config/categories.ts (giveaway)", "🎁 today"],
		essential: true,
		draw: (c) =>
			part(c, [path("M128 82 C96 30 52 40 62 68 C70 88 104 86 128 82 Z"), path("M128 82 C160 30 204 40 194 68 C186 88 152 86 128 82 Z")], "yellow", { drop: 8 }) +
			part(c, [rect(44, 124, 168, 106, 16)], "pink", { inner: [`<rect x="110" y="110" width="36" height="130" fill="${T.yellow.base}"/>`] }) +
			part(c, [rect(28, 82, 200, 50, 14)], "pink", { drop: 10, inner: [`<rect x="108" y="70" width="40" height="70" fill="${T.yellow.base}"/>`] }),
	},
	{
		file: "category_feedback",
		fit: 0.94,
		group: "category",
		keys: ["CATEGORIES.developer"],
		purpose: "The Feedback category: /bug-report and /suggest.",
		refs: ["src/config/categories.ts (developer, labelled Feedback)", "💬 in 6 places"],
		essential: true,
		draw: (c) =>
			part(c, [rect(22, 36, 212, 150, 48), rounded([[60, 170], [48, 232], [118, 176]], 10)], "cream", {
				inner: [dot(84, 114, 15, T.orange.base, T.orange.shade, 5), dot(128, 114, 15, T.orange.base, T.orange.shade, 5), dot(172, 114, 15, T.orange.base, T.orange.shade, 5)],
				shine: "M46 112 V92 A28 28 0 0 1 70 64",
			}),
	},
	{
		file: "category_owner",
		fit: 0.9,
		group: "category",
		keys: ["CATEGORIES.owner"],
		purpose: "The Owner category, seen only by the bot's owners.",
		refs: ["src/config/categories.ts (owner)", "👑 in 2 places"],
		essential: true,
		draw: (c) =>
			part(c, [rounded([[30, 82], [84, 130], [128, 52], [172, 130], [226, 82], [204, 196], [52, 196]], 12)], "yellow", {
				inner: [dot(128, 150, 14, T.pink.base), dot(80, 162, 10, T.teal.base), dot(176, 162, 10, T.teal.base)],
				shine: "M70 150 L64 124",
			}) +
			part(c, [rect(48, 190, 160, 38, 12)], "yellow", { drop: 8 }) +
			part(c, [circle(30, 78, 14)], "yellow", { drop: 6 }) +
			part(c, [circle(128, 44, 14)], "yellow", { drop: 6 }) +
			part(c, [circle(226, 78, 14)], "yellow", { drop: 6 }),
	},
];

export const GROUPS = {
	core: "Core interface and status",
	brand: "Branding and features",
	category: "Categories",
};
