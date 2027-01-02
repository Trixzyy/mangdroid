import mongoose, { type Model } from "mongoose";
import { ReadCache } from "@database/readCache.util";
import { purgeAfk } from "@database/repositories/afkRepository";
import { purgeAntiLink } from "@database/repositories/antiLinkRepository";
import { purgeAntiNukeRecords } from "@database/repositories/antiNukeIncidentRepository";
import { purgeAntiNukeSettings } from "@database/repositories/antiNukeRepository";
import { purgeAppeals } from "@database/repositories/appealRepository";
import { purgeApplications } from "@database/repositories/applicationRepository";
import { purgeAuditLog } from "@database/repositories/auditLogRepository";
import { purgeAutoResponders } from "@database/repositories/autoResponderRepository";
import { purgeAutoRoles } from "@database/repositories/autoRoleRepository";
import { purgeBirthdays } from "@database/repositories/birthdayRepository";
import { purgeFixedStats } from "@database/repositories/botStatsRepository";
import { purgeBounties } from "@database/repositories/bountyRepository";
import { purgeCaseSettings } from "@database/repositories/caseRepository";
import { purgeCommandToggles } from "@database/repositories/commandToggleRepository";
import { purgeCounting } from "@database/repositories/countingRepository";
import { purgeDashboardAccess } from "@database/repositories/dashboardAccessRepository";
import { purgeOpening } from "@database/repositories/economyOpeningRepository";
import { purgePulses } from "@database/repositories/economyPulseRepository";
import { purgeGoodbye } from "@database/repositories/goodbyeRepository";
import { purgeHeists } from "@database/repositories/heistRepository";
import { purgeIdeas } from "@database/repositories/ideaRepository";
import { purgeInvites } from "@database/repositories/inviteRepository";
import { purgeStash } from "@database/repositories/mangoStashRepository";
import { purgeWarnLadder } from "@database/repositories/moderationRepository";
import { purgeModmail } from "@database/repositories/modmailRepository";
import { purgeMusicSettings } from "@database/repositories/musicSettingsRepository";
import { purgePrefix } from "@database/repositories/prefixRepository";
import { purgeRaidSettings } from "@database/repositories/raidRepository";
import { purgeRetiredCasino } from "@database/repositories/retiredCasinoRepository";
import { purgeRoleMenus } from "@database/repositories/roleMenuRepository";
import { purgeSchedules } from "@database/repositories/scheduledMessageRepository";
import { purgeGoals } from "@database/repositories/serverGoalRepository";
import { purgeShopRoles } from "@database/repositories/shopRoleRepository";
import { purgeStaffSettings } from "@database/repositories/staffRepository";
import { purgeStaffRequests } from "@database/repositories/staffRequestRepository";
import { purgeStarboard } from "@database/repositories/starboardRepository";
import { purgeSticky } from "@database/repositories/stickyRepository";
import { purgeTempVoice } from "@database/repositories/tempVoiceRepository";
import { purgeTheme } from "@database/repositories/themeRepository";
import { purgeContracts } from "@database/repositories/townContractRepository";
import { purgeTreasure } from "@database/repositories/treasureRepository";
import { purgeTuning } from "@database/repositories/tuningRepository";
import { purgeVoiceCounter } from "@database/repositories/voiceCounterRepository";
import { purgeWelcome } from "@database/repositories/welcomeRepository";
import { purgeWordFilter } from "@database/repositories/wordFilterRepository";

/** Deletes every per-guild document when the bot is removed from a server. */
export async function purgeGuild(guildId: string): Promise<void> {
	await Promise.all([
		purgeAfk(guildId),
		purgeHeists(guildId),
		purgeBounties(guildId),
		purgeStash(guildId),
		purgeGoals(guildId),
		purgeContracts(guildId),
		purgeOpening(guildId),
		purgePulses(guildId),
		purgeAppeals(guildId),
		purgeApplications(guildId),
		purgeModmail(guildId),
		purgeInvites(guildId),
		purgeTuning(guildId),
		purgeWordFilter(guildId),
		purgeShopRoles(guildId),
		purgeAutoResponders(guildId),
		purgeSchedules(guildId),
		purgeBirthdays(guildId),
		purgeCaseSettings(guildId),
		purgeRaidSettings(guildId),
		purgeStaffSettings(guildId),
		purgeAntiNukeSettings(guildId),
		purgeAntiNukeRecords(guildId),
		purgeStaffRequests(guildId),
		purgeAntiLink(guildId),
		purgeAuditLog(guildId),
		purgeAutoRoles(guildId),
		purgeCounting(guildId),
		purgeSticky(guildId),
		purgeWelcome(guildId),
		purgeGoodbye(guildId),
		purgeVoiceCounter(guildId),
		purgeFixedStats(guildId),
		purgeTreasure(guildId),
		purgePrefix(guildId),
		purgeCommandToggles(guildId),
		purgeMusicSettings(guildId),
		purgeRoleMenus(guildId),
		purgeIdeas(guildId),
		purgeStarboard(guildId),
		purgeTempVoice(guildId),
		purgeRetiredCasino(guildId),
		purgeWarnLadder(guildId),
		purgeDashboardAccess(guildId),
		purgeTheme(guildId),
	]);
}

/** A field naming a channel or a role by id, as `requireReach` reads one; a field whose name says neither is left. */
const NAMES_A_PLACE = /(?:channel|role|category|parent)Ids?$/i;

/** Every collection keyed by server, and its fields that hold a channel or role id, or a list of them. */
export function remappablePaths(): { model: Model<unknown>; path: string; list: boolean }[] {
	const found: { model: Model<unknown>; path: string; list: boolean }[] = [];
	for (const name of mongoose.modelNames()) {
		const model = mongoose.model(name) as Model<unknown>;
		if (model.schema.pathType("guildId") !== "real") continue;
		model.schema.eachPath((path, type) => {
			if (!NAMES_A_PLACE.test(path)) return;
			found.push({ model, path, list: type.instance === "Array" });
		});
	}
	return found;
}

/** Points the bot's own settings at channels and roles made again under new ids; answers how many records changed. */
export async function remapGuildIds(guildId: string, moved: ReadonlyMap<string, string>): Promise<number> {
	let changed = 0;
	for (const { model, path, list } of remappablePaths()) {
		for (const [from, to] of moved) {
			const result = await model
				.updateMany({ guildId, [path]: from }, { $set: { [list ? `${path}.$` : path]: to } })
				.exec();
			changed += result.modifiedCount;
		}
	}
	ReadCache.forgetGuild(guildId);
	return changed;
}
