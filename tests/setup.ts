/** Module-level caches the harness empties between tests, so no test inherits another's state. */
const RESETS: readonly (readonly [module: string, name: string])[] = [
	["@api/applicationProblems", "clearMfaAnswers"],
	["@api/routes/guildBackup", "clearProgramReports"],
	["@config/env", "resetEnv"],
	["@config/instance", "resetInstance"],
	["@core/checks", "clearCooldowns"],
	["@core/emoji", "forgetIcons"],
	["@core/errors", "resetHiccups"],
	["@lib/discord/redrawOnce.util", "resetRedraws"],
	["@database/repositories/afkRepository", "clearAfkCache"],
	["@database/repositories/auditLogRepository", "clearAuditLogCache"],
	["@database/repositories/autoResponderRepository", "clearAutoResponderCache"],
	["@database/repositories/blacklistRepository", "clearBlacklistCache"],
	["@database/repositories/inviteRepository", "clearInviteCache"],
	["@database/repositories/modmailRepository", "clearModmailCache"],
	["@database/repositories/noticeRepository", "clearNoticeCache"],
	["@database/repositories/prefixRepository", "clearPrefixCache"],
	["@database/repositories/raidRepository", "clearRaidCache"],
	["@database/repositories/staffRepository", "clearStaffCache"],
	["@database/repositories/antiNukeRepository", "clearAntiNukeCache"],
	["@lib/antiNuke/antiNukeActions.util", "clearAntiNukeWatch"],
	["@lib/staff/staffLimits.util", "clearStaffCounts"],
	["@database/repositories/themeRepository", "clearThemeCache"],
	["@database/repositories/tuningRepository", "clearTuningCache"],
	["@database/repositories/treasureRepository", "clearTreasureCache"],
	["@database/repositories/levelRepository", "clearLevelSettingsCache"],
	["@database/repositories/countingRepository", "clearCountingCache"],
	["@database/repositories/stickyRepository", "clearStickyCache"],
	["@database/repositories/economyRepository", "clearActivityMarks"],
	["@database/repositories/wordFilterRepository", "clearWordFilterCache"],
	["@lib/wordFilter/wordFilterActions.util", "resetWordFilterWarnings"],
	["@jobs/passiveIncome.util", "resetIncomePass"],
	["@lib/appeals/appealActions.util", "clearListedBans"],
	["@lib/giveaways/giveawayEntries.util", "clearRecentGiveaways"],
	["@lib/invites/inviteTracker.util", "clearInviteSnapshots"],
	["@lib/moderation/auditActs.util", "clearAuditActs"],
	["@lib/moderation/auditLogActions.util", "clearAuditTests"],
	["@lib/modmail/messageReport.util", "clearReports"],
	["@lib/modmail/modmailActions.util", "clearModmailOffers"],
	["@lib/notices/noticeActions.util", "clearNoticeHints"],
];

beforeEach(() => {
	for (const [module, name] of RESETS) {
		// Only a module this suite loaded can hold state; loading the rest just to empty them cost most of a second.
		const loaded = require.cache[require.resolve(module)]?.exports as Record<string, unknown> | undefined;
		if (loaded === undefined) continue;

		// A renamed reset would otherwise stop running without anybody noticing, and tests would share state.
		const reset = loaded[name];
		if (typeof reset !== "function") throw new Error(`${module} no longer exports ${name}; update tests/setup.ts.`);
		(reset as () => void)();
	}
});

jest.setTimeout(20_000);

/** Walking every route once asked GitHub three questions a run, so a test answers for the internet or is refused it. */
const nodeFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
	const { hostname } = new URL(input instanceof Request ? input.url : input);
	if (["127.0.0.1", "localhost", "[::1]"].includes(hostname)) return nodeFetch(input, init);
	throw new TypeError(`A test tried to reach ${hostname}. Stub \`fetch\` instead.`);
};
