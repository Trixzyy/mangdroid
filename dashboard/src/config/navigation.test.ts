import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BOT_FEATURE_KEYS, BOT_FEATURES, screenIsOff, switchedOff } from "@testify/shared";
import { allNavItems, navigationFor, type NavAudience, sectionHolds } from "@/config/navigation";

const guild = { id: "900000000000000001", name: "Testify HQ" };

function pathsFor(audience: NavAudience): string[] {
	return allNavItems(navigationFor(audience)).map((item) => item.to);
}

describe("navigationFor", () => {
	/** A screen reachable only from a section would be missed by every consumer that reads this list flat. */
	it("counts the screens inside sections as navigation too", () => {
		const [, guildGroup] = navigationFor({ guild, isOwner: false });
		const inSections = (guildGroup?.sections ?? []).flatMap((section) => section.items.map((item) => item.to));

		expect(inSections.length).toBeGreaterThan(0);
		expect(pathsFor({ guild, isOwner: false })).toEqual(expect.arrayContaining(inSections));
	});

	/** Every other screen refuses somebody given part of a server, so the sidebar offers only what opens for them. */
	it("shows somebody given access their screens alone, the bot-wide command list, and no Access panel", () => {
		const paths = pathsFor({ guild: { ...guild, areas: ["members", "bans", "giveaways"] }, isOwner: false });
		const prefix = `/guilds/${guild.id}`;

		expect(paths.filter((path) => path.startsWith(prefix)).map((path) => path.slice(prefix.length) || "/")).toEqual([
			"/",
			"/members",
			"/bans",
			"/giveaways",
		]);
		expect(paths).toContain("/commands");
	});

	/** Handing out screens is the admins' to do, so nobody else is even shown the way to it. */
	it("offers the Access panel only to somebody who may hand screens out", () => {
		expect(pathsFor({ guild, isOwner: false, mayGrant: true })).toContain(`/guilds/${guild.id}/access`);
		expect(pathsFor({ guild, isOwner: false })).not.toContain(`/guilds/${guild.id}/access`);
	});

	/** The console 404s for anyone else, so offering the link would only be a dead end. */
	it("shows the owner console to an owner and nobody else", () => {
		expect(pathsFor({ guild: undefined, isOwner: true })).toContain("/owner");
		expect(pathsFor({ guild: undefined, isOwner: false })).not.toContain("/owner");
	});

	describe("applications to review", () => {
		const here = { id: guild.id, name: guild.name, iconUrl: null, waiting: 2 };
		const elsewhere = { id: "1", name: "One", iconUrl: null, waiting: 3 };
		const guilds = [{ id: guild.id, botPresent: true }];
		const entries = (audience: Partial<NavAudience>) =>
			navigationFor({ guild, guilds, isOwner: false, ...audience }).flatMap((group) =>
				allNavItems([group])
					.filter((item) => item.labelKey === "nav.applications")
					.map((item) => ({ heading: group.heading, to: item.to, badge: item.badge })),
			);

		it("counts what waits on the server's own Applications screen, and nowhere else, for a manager", () => {
			expect(entries({ reviews: [here] })).toEqual([
				{ heading: guild.name, to: `/guilds/${guild.id}/applications`, badge: { kind: "reviews", count: 2 } },
			]);
			expect(entries({ guild: undefined, reviews: [here] })).toEqual([]);
		});

		/** Staff who manage nothing have no server to choose, so without a heading of its own they would lose the page. */
		it("gives a server the reader only reviews for its own heading, whichever server is open", () => {
			const own = { heading: "One", to: "/applications/1", badge: { kind: "reviews", count: 3 } };

			expect(entries({ guild: undefined, guilds: [], reviews: [elsewhere] })).toEqual([own]);
			expect(entries({ reviews: [elsewhere] })).toContainEqual(own);
			expect(entries({ guild: undefined, guilds: [{ id: "1", botPresent: false }], reviews: [elsewhere] })).toEqual([
				own,
			]);
		});

		it("leads a reviewer given other screens of the server to the page that opens for them", () => {
			expect(entries({ guild: { ...guild, areas: ["members"] }, reviews: [here] })).toEqual([
				{ heading: guild.name, to: `/applications/${guild.id}`, badge: { kind: "reviews", count: 2 } },
			]);
			expect(entries({ guild: { ...guild, areas: ["members"] } })).toEqual([]);
		});

		it("offers the list of servers once there would be a heading for too many", () => {
			const many = Array.from({ length: 6 }, (_, index) => ({ ...elsewhere, id: String(index + 1) }));

			expect(entries({ guild: undefined, guilds: [], reviews: many })).toEqual([
				{ heading: undefined, to: "/applications", badge: { kind: "reviews", count: 18 } },
			]);
		});

		it("leaves no heading behind when applications are switched off", () => {
			const groups = navigationFor({
				guild,
				guilds,
				isOwner: false,
				reviews: [here, elsewhere],
				featuresOff: switchedOff(["applications"]).off,
			});

			expect(groups.map((group) => group.heading)).toEqual([undefined, guild.name]);
		});

		/** An application opens at `/applications/…` for a manager too, and the menu has to say where that is. */
		it("marks the server's Applications screen while one of its applications is open", () => {
			const [, guildGroup] = navigationFor({ guild, isOwner: false });
			const moderation = guildGroup?.sections?.find((section) => section.labelKey === "nav.moderation");

			expect(sectionHolds(moderation as never, `/applications/${guild.id}/abc`)).toBe(true);
			expect(sectionHolds(moderation as never, "/applications/1/abc")).toBe(false);
		});
	});

	/** The heading is how anybody knows which server the settings under it belong to. */
	it("puts the server's screens under its name", () => {
		const groups = navigationFor({ guild, isOwner: false });

		expect(groups[0]?.heading).toBeUndefined();
		expect(groups[1]?.heading).toBe("Testify HQ");
	});

	/** A collapsed section opens on arrival when the page is one of its own, and stays shut for any other. */
	it("opens a section for its own screens and no others", () => {
		const [, guildGroup] = navigationFor({ guild, isOwner: false });
		const moderation = (guildGroup?.sections ?? []).find((section) => section.labelKey === "nav.moderation");

		expect(moderation).toBeDefined();
		expect(sectionHolds(moderation as never, `/guilds/${guild.id}/cases`)).toBe(true);
		expect(sectionHolds(moderation as never, `/guilds/${guild.id}/welcome`)).toBe(false);
	});

	/** Help articles, bookmarks and quick search all name these paths, so regrouping must never drop one. */
	it("keeps every server screen reachable", () => {
		const prefix = `/guilds/${guild.id}`;
		const screens = pathsFor({ guild, isOwner: false })
			.filter((path) => path.startsWith(prefix))
			.map((path) => path.slice(prefix.length) || "/")
			.sort();

		expect(screens).toEqual(
			[
				"/",
				"/announcements",
				"/appeals",
				"/applications",
				"/audit-log",
				"/auto-responders",
				"/automod",
				"/bans",
				"/backup",
				"/birthdays",
				"/bot-stats",
				"/cases",
				"/changes",
				"/channel-tools",
				"/commands",
				"/channels",
				"/economy",
				"/live-economy",
				"/money",
				"/giveaways",
				"/ideas",
				"/inbox",
				"/insights",
				"/invites",
				"/levelling",
				"/lottery",
				"/member-count",
				"/members",
				"/modmail",
				"/music",
				"/raid-protection",
				"/role-menus",
				"/roles",
				"/scheduled-messages",
				"/settings",
				"/staff",
				"/anti-nuke",
				"/starboard",
				"/sticky",
				"/temp-voice",
				"/tickets",
				"/treasure",
				"/warnings",
				"/week",
				"/welcome",
				"/word-filter",
			].sort(),
		);
	});

	/** A feature is looked for under what it is for, so no section is a catch-all and each holds only its own. */
	it("puts each feature page under the section its purpose names", () => {
		const [, guildGroup] = navigationFor({ guild, isOwner: false });
		const prefix = `/guilds/${guild.id}`;
		const sections = Object.fromEntries(
			(guildGroup?.sections ?? []).map((section) => [
				section.labelKey,
				section.items.map((item) => item.to.slice(prefix.length)).sort(),
			]),
		);

		expect(sections).toEqual({
			"nav.community": ["/birthdays", "/ideas", "/levelling", "/role-menus", "/starboard", "/temp-voice", "/welcome"],
			"nav.messages": ["/announcements", "/auto-responders", "/scheduled-messages", "/sticky"],
			"nav.moderation": [
				"/anti-nuke",
				"/appeals",
				"/applications",
				"/audit-log",
				"/automod",
				"/bans",
				"/cases",
				"/changes",
				"/channel-tools",
				"/modmail",
				"/raid-protection",
				"/staff",
				"/tickets",
				"/warnings",
				"/word-filter",
			],
			"nav.stats": ["/bot-stats", "/insights", "/invites", "/member-count"],
			"nav.economy": ["/economy", "/live-economy", "/lottery", "/money", "/treasure"],
			"nav.entertainment": ["/giveaways", "/music"],
		});
	});

	/** A heading over a single screen is a click that leads nowhere new, and says the grouping has gone wrong. */
	it("gives every section more than one screen", () => {
		const [, guildGroup] = navigationFor({ guild, isOwner: false });

		for (const section of guildGroup?.sections ?? []) {
			expect(section.items.length).toBeGreaterThan(1);
		}
	});

	/** Within a section a repeated icon is the only thing telling two rows apart at the icon-only width. */
	it("never gives two screens in one section the same icon", () => {
		const [, guildGroup] = navigationFor({ guild, isOwner: false });

		for (const section of guildGroup?.sections ?? []) {
			const icons = section.items.map((item) => item.icon);
			expect(new Set(icons).size).toBe(icons.length);
		}
	});

	it("names every entry, since the label is the accessible name at the icon-only width", () => {
		for (const item of allNavItems(navigationFor({ guild, isOwner: true }))) {
			expect(item.labelKey.length).toBeGreaterThan(0);
		}
	});
});

describe("navigation with features switched off", () => {
	const ROUTES = readFileSync(resolve(__dirname, "..", "routes.tsx"), "utf8");
	const declared = BOT_FEATURE_KEYS.flatMap((feature) => BOT_FEATURES[feature].screens ?? []);

	/** A screen named wrong in the declaration would stay in the sidebar of a bot that no longer does it. */
	it("declares only screens the dashboard has", () => {
		const routed = [...ROUTES.matchAll(/path: "([^"]+)"/g)].map((match) => match[1] ?? "");

		expect(declared.filter((screen) => !routed.includes(screen))).toEqual([]);
	});

	it("leaves out exactly the screens of what is off, and nothing else", () => {
		const off = switchedOff(["economy", "music"]).off;
		const before = pathsFor({ guild, isOwner: false });
		const after = pathsFor({ guild, isOwner: false, featuresOff: off });

		expect(before.filter((path) => !after.includes(path))).toEqual(
			before.filter((path) => screenIsOff(off, path) !== null),
		);
		expect(after).not.toContain(`/guilds/${guild.id}/lottery`);
		expect(after).toContain(`/guilds/${guild.id}/levelling`);
	});
});
