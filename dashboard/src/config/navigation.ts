import { type AccessArea, type BotFeature, isAccessArea, type ReviewableServer, screenIsOff } from "@testify/shared";
import {
	ClipboardList,
	Activity,
	ArchiveRestore,
	Ban,
	Bell,
	BookOpen,
	Cake,
	CalendarClock,
	CalendarDays,
	ChartColumn,
	ChartLine,
	LayoutGrid,
	ScrollText,
	Shield,
	ShieldAlert,
	Scale,
	Siren,
	UserCog,
	Server,
	ShieldCheck,
	ShieldHalf,
	Pin,
	SlidersHorizontal,
	ChartPie,
	Coins,
	MessagesSquare,
	FileCode,
	Terminal,
	TrendingUp,
	TriangleAlert,
	Users,
	UserPlus,
	MessageSquareReply,
	Megaphone,
	Music,
	LifeBuoy,
	Lightbulb,
	ListChecks,
	Lock,
	Mailbox,
	Mails,
	Ticket,
	type LucideIcon,
	Gauge,
	Hash,
	Filter,
	Gavel,
	History,
	Inbox,
	KeyRound,
	Landmark,
	Gift,
	Gem,
	Sparkles,
	Star,
	Volume2,
	Wallet,
} from "lucide-react";
import { type TranslationKey } from "@/i18n";

export interface NavItem {
	to: string;
	labelKey: TranslationKey;
	icon: LucideIcon;
	hintKey?: TranslationKey;
	exact?: boolean;
	/** Another address this entry stands for, so it is marked as the current page there too. */
	also?: string;
	badge?: { kind: "inbox"; guildId: string } | { kind: "reviews"; count: number };
}

export interface NavSection {
	labelKey: TranslationKey;
	icon: LucideIcon;
	items: NavItem[];
}

export interface NavGroup {
	heading?: string;
	headingKey?: TranslationKey;
	guildId?: string;
	items: NavItem[];
	sections?: NavSection[];
}

export interface NavAudience {
	/** `areas` is null, or absent, for somebody who sees every screen of the server. */
	guild: { id: string; name: string; areas?: readonly AccessArea[] | null } | undefined;
	isOwner: boolean;
	/** The server's owner, its admins and the bot's owners, who decide who else may use its dashboard. */
	mayGrant?: boolean | undefined;
	/** Their screens are left out, since the bot does none of what they set up. */
	featuresOff?: ReadonlySet<BotFeature> | undefined;
	/** The servers whose applications the reader may review; nobody else is offered the page. */
	reviews?: readonly ReviewableServer[] | undefined;
	/** The servers the reader can open here. One they only review for is not among them, so it gets a heading of its own. */
	guilds?: readonly { id: string; botPresent: boolean }[] | undefined;
}

/** Whether somebody given only `areas` may open this path; their overview always, and a granted screen's pages. */
export function mayOpen(pathname: string, guildId: string, areas: readonly AccessArea[] | null | undefined): boolean {
	const base = `/guilds/${guildId}`;
	if (areas === null || areas === undefined) return pathname === base || pathname.startsWith(`${base}/`);
	if (pathname === base || pathname === `${base}/`) return true;
	if (!pathname.startsWith(`${base}/`)) return false;

	const screen = pathname.slice(base.length + 1).split("/")[0] ?? "";
	return isAccessArea(screen) && areas.includes(screen);
}

/** Past this many, one entry to the list of them, or the bot's owner would scroll past a heading for every server. */
const MOST_REVIEW_HEADINGS = 5;

/** The way in for a reviewer the server's own Applications screen would refuse. */
function reviewItem(to: string, waiting: number): NavItem {
	return {
		to,
		labelKey: "nav.applications",
		icon: ClipboardList,
		hintKey: "nav.reviewApplicationsHint",
		exact: false,
		badge: { kind: "reviews", count: waiting },
	};
}

export function navigationFor({
	guild,
	isOwner,
	mayGrant = false,
	featuresOff,
	reviews = [],
	guilds = [],
}: NavAudience): NavGroup[] {
	const guildCommands = guild !== undefined && mayOpen(`/guilds/${guild.id}/commands`, guild.id, guild.areas);
	let groups: NavGroup[] = [
		{
			items: [
				{ to: "/guilds", labelKey: "nav.servers", icon: LayoutGrid, hintKey: "nav.serversHint" },
				{
					to: guildCommands ? `/guilds/${guild.id}/commands` : "/commands",
					labelKey: "nav.commands",
					icon: Terminal,
					hintKey: guildCommands ? "nav.commandsHintGuild" : "nav.commandsHintAll",
				},
				{ to: "/status", labelKey: "nav.status", icon: Activity, hintKey: "nav.statusHint" },
				{ to: "/notifications", labelKey: "nav.notifications", icon: Bell, hintKey: "nav.notificationsHint" },
				{ to: "/help", labelKey: "nav.help", icon: LifeBuoy, hintKey: "nav.helpHint" },
				{ to: "/docs", labelKey: "nav.docs", icon: BookOpen, hintKey: "nav.docsHint", exact: false },
				{ to: "/source-code", labelKey: "nav.source", icon: FileCode, hintKey: "nav.sourceHint", exact: false },
			],
		},
	];

	const reviewing = guild === undefined ? undefined : reviews.find(({ id }) => id === guild.id);

	if (guild !== undefined) {
		const at = (path: string): string => `/guilds/${guild.id}${path}`;
		groups.push({
			heading: guild.name,
			guildId: guild.id,
			items: [
				{ to: at(""), labelKey: "nav.overview", icon: Server, hintKey: "nav.overviewHint" },
				{
					to: at("/inbox"),
					labelKey: "nav.inbox",
					icon: Inbox,
					hintKey: "nav.inboxHint",
					badge: { kind: "inbox", guildId: guild.id },
				},
				{ to: at("/week"), labelKey: "nav.week", icon: CalendarDays, hintKey: "nav.weekHint" },
				{ to: at("/channels"), labelKey: "nav.channels", icon: Hash, hintKey: "nav.channelsHint", exact: false },
				{ to: at("/members"), labelKey: "nav.members", icon: Users, hintKey: "nav.membersHint", exact: false },
				{ to: at("/roles"), labelKey: "nav.roles", icon: Shield, hintKey: "nav.rolesHint", exact: false },
				{ to: at("/settings"), labelKey: "nav.settings", icon: SlidersHorizontal, hintKey: "nav.settingsHint" },
				{ to: at("/backup"), labelKey: "nav.backup", icon: ArchiveRestore, hintKey: "nav.backupHint" },
			],
			sections: [
				{
					labelKey: "nav.community",
					icon: Users,
					items: [
						{ to: at("/welcome"), labelKey: "nav.welcome", icon: UserPlus, hintKey: "nav.welcomeHint" },
						{ to: at("/birthdays"), labelKey: "nav.birthdays", icon: Cake, hintKey: "nav.birthdaysHint" },
						{ to: at("/levelling"), labelKey: "nav.levelling", icon: TrendingUp, hintKey: "nav.levellingHint" },
						{ to: at("/role-menus"), labelKey: "nav.roleMenus", icon: ListChecks, hintKey: "nav.roleMenusHint" },
						{ to: at("/ideas"), labelKey: "nav.ideas", icon: Lightbulb, hintKey: "nav.ideasHint" },
						{ to: at("/starboard"), labelKey: "nav.starboard", icon: Star, hintKey: "nav.starboardHint" },
						{ to: at("/temp-voice"), labelKey: "nav.tempVoice", icon: Volume2, hintKey: "nav.tempVoiceHint" },
					],
				},
				{
					labelKey: "nav.messages",
					icon: MessagesSquare,
					items: [
						{
							to: at("/announcements"),
							labelKey: "nav.announcements",
							icon: Megaphone,
							hintKey: "nav.announcementsHint",
						},
						{
							to: at("/scheduled-messages"),
							labelKey: "nav.scheduled",
							icon: CalendarClock,
							hintKey: "nav.scheduledHint",
						},
						{ to: at("/sticky"), labelKey: "nav.sticky", icon: Pin, hintKey: "nav.stickyHint" },
						{
							to: at("/auto-responders"),
							labelKey: "nav.autoResponders",
							icon: MessageSquareReply,
							hintKey: "nav.autoRespondersHint",
						},
					],
				},
				{
					labelKey: "nav.moderation",
					icon: Gavel,
					items: [
						{ to: at("/automod"), labelKey: "nav.automod", icon: ShieldAlert, hintKey: "nav.automodHint" },
						{ to: at("/word-filter"), labelKey: "nav.wordFilter", icon: Filter, hintKey: "nav.wordFilterHint" },
						{ to: at("/raid-protection"), labelKey: "nav.raid", icon: Siren, hintKey: "nav.raidHint" },
						{ to: at("/staff"), labelKey: "nav.staff", icon: UserCog, hintKey: "nav.staffHint" },
						{ to: at("/anti-nuke"), labelKey: "nav.antiNuke", icon: ShieldHalf, hintKey: "nav.antiNukeHint" },
						{ to: at("/warnings"), labelKey: "nav.warnings", icon: TriangleAlert, hintKey: "nav.warningsHint" },
						{ to: at("/cases"), labelKey: "nav.cases", icon: Gavel, hintKey: "nav.casesHint" },
						{ to: at("/bans"), labelKey: "nav.bans", icon: Ban, hintKey: "nav.bansHint" },
						{ to: at("/appeals"), labelKey: "nav.appeals", icon: Scale, hintKey: "nav.appealsHint" },
						{
							to: at("/applications"),
							labelKey: "nav.applications",
							icon: ClipboardList,
							hintKey: "nav.applicationsHint",
							also: `/applications/${guild.id}`,
							...(reviewing === undefined ? {} : { badge: { kind: "reviews", count: reviewing.waiting } }),
						},
						{ to: at("/modmail"), labelKey: "nav.modmail", icon: Mails, hintKey: "nav.modmailHint" },
						{ to: at("/channel-tools"), labelKey: "nav.channelTools", icon: Lock, hintKey: "nav.channelToolsHint" },
						{ to: at("/tickets"), labelKey: "nav.tickets", icon: LifeBuoy, hintKey: "nav.ticketsHint" },
						{ to: at("/audit-log"), labelKey: "nav.auditLog", icon: ScrollText, hintKey: "nav.auditLogHint" },
						{ to: at("/changes"), labelKey: "nav.changes", icon: History, hintKey: "nav.changesHint" },
					],
				},
				{
					labelKey: "nav.stats",
					icon: ChartPie,
					items: [
						{ to: at("/insights"), labelKey: "nav.insights", icon: ChartLine, hintKey: "nav.insightsHint" },
						{ to: at("/invites"), labelKey: "nav.invites", icon: Mailbox, hintKey: "nav.invitesHint" },
						{
							to: at("/member-count"),
							labelKey: "nav.memberCount",
							icon: ChartColumn,
							hintKey: "nav.memberCountHint",
						},
						{ to: at("/bot-stats"), labelKey: "nav.botStats", icon: Gauge, hintKey: "nav.botStatsHint" },
					],
				},
				{
					labelKey: "nav.economy",
					icon: Coins,
					items: [
						{ to: at("/economy"), labelKey: "nav.economyRates", icon: Wallet, hintKey: "nav.economyRatesHint" },
						{ to: at("/live-economy"), labelKey: "nav.liveEconomy", icon: ChartLine, hintKey: "nav.liveEconomyHint" },
						{ to: at("/money"), labelKey: "nav.money", icon: Landmark, hintKey: "nav.moneyHint" },
						{ to: at("/treasure"), labelKey: "nav.treasure", icon: Gem, hintKey: "nav.treasureHint" },
						{ to: at("/lottery"), labelKey: "nav.lottery", icon: Ticket, hintKey: "nav.lotteryHint" },
					],
				},
				{
					labelKey: "nav.entertainment",
					icon: Sparkles,
					items: [
						{ to: at("/music"), labelKey: "nav.music", icon: Music, hintKey: "nav.musicHint" },
						{ to: at("/giveaways"), labelKey: "nav.giveaways", icon: Gift, hintKey: "nav.giveawaysHint" },
					],
				},
			],
		});
	}

	const own = groups.find((group) => guild !== undefined && group.guildId === guild.id);
	if (guild !== undefined && own !== undefined && mayGrant) {
		own.items.push({
			to: `/guilds/${guild.id}/access`,
			labelKey: "nav.access",
			icon: KeyRound,
			hintKey: "nav.accessHint",
		});
	}

	if (guild?.areas !== null && guild?.areas !== undefined) {
		const areas = guild.areas;
		const own = groups.filter((candidate) => candidate.guildId === guild.id);
		keepOnly(own, (item) => mayOpen(item.to, guild.id, areas));
		if (reviewing !== undefined && !mayOpen(`/guilds/${guild.id}/applications`, guild.id, areas)) {
			own[0]?.items.push(reviewItem(`/applications/${guild.id}`, reviewing.waiting));
		}
	}

	const reachable = new Set(guilds.filter(({ botPresent }) => botPresent).map(({ id }) => id));
	const reviewOnly = reviews.filter(({ id }) => id !== guild?.id && !reachable.has(id));
	if (reviewOnly.length > MOST_REVIEW_HEADINGS) {
		const waiting = reviewOnly.reduce((sum, server) => sum + server.waiting, 0);
		groups[0]?.items.push(reviewItem("/applications", waiting));
	} else {
		for (const { id, name, waiting } of reviewOnly) {
			groups.push({ heading: name, guildId: id, items: [reviewItem(`/applications/${id}`, waiting)] });
		}
	}

	if (featuresOff !== undefined && featuresOff.size > 0) {
		keepOnly(groups, (item) => screenIsOff(featuresOff, item.to) === null);
		groups = groups.filter((group) => group.items.length > 0 || (group.sections ?? []).length > 0);
	}

	if (isOwner) {
		groups.push({
			headingKey: "nav.bot",
			items: [{ to: "/owner", labelKey: "nav.owner", icon: ShieldCheck, hintKey: "nav.ownerHint" }],
		});
	}

	return groups;
}

/** Drops every item `keep` refuses, and any section left empty by it. */
function keepOnly(groups: readonly NavGroup[], keep: (item: NavItem) => boolean): void {
	for (const group of groups) {
		group.items = group.items.filter(keep);
		group.sections = (group.sections ?? [])
			.map((section) => ({ ...section, items: section.items.filter(keep) }))
			.filter((section) => section.items.length > 0);
	}
}

export function allNavItems(groups: NavGroup[]): NavItem[] {
	return groups.flatMap((group) => [...group.items, ...(group.sections ?? []).flatMap((section) => section.items)]);
}

export function itemHolds({ to, exact = true, also }: NavItem, pathname: string): boolean {
	const within = (base: string): boolean => pathname === base || pathname.startsWith(`${base}/`);
	return (exact ? pathname.replace(/\/+$/, "") === to : within(to)) || (also !== undefined && within(also));
}

export function sectionHolds(section: NavSection, pathname: string): boolean {
	return section.items.some((item) => itemHolds(item, pathname));
}
