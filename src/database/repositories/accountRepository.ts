import mongoose from "mongoose";
import { rebooked } from "@database/economyBook.util";
import { AfkStatus } from "@database/models/afk.schema";
import { AntiNukeSettingsConfig } from "@database/models/antiNuke.schema";
import { AntiNukeIncidentModel } from "@database/models/antiNukeIncident.schema";
import { AntiNukeSnapshotModel } from "@database/models/antiNukeSnapshot.schema";
import { Appeal, AppealSettingsConfig } from "@database/models/appeal.schema";
import {
	Application,
	ApplicationImage,
	ApplicationSettingsConfig,
	ApplicationTemplate,
} from "@database/models/application.schema";
import { AutoResponderEntry } from "@database/models/autoResponder.schema";
import { BirthdaySettingsConfig, SharedBirthday } from "@database/models/birthday.schema";
import { BotSettingsConfig } from "@database/models/botSettings.schema";
import { FixedStats } from "@database/models/botStats.schema";
import { Bounty } from "@database/models/bounty.schema";
import { CommandToggleConfig } from "@database/models/commandToggles.schema";
import { Counting } from "@database/models/counting.schema";
import { DashboardAccess } from "@database/models/dashboardAccess.schema";
import { DashboardAudits } from "@database/models/dashboardAudit.schema";
import { DashboardSessions } from "@database/models/dashboardSession.schema";
import { Economy } from "@database/models/economy.schema";
import { EconomyClosureEntry } from "@database/models/economyClosure.schema";
import { EconomyOpeningEntry } from "@database/models/economyOpening.schema";
import { Giveaway, GiveawayEntry } from "@database/models/giveaway.schema";
import { GoodbyeSettingsConfig } from "@database/models/goodbye.schema";
import { Heist } from "@database/models/heist.schema";
import { Idea, IdeaSettingsConfig } from "@database/models/idea.schema";
import { MemberDays, MemberMoves } from "@database/models/insights.schema";
import { InviteJoin, InviteSettingsConfig } from "@database/models/invite.schema";
import { LegacyGiveaway } from "@database/models/legacyGiveaway.schema";
import { UserLevel } from "@database/models/levelling.schema";
import { Lottery } from "@database/models/lottery.schema";
import { ModCaseEntry, ModCaseSettings } from "@database/models/modCase.schema";
import { DmLog, Softban, WarnLadderConfig, Warnings } from "@database/models/moderation.schema";
import { ModmailSettingsConfig, ModmailThread } from "@database/models/modmail.schema";
import { MusicSettingsConfig } from "@database/models/musicSettings.schema";
import { BotNotice, NoticeReader } from "@database/models/notice.schema";
import { Profile } from "@database/models/profile.schema";
import { RaidSettingsConfig } from "@database/models/raid.schema";
import { Reminder } from "@database/models/reminder.schema";
import { RoleMenu } from "@database/models/roleMenu.schema";
import { ScheduledPost } from "@database/models/scheduledMessage.schema";
import { ShopRoleEntry } from "@database/models/shopRole.schema";
import { StaffSettingsConfig } from "@database/models/staff.schema";
import { StaffRequestModel } from "@database/models/staffRequest.schema";
import { StaffSuspensionModel } from "@database/models/staffSuspension.schema";
import { StarboardSettingsConfig, StarPost } from "@database/models/starboard.schema";
import { TempChannel, TempVoiceSettingsConfig } from "@database/models/tempVoice.schema";
import { Ticket } from "@database/models/tickets.schema";
import { TreasureConfig } from "@database/models/treasure.schema";
import { TuningConfig } from "@database/models/tuning.schema";
import { PendingVerify, VerifyConfig } from "@database/models/verification.schema";
import { WordFilterConfig } from "@database/models/wordFilter.schema";
import { HELD } from "@database/moneyHeld.util";
import { dropBountiesOn } from "@database/repositories/bountyRepository";
import { eraseAccounts } from "@database/repositories/moneyRepository";
import { eraseRetiredCasino } from "@database/repositories/retiredCasinoRepository";
import { clearTreasureCache } from "@database/repositories/treasureRepository";
import { DELETED_USER_ID, DELETED_USER_NAME } from "@testify/shared";

/** `delete` drops the record, `remove` takes the id off a list, `anonymise` swaps it for `DELETED_USER_ID` or null. */
type Erasure = "delete" | "remove" | "anonymise" | "keep";

/**
 * Every field that can hold a person's id, by collection, and what deleting their data does to it; moderation records
 * about them are kept, and a test fails on a schema field this does not name.
 */
export const ERASURE = {
	afk: { userId: "delete" },
	// Their own instruction not to be counted, which deleting the rest must not undo.
	analyticsoptouts: { userId: "keep" },
	appeals: { userId: "delete", decidedBy: "anonymise" },
	appealsettings: { updatedBy: "anonymise" },
	// Their own applications go; what they wrote as a reviewer stays on the applicant's, without their name.
	applications: {
		userId: "delete",
		"votes.reviewerId": "anonymise",
		"assessments.reviewerId": "anonymise",
		"notes.authorId": "anonymise",
		"interview.requestedBy": "anonymise",
		decidedBy: "anonymise",
	},
	applicationsettings: { updatedBy: "anonymise" },
	applicationtemplates: { createdBy: "anonymise" },
	applicationimages: { uploadedBy: "anonymise" },
	autoresponders: { updatedBy: "anonymise" },
	birthdays: { userId: "delete" },
	birthdaysettings: { updatedBy: "anonymise" },
	blacklist: { userId: "keep" },
	botnotices: { authorId: "anonymise" },
	botsettings: { updatedBy: "anonymise" },
	commandtoggles: { updatedBy: "anonymise" },
	countingSchema: { lastUserId: "anonymise" },
	dashboardaccess: { userId: "delete", addedBy: "anonymise" },
	dashboardaudit: { actorId: "anonymise" },
	dashboardsession: { userId: "delete" },
	DmLogger: { authorId: "delete" },
	Economy: { userId: "delete", lastRobbedBy: "anonymise", "owed.toId": "remove" },
	economyclosures: { userId: "delete" },
	economyopenings: { memberIds: "remove", "keptTitles.userId": "remove" },
	heists: { leaderId: "anonymise", "crew.userId": "remove", "gear.userId": "remove", "owed.toId": "remove" },
	// A bounty on them is ended with every poster and raider paid back; their own share of another pot stays in it.
	bounties: {
		targetId: "delete",
		"posters.userId": "remove",
		"raid.leaderId": "anonymise",
		"raid.crew.userId": "remove",
		"raid.posters.userId": "remove",
		"owed.toId": "remove",
	},
	// The removed casino's other fields are not in a schema; `eraseRetiredCasino` sees to them.
	casinohands: { "owed.toId": "remove" },
	rouletterounds: { "owed.toId": "remove" },
	mangostashes: { "owed.toId": "remove" },
	giveaways: {
		hostedBy: "anonymise",
		winnerIds: "anonymise",
		drawnIds: "remove",
		prizeDueIds: "remove",
		prizeWaitingIds: "remove",
	},
	giveawayentries: { userId: "delete" },
	giveaways_x: { hostedBy: "anonymise", winnerIds: "anonymise" },
	goodbyesettings: { updatedBy: "anonymise" },
	guildChannelSchema: { userId: "anonymise" },
	ideas: { authorId: "delete", decidedBy: "anonymise", upVoters: "remove", downVoters: "remove" },
	ideasettings: { updatedBy: "anonymise" },
	invitejoins: { memberId: "delete", inviterId: "anonymise" },
	invitesettings: { updatedBy: "anonymise" },
	Lottery: {
		createdBy: "anonymise",
		lastModifiedBy: "anonymise",
		"entries.userId": "remove",
		"history.winners.userId": "anonymise",
		"owed.toId": "remove",
	},
	memberday: { userId: "delete" },
	membermove: { userId: "delete" },
	modcases: { userId: "keep", moderatorId: "anonymise" },
	modcasesettings: { updatedBy: "anonymise" },
	modmailsettings: { updatedBy: "anonymise" },
	modmailthreads: { userId: "delete", closedBy: "anonymise" },
	musicsettings: { updatedBy: "anonymise" },
	noticereaders: { userId: "delete" },
	Profile: { userId: "delete" },
	raidsettings: { updatedBy: "anonymise" },
	antinukeincidents: { executorId: "keep", "items.targetId": "keep", undoneBy: "anonymise" },
	antinukesettings: { updatedBy: "anonymise", trustedUserIds: "remove" },
	antinukesnapshots: { "holders.memberIds": "remove" },
	staffrequests: { requesterId: "delete", decidedBy: "anonymise" },
	staffsettings: { updatedBy: "anonymise" },
	staffsuspensions: { userId: "keep", liftedBy: "anonymise" },
	reminders: { userId: "delete" },
	servertheme: { updatedBy: "anonymise" },
	servertuning: { updatedBy: "anonymise" },
	shoproles: { updatedBy: "anonymise" },
	rolemenus: { updatedBy: "anonymise" },
	scheduledmessages: { updatedBy: "anonymise" },
	SoftbanEntry: { userId: "keep", moderatorId: "anonymise" },
	starboardsettings: { updatedBy: "anonymise" },
	starposts: { authorId: "anonymise" },
	tempvoicechannels: { ownerId: "anonymise" },
	tempvoicesettings: { updatedBy: "anonymise" },
	Ticket: { ownerId: "anonymise", memberIds: "remove", claimedById: "anonymise" },
	// A closed ticket is the server's record, chosen by its owner: Delete my data leaves it for its retention period.
	tickettranscripts: { ownerId: "keep", memberIds: "keep", closedById: "keep" },
	TreasureConfig: { createdBy: "anonymise", lastModifiedBy: "anonymise" },
	UserLevel: { userId: "delete" },
	verify: { verifiedIds: "remove" },
	verifyusers: { userId: "delete" },
	warnpunishments: { lastModifiedBy: "anonymise" },
	wordfiltersettings: { updatedBy: "anonymise" },
	warnTutorial: { userId: "keep", "warnings.executorId": "anonymise", "warnings.edits.editedById": "anonymise" },
} as const satisfies Record<string, Record<string, Erasure>>;

/** An earlier release's who-ran-what log, which its own index empties within 30 days; until then, theirs goes too. */
const OLD_RUN_LOG = "commandruns";

/** An idea or an appeal the person wrote, whose post in Discord carries their words. */
interface ErasedPost {
	channelId: string;
	messageId: string;
}

type Place = { channelId?: string | null; messageId?: string | null }[];

/** Staff's notices of this person's applications, which name them; the channel is the server's review channel. */
async function applicationNotices(userId: string): Promise<Place> {
	const sent = await Application.find({ userId, reviewMessageId: { $ne: null } }, { guildId: 1, reviewMessageId: 1 })
		.lean<{ guildId: string; reviewMessageId: string }[]>()
		.exec();
	if (sent.length === 0) return [];
	const settings = await ApplicationSettingsConfig.find(
		{ guildId: { $in: [...new Set(sent.map((row) => row.guildId))] } },
		{ guildId: 1, reviewChannelId: 1 },
	)
		.lean<{ guildId: string; reviewChannelId: string | null }[]>()
		.exec();
	const channels = new Map(settings.map((row) => [row.guildId, row.reviewChannelId]));
	return sent.map((row) => ({ channelId: channels.get(row.guildId) ?? null, messageId: row.reviewMessageId }));
}

/** Applies `ERASURE` to one person; it cannot be undone, and the posts it returns are the caller's to take down. */
export async function eraseUserData(userId: string): Promise<ErasedPost[]> {
	const without = (list: string): object => ({ $filter: { input: list, cond: { $ne: ["$$this.userId", userId] } } });
	const gone = DELETED_USER_ID;
	const name = DELETED_USER_NAME;
	const [ideas, appeals, applications] = await Promise.all([
		Idea.find({ authorId: userId }, { channelId: 1, messageId: 1 }).lean<Place>().exec(),
		Appeal.find({ userId }, { channelId: 1, messageId: 1 }).lean<Place>().exec(),
		applicationNotices(userId),
	]);
	// Before anything else, so the money in a pot on them goes back to accounts that still exist.
	await dropBountiesOn(userId);
	// A prize on its way would open an account for them again.
	await GiveawayEntry.deleteMany({ userId }).exec();
	await Giveaway.updateMany(
		{ $or: [{ prizeDueIds: userId }, { prizeWaitingIds: userId }] },
		{ $pull: { prizeDueIds: userId, prizeWaitingIds: userId } },
	).exec();
	// Each account's last totals reach the server's anonymous record, and payments still on their way are finished.
	await eraseAccounts(userId);
	// Again, for one somebody opened on them until their account was gone, which nobody can now.
	await dropBountiesOn(userId);

	await Promise.all([
		AfkStatus.deleteMany({ userId }).exec(),
		Appeal.deleteMany({ userId }).exec(),
		Application.deleteMany({ userId }).exec(),
		StaffRequestModel.deleteMany({ requesterId: userId }).exec(),
		SharedBirthday.deleteMany({ userId }).exec(),
		eraseRetiredCasino(userId, gone, name),
		DashboardAccess.deleteMany({ userId }).exec(),
		mongoose.connection.db?.collection(OLD_RUN_LOG).deleteMany({ userId }),
		DashboardSessions.deleteMany({ userId }).exec(),
		DmLog.deleteMany({ authorId: userId }).exec(),
		EconomyClosureEntry.deleteMany({ userId }).exec(),
		Idea.deleteMany({ authorId: userId }).exec(),
		InviteJoin.deleteMany({ memberId: userId }).exec(),
		MemberDays.deleteMany({ userId }).exec(),
		MemberMoves.deleteMany({ userId }).exec(),
		ModmailThread.deleteMany({ userId }).exec(),
		NoticeReader.deleteMany({ userId }).exec(),
		PendingVerify.deleteMany({ userId }).exec(),
		Profile.deleteMany({ userId }).exec(),
		Reminder.deleteMany({ userId }).exec(),
		UserLevel.deleteMany({ userId }).exec(),

		Economy.updateMany({ lastRobbedBy: userId }, { $set: { lastRobbedBy: null } }).exec(),
		EconomyOpeningEntry.updateMany(
			{ $or: [{ memberIds: userId }, { "keptTitles.userId": userId }] },
			{ $pull: { memberIds: userId, keptTitles: { userId } } },
		).exec(),
		Counting.updateMany({ lastUserId: userId }, { $set: { lastUserId: null } }).exec(),
		Idea.updateMany(
			{ $or: [{ upVoters: userId }, { downVoters: userId }] },
			{ $pull: { upVoters: userId, downVoters: userId } },
		).exec(),
		Idea.updateMany({ decidedBy: userId }, { $set: { decidedBy: null, decidedByName: null } }).exec(),
		Appeal.updateMany({ decidedBy: userId }, { $set: { decidedBy: null, decidedByName: null } }).exec(),
		Application.updateMany({ decidedBy: userId }, { $set: { decidedBy: gone, decidedByName: name } }).exec(),
		Application.updateMany(
			{ "votes.reviewerId": userId },
			{ $set: { "votes.$[vote].reviewerId": gone, "votes.$[vote].reviewerName": name } },
			{ arrayFilters: [{ "vote.reviewerId": userId }] },
		).exec(),
		Application.updateMany(
			{ "assessments.reviewerId": userId },
			{ $set: { "assessments.$[mark].reviewerId": gone, "assessments.$[mark].reviewerName": name } },
			{ arrayFilters: [{ "mark.reviewerId": userId }] },
		).exec(),
		Application.updateMany(
			{ "notes.authorId": userId },
			{ $set: { "notes.$[note].authorId": gone, "notes.$[note].authorName": name } },
			{ arrayFilters: [{ "note.authorId": userId }] },
		).exec(),
		Application.updateMany(
			{ "interview.requestedBy": userId },
			{ $set: { "interview.requestedBy": gone, "interview.requestedByName": name } },
		).exec(),
		ApplicationSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		ApplicationTemplate.updateMany({ createdBy: userId }, { $set: { createdBy: null } }).exec(),
		ApplicationImage.updateMany({ uploadedBy: userId }, { $set: { uploadedBy: null } }).exec(),
		StaffRequestModel.updateMany({ decidedBy: userId }, { $set: { decidedBy: null, decidedByName: null } }).exec(),
		StaffSuspensionModel.updateMany({ liftedBy: userId }, { $set: { liftedBy: null } }).exec(),
		ModmailThread.updateMany({ closedBy: userId }, { $set: { closedBy: null } }).exec(),
		InviteJoin.updateMany({ inviterId: userId }, { $set: { inviterId: gone, inviterName: name } }).exec(),
		// The entry first: until it is gone, a draw may still put them in the history.
		Lottery.updateMany({ "entries.userId": userId }, { $pull: { entries: { userId } } })
			.exec()
			.then(() =>
				Lottery.updateMany(
					{ "history.winners.userId": userId },
					{
						$set: {
							"history.$[draw].winners.$[winner].userId": gone,
							"history.$[draw].winners.$[winner].userTag": name,
						},
					},
					{ arrayFilters: [{ "draw.winners.userId": userId }, { "winner.userId": userId }] },
				).exec(),
			),
		Lottery.updateMany({ createdBy: userId }, { $set: { createdBy: gone } }).exec(),
		Lottery.updateMany({ lastModifiedBy: userId }, { $set: { lastModifiedBy: gone } }).exec(),
		TreasureConfig.updateMany({ createdBy: userId }, { $set: { createdBy: gone } }).exec(),
		TreasureConfig.updateMany({ lastModifiedBy: userId }, { $set: { lastModifiedBy: gone } }).exec(),
		WarnLadderConfig.updateMany({ lastModifiedBy: userId }, { $set: { lastModifiedBy: gone } }).exec(),
		Warnings.updateMany(
			{ "warnings.executorId": userId },
			{ $set: { "warnings.$[warning].executorId": gone, "warnings.$[warning].executorTag": name } },
			{ arrayFilters: [{ "warning.executorId": userId }] },
		).exec(),
		Warnings.updateMany(
			{ "warnings.edits.editedById": userId },
			{
				$set: {
					"warnings.$[warning].edits.$[edit].editedById": gone,
					"warnings.$[warning].edits.$[edit].editedByTag": name,
				},
			},
			{ arrayFilters: [{ "warning.edits.editedById": userId }, { "edit.editedById": userId }] },
		).exec(),
		ModCaseEntry.updateMany({ moderatorId: userId }, { $set: { moderatorId: gone, moderatorName: name } }).exec(),
		Softban.updateMany({ moderatorId: userId }, { $set: { moderatorId: gone } }).exec(),
		DashboardAudits.updateMany({ actorId: userId }, { $set: { actorId: gone, actorTag: name } }).exec(),
		DashboardAccess.updateMany({ addedBy: userId }, { $set: { addedBy: gone, addedByName: name } }).exec(),
		BotNotice.updateMany({ authorId: userId }, { $set: { authorId: gone } }).exec(),
		FixedStats.updateMany({ userId }, { $set: { userId: gone } }).exec(),
		StarPost.updateMany({ authorId: userId }, { $set: { authorId: gone } }).exec(),
		TempChannel.updateMany({ ownerId: userId }, { $set: { ownerId: gone } }).exec(),
		Ticket.updateMany({ ownerId: userId }, { $set: { ownerId: gone } }).exec(),
		Ticket.updateMany({ claimedById: userId }, { $set: { claimedById: gone } }).exec(),
		Ticket.updateMany({ memberIds: userId }, { $pull: { memberIds: userId } }).exec(),
		VerifyConfig.updateMany({ verifiedIds: userId }, { $pull: { verifiedIds: userId } }).exec(),
		Giveaway.updateMany({ winnerIds: userId }, { $set: { "winnerIds.$": gone } }).exec(),
		Giveaway.updateMany({ drawnIds: userId }, { $pull: { drawnIds: userId } }).exec(),
		Giveaway.updateMany({ hostedBy: userId }, { $set: { hostedBy: null } }).exec(),
		LegacyGiveaway.updateMany({ winnerIds: userId }, { $set: { "winnerIds.$": gone } }).exec(),
		LegacyGiveaway.updateMany({ hostedBy: `<@${userId}>` }, { $unset: { hostedBy: 1 } }).exec(),
		Heist.updateMany({ leaderId: userId }, { $set: { leaderId: gone } }).exec(),
		Heist.updateMany({ "gear.userId": userId }, rebooked(HELD.heist, "held-closed", { gear: null }), {
			updatePipeline: true,
		}).exec(),
		Heist.updateMany({ "crew.userId": userId }, rebooked(HELD.heist, "held-closed", { crew: without("$crew") }), {
			updatePipeline: true,
		}).exec(),
		// Both lists in one update, since a raid moves its posters from one to the other and back.
		Bounty.updateMany(
			{ $or: [{ "posters.userId": userId }, { "raid.posters.userId": userId }] },
			[
				{
					$set: {
						posters: without("$posters"),
						raid: {
							$cond: [
								{ $eq: [{ $type: "$raid" }, "object"] },
								{ $mergeObjects: ["$raid", { posters: without("$raid.posters") }] },
								"$raid",
							],
						},
					},
				},
			],
			{ updatePipeline: true },
		).exec(),
		Bounty.updateMany({ "raid.leaderId": userId }, { $set: { "raid.leaderId": gone } }).exec(),
		Bounty.updateMany(
			{ "raid.crew.userId": userId },
			rebooked(HELD.bounty, "held-closed", { "raid.crew": without("$raid.crew") }),
			{ updatePipeline: true },
		).exec(),

		AppealSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		AutoResponderEntry.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		BirthdaySettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		BotSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		CommandToggleConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		GoodbyeSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		IdeaSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		InviteSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		ModCaseSettings.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		ModmailSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		MusicSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		RaidSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		StaffSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		AntiNukeSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		AntiNukeSettingsConfig.updateMany({ trustedUserIds: userId }, { $pull: { trustedUserIds: userId } }).exec(),
		AntiNukeIncidentModel.updateMany(
			{ undoneBy: userId },
			{ $set: { undoneBy: null, undoneByName: DELETED_USER_NAME } },
		).exec(),
		AntiNukeSnapshotModel.updateMany(
			{ "holders.memberIds": userId },
			{ $pull: { "holders.$[].memberIds": userId } },
		).exec(),
		RoleMenu.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		ScheduledPost.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		StarboardSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		TempVoiceSettingsConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		TuningConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		WordFilterConfig.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
		ShopRoleEntry.updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }).exec(),
	]);
	clearTreasureCache();

	// Again, for a payout or an account that a game finishing meanwhile made for them.
	await eraseAccounts(userId);

	// A record written before its post went up has neither field, and nothing to take down.
	return [...ideas, ...appeals, ...applications].flatMap(({ channelId, messageId }) =>
		typeof channelId === "string" && typeof messageId === "string" ? [{ channelId, messageId }] : [],
	);
}
