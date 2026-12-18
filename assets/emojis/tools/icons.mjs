// Every icon in the pack: what it draws, what it is for and where the bot would use it.
import { C, INK, bar, circle, dot, mark, path, poly, rect, ring } from "./kit.mjs";

export const GROUPS = {
	status: "Status",
	navigation: "Navigation and controls",
	identity: "Mangdroid and Mesos",
	feature: "Features",
	category: "Command categories",
};

const leaf = (x, y, s, colour) =>
	path(`M${x} ${y + s} Q${x} ${y} ${x + s} ${y} Q${x + s} ${y + s} ${x} ${y + s} Z`, colour);
const meso = (cx, cy, r) =>
	circle(cx, cy, r, C.orange) + circle(cx, cy, r * 0.71, C.yellow) + leaf(cx - r * 0.3, cy - r * 0.3, r * 0.6, C.green);
const chevron = (x, colour = C.orange, flip = false) => {
	const d = flip ? `M${x + 32} 30 L${x} 64 L${x + 32} 98` : `M${x} 30 L${x + 32} 64 L${x} 98`;
	return bar(d, colour, 22);
};
const MANGO = "M52 34 C80 24 108 46 106 76 C104 102 84 116 60 114 C36 112 22 94 24 72 C26 52 36 38 52 34 Z";
const PADLOCK_BODY = rect(26, 66, 76, 46, 14, C.orange) + dot(64, 84, 8) + mark("M64 86 L64 98", INK, 9);

export const ICONS = [
	// Status
	{
		file: "success",
		group: "status",
		keys: ["theme.emoji.success", "theme.emoji.tick", "theme.emoji.counting"],
		purpose: "Something worked: a saved setting, a finished action, a correct count.",
		refs: ["src/config/theme.ts (emoji.success, emoji.tick)", "6 uses of theme.emoji.success", "✅ in 22 places", "the counting game's reaction"],
		draw: () => circle(64, 64, 48, C.green) + mark("M42 66 L57 81 L86 48", C.cream),
	},
	{
		file: "error",
		group: "status",
		keys: ["theme.emoji.error"],
		purpose: "Something failed or was refused.",
		refs: ["src/config/theme.ts (emoji.error)", "5 uses of theme.emoji.error", "❌ in 7 places"],
		draw: () => circle(64, 64, 48, C.red) + mark("M48 48 L80 80 M80 48 L48 80", C.cream),
	},
	{
		file: "warning",
		group: "status",
		keys: ["theme.emoji.warning"],
		purpose: "Read this first: a risky change, a missing permission or a limit.",
		refs: ["src/config/theme.ts (emoji.warning)", "4 uses of theme.emoji.warning", "⚠️ in 37 places"],
		draw: () => path("M64 16 L114 104 L14 104 Z", C.yellow) + mark("M64 50 L64 74", INK, 13) + dot(64, 90, 7.5),
	},
	{
		file: "info",
		group: "status",
		keys: ["theme.emoji.info"],
		purpose: "A neutral note, a tip or an explanation.",
		refs: ["src/config/theme.ts (emoji.info)", "ℹ️ in help and notices"],
		draw: () => circle(64, 64, 48, C.blue) + dot(64, 42, 8.5, C.cream) + mark("M64 62 L64 88", C.cream),
	},
	{
		file: "maintenance",
		group: "status",
		keys: ["theme.emoji.maintenance"],
		purpose: "A command or feature is switched off for maintenance.",
		refs: ["src/config/theme.ts (emoji.maintenance)", "checkSwitchedOff in src/core/checks.ts", "🛠️ today"],
		draw: () =>
			path("M54 20 L74 20 L94 98 L34 98 Z", C.orange) +
			path("M44 56 L84 56 L89 76 L39 76 Z", C.cream) +
			rect(16, 96, 96, 16, 8, C.orange),
	},

	// Navigation and controls
	{
		file: "first",
		group: "navigation",
		keys: ["theme.emoji.first"],
		purpose: "Go to the first page.",
		refs: ["src/config/theme.ts (emoji.first)", "pageRow in src/lib/discord/components.util.ts"],
		draw: () => bar("M98 36 L70 64 L98 92", C.orange, 18) + bar("M32 32 L32 96", C.orange, 14),
	},
	{
		file: "previous",
		group: "navigation",
		keys: ["theme.emoji.previous"],
		purpose: "Go back a page.",
		refs: ["src/config/theme.ts (emoji.previous)", "pageRow and the /help pages"],
		draw: () => chevron(48, C.orange, true),
	},
	{
		file: "next",
		group: "navigation",
		keys: ["theme.emoji.next", "theme.emoji.arrow"],
		purpose: "Go forward a page; also a pointer in lists.",
		refs: ["src/config/theme.ts (emoji.next, emoji.arrow)", "pageRow and the /help pages"],
		draw: () => chevron(48),
	},
	{
		file: "last",
		group: "navigation",
		keys: ["theme.emoji.last"],
		purpose: "Go to the last page.",
		refs: ["src/config/theme.ts (emoji.last)", "pageRow in src/lib/discord/components.util.ts"],
		draw: () => bar("M30 36 L58 64 L30 92", C.orange, 18) + bar("M96 32 L96 96", C.orange, 14),
	},
	{
		file: "add",
		group: "navigation",
		keys: ["strings.tickets.manageEmoji"],
		purpose: "Add something: a member to a ticket, a song to the queue, a row to a list.",
		refs: ["src/config/strings.ts (tickets.manageEmoji)", "➕ in 5 places (music, tickets)"],
		draw: () => bar("M64 28 L64 100 M28 64 L100 64", C.green, 24),
	},
	{
		file: "remove",
		group: "navigation",
		keys: [],
		purpose: "Remove or delete something. Not an error: an action the reader chose.",
		refs: ["🗑️ and ➖ in panels (scheduled messages, notices, role menus)"],
		draw: () => bar("M28 64 L100 64", C.red, 24),
	},
	{
		file: "lock",
		group: "navigation",
		keys: ["strings.tickets.lockEmoji"],
		purpose: "Locked: a locked channel or ticket, or a Lock button.",
		refs: ["src/config/strings.ts (tickets.lockEmoji)", "🔒 in 9 places (channel tools, tickets)"],
		draw: () => bar("M46 68 L46 50 A18 18 0 0 1 82 50 L82 68", C.grey, 12) + PADLOCK_BODY,
	},
	{
		file: "unlock",
		group: "navigation",
		keys: ["strings.tickets.unlockEmoji"],
		purpose: "Unlocked: an Unlock button, or a channel opened again.",
		refs: ["src/config/strings.ts (tickets.unlockEmoji)", "🔓 in 2 places"],
		draw: () => bar("M82 68 L82 42 A18 18 0 0 0 46 42", C.grey, 12) + PADLOCK_BODY,
	},

	// Mangdroid and Mesos
	{
		file: "mangdroid",
		fit: 0.94,
		group: "identity",
		keys: [],
		purpose: "The bot itself: greetings, /bot info, the inviter greeting and the footer of the bot's own posts.",
		refs: ["inviterGreeting in src/lib/bot", "src/commands/info (bot info)", "<:mango:…> in theme.ts today"],
		draw: () =>
			path("M56 34 Q60 10 92 10 Q88 34 58 36 Z", C.green) +
			path(MANGO, C.orange) +
			rect(38, 62, 18, 20, 6, C.cream) +
			rect(74, 62, 18, 20, 6, C.cream),
	},
	{
		file: "meso",
		group: "identity",
		keys: ["theme.emoji.coin"],
		purpose: "The currency, Mesos: beside every balance, price, reward and payout.",
		refs: ["src/config/theme.ts (emoji.coin)", "balancePanel and leaderboardActions in src/lib/economy", "🪙 today"],
		draw: () => meso(64, 64, 48),
	},
	{
		file: "wallet",
		group: "identity",
		keys: ["theme.emoji.wallet"],
		purpose: "The wallet: Mesos in hand, which /rob can take.",
		refs: ["src/config/theme.ts (emoji.wallet)", "5 uses of theme.emoji.wallet"],
		draw: () =>
			circle(52, 38, 20, C.yellow) +
			rect(16, 42, 96, 68, 14, C.teal) +
			rect(70, 62, 42, 30, 10, C.cream) +
			dot(84, 77, 6.5),
	},
	{
		file: "bank",
		group: "identity",
		keys: ["theme.emoji.bank"],
		purpose: "The bank: Mesos kept safe from /rob.",
		refs: ["src/config/theme.ts (emoji.bank)", "5 uses of theme.emoji.bank", "/bank deposit and withdraw"],
		draw: () =>
			rect(30, 56, 16, 38, 4, C.cream) +
			rect(56, 56, 16, 38, 4, C.cream) +
			rect(82, 56, 16, 38, 4, C.cream) +
			path("M14 54 L64 16 L114 54 Z", C.blue) +
			circle(64, 40, 9, C.yellow) +
			rect(16, 94, 96, 18, 6, C.blue),
	},
	{
		file: "level_up",
		fit: 0.94,
		group: "identity",
		keys: ["theme.emoji.confetti", "category: levelling"],
		purpose: "A level gained, and the Levelling category.",
		refs: ["src/config/theme.ts (emoji.confetti)", "the level-up message in src/lib/levelling/levelling.util.ts", "src/config/categories.ts (levelling)", "📈 in 3 places"],
		draw: () => bar("M64 102 L64 30 M32 60 L64 28 L96 60", C.purple, 22),
	},

	// Features
	{
		file: "audit_log",
		group: "feature",
		keys: ["theme.emoji.auditLog"],
		purpose: "The audit log, cases and change records.",
		refs: ["src/config/theme.ts (emoji.auditLog)", "src/lib/moderation/auditLog.util.ts", "📋 in 4 places", "📜 in 4 places"],
		draw: () =>
			rect(26, 22, 76, 92, 12, C.cream) +
			rect(46, 12, 36, 20, 8, C.grey) +
			mark("M44 56 L84 56 M44 74 L84 74 M44 92 L68 92", INK, 9),
	},
	{
		file: "verified",
		group: "feature",
		keys: ["theme.emoji.verify"],
		purpose: "Verification: the Verify button and its panel.",
		refs: ["src/config/theme.ts (emoji.verify)", "src/lib/settings/verifyActions.util.ts"],
		draw: () => poly(ring(64, 64, [50, 41], 10), C.teal) + mark("M44 66 L58 80 L84 50", C.cream),
	},
	{
		file: "star",
		group: "feature",
		keys: [],
		purpose: "The starboard, favourites and highlights.",
		refs: ["⭐ in 20 places (starboard, quests, shop)", "src/lib/starboard/starboard.constants.ts"],
		draw: () => poly(ring(64, 68, [52, 23], 5), C.yellow),
	},
	{
		file: "mail",
		group: "feature",
		keys: [],
		purpose: "Mod mail, appeals and direct messages.",
		refs: ["📬 in 11 places", "📨 in 5 places (mod mail, appeals, DM log)"],
		draw: () => rect(14, 30, 100, 70, 12, C.cream) + mark("M24 42 L64 72 L104 42", INK, 8),
	},
	{
		file: "trophy",
		group: "feature",
		keys: [],
		purpose: "Leaderboards, winners and achievements.",
		refs: ["🏆 in 6 places (leaderboards, quests)"],
		draw: () =>
			bar("M38 34 C16 34 16 64 44 64 M90 34 C112 34 112 64 84 64", C.yellow, 9) +
			rect(56, 74, 16, 22, 4, C.yellow) +
			path("M34 18 L94 18 L94 44 C94 66 80 80 64 80 C48 80 34 66 34 44 Z", C.yellow) +
			rect(34, 94, 60, 18, 6, C.orange),
	},
	{
		file: "clock",
		group: "feature",
		keys: [],
		purpose: "Time: reminders, scheduled posts and cooldowns.",
		refs: ["⏰ in 7 places (reminders, scheduled messages, cooldowns)"],
		draw: () => circle(64, 64, 48, C.cream) + mark("M64 64 L64 36 M64 64 L84 76", INK, 10) + dot(64, 64, 8),
	},

	// Command categories
	{
		file: "category_community",
		group: "category",
		keys: ["category: community"],
		purpose: "The Community category.",
		refs: ["src/config/categories.ts (community)", "categoryEmoji() in src/lib/info/helpPages.util.ts"],
		draw: () =>
			circle(84, 38, 16, C.teal) +
			path("M62 100 C62 74 72 62 86 62 C102 62 112 74 112 100 Z", C.teal) +
			circle(50, 46, 19, C.green) +
			path("M16 112 C16 84 30 72 50 72 C70 72 84 84 84 112 Z", C.green),
	},
	{
		file: "category_economy",
		group: "category",
		keys: ["category: economy"],
		purpose: "The Economy category: a bag of Mesos.",
		refs: ["src/config/categories.ts (economy)", "💰 in 12 places"],
		draw: () =>
			path("M44 16 Q64 28 84 16 L74 44 L54 44 Z", C.orange) +
			path("M50 44 C18 62 14 114 64 114 C114 114 110 62 78 44 Z", C.orange) +
			rect(46, 38, 36, 14, 7, C.green) +
			leaf(50, 66, 28, C.green),
	},
	{
		file: "category_fun",
		fit: 0.94,
		group: "category",
		keys: ["category: fun"],
		purpose: "The Fun category.",
		refs: ["src/config/categories.ts (fun)", "🎮 today"],
		draw: () =>
			path("M36 38 L92 38 C112 38 118 60 116 80 C114 98 98 102 88 90 L80 80 L48 80 L40 90 C30 102 14 98 12 80 C10 60 16 38 36 38 Z", C.purple) +
			mark("M38 50 L38 70 M28 60 L48 60", C.cream, 9) +
			dot(88, 54, 6.5, C.cream) +
			dot(98, 66, 6.5, C.cream),
	},
	{
		file: "category_games",
		group: "category",
		keys: ["category: games"],
		purpose: "The Games category.",
		refs: ["src/config/categories.ts (games)", "🎯 today"],
		draw: () =>
			`<g transform="rotate(-12 64 64)">${rect(22, 22, 84, 84, 18, C.cream)}</g>` +
			dot(44, 46, 8) +
			dot(64, 64, 8) +
			dot(84, 82, 8),
	},
	{
		file: "category_info",
		group: "category",
		keys: ["category: info"],
		purpose: "The Info category.",
		refs: ["src/config/categories.ts (info)", "📚 in 4 places"],
		draw: () =>
			rect(36, 22, 70, 90, 10, C.cream) +
			rect(22, 16, 70, 90, 10, C.indigo) +
			rect(38, 34, 38, 14, 6, C.cream),
	},
	{
		file: "shield",
		group: "category",
		keys: ["theme.emoji.moderation", "category: moderation"],
		purpose: "Moderation: warnings, cases, bans, raid protection and the Moderation category.",
		refs: ["src/config/theme.ts (emoji.moderation)", "src/config/categories.ts (moderation)", "9 uses of theme.emoji.moderation", "🛡️ in 24 places"],
		draw: () =>
			path("M64 14 L106 28 L106 58 C106 88 88 106 64 116 C40 106 22 88 22 58 L22 28 Z", C.red),
	},
	{
		file: "category_music",
		group: "category",
		keys: ["category: music"],
		purpose: "The Music category and the player.",
		refs: ["src/config/categories.ts (music)", "🎵 in 6 places"],
		draw: () =>
			bar("M76 92 L76 26 Q96 34 98 54", C.pink, 14) +
			`<ellipse cx="56" cy="92" rx="22" ry="17" transform="rotate(-18 56 92)" fill="${C.pink}" stroke="${INK}" stroke-width="8"/>`,
	},
	{
		file: "category_settings",
		group: "category",
		keys: ["category: settings"],
		purpose: "The Settings category and settings panels.",
		refs: ["src/config/categories.ts (settings)", "⚙️ in 4 places"],
		draw: () => poly(ring(64, 64, [50, 50, 38, 38], 8, -101), C.grey) + circle(64, 64, 15, C.cream),
	},
	{
		file: "category_tickets",
		group: "category",
		keys: ["category: tickets"],
		purpose: "The Tickets category and ticket panels.",
		refs: ["src/config/categories.ts (tickets)", "🎫 in 5 places"],
		draw: () =>
			path("M24 32 H104 Q112 32 112 40 V52 A12 12 0 0 0 112 76 V88 Q112 96 104 96 H24 Q16 96 16 88 V76 A12 12 0 0 0 16 52 V40 Q16 32 24 32 Z", C.teal) +
			mark("M82 46 L82 82", C.cream, 8).replace('stroke-linecap="round"', 'stroke-linecap="round" stroke-dasharray="0 14"'),
	},
	{
		file: "category_giveaway",
		group: "category",
		keys: ["category: giveaway"],
		purpose: "The Giveaways category.",
		refs: ["src/config/categories.ts (giveaway)", "🎁 today", "🎉 in 5 places"],
		draw: () =>
			bar("M64 38 C50 14 30 22 40 36 C46 42 56 40 64 38 C72 40 82 42 88 36 C98 22 78 14 64 38", C.yellow, 8) +
			rect(22, 58, 84, 54, 8, C.pink) +
			rect(14, 38, 100, 24, 8, C.pink) +
			rect(54, 38, 20, 74, 2, C.yellow),
	},
	{
		file: "category_feedback",
		group: "category",
		keys: ["category: developer (Feedback)"],
		purpose: "The Feedback category: /bug-report and /suggest.",
		refs: ["src/config/categories.ts (developer, labelled Feedback)", "💬 in 6 places"],
		draw: () =>
			path("M30 20 H98 Q114 20 114 36 V76 Q114 92 98 92 H58 L34 112 L38 92 H30 Q14 92 14 76 V36 Q14 20 30 20 Z", C.purple) +
			dot(42, 56, 8, C.cream) +
			dot(64, 56, 8, C.cream) +
			dot(86, 56, 8, C.cream),
	},
	{
		file: "category_owner",
		group: "category",
		keys: ["category: owner"],
		purpose: "The Owner category and owner-only notices.",
		refs: ["src/config/categories.ts (owner)", "👑 in 2 places"],
		draw: () =>
			path("M16 36 L42 64 L64 24 L86 64 L112 36 L102 92 L26 92 Z", C.yellow) + rect(24, 90, 80, 20, 6, C.orange),
	},
];
