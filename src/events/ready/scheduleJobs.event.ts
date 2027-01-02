import { Events } from "discord.js";
import { HOUR_MS, INTERVALS, MINUTE_MS, SECOND_MS } from "@config/constants";
import { defineEvent } from "@core/event";
import { announceBirthdays } from "@jobs/birthdays.util";
import { refundCasino } from "@jobs/casinoRefunds.util";
import { countPulses } from "@jobs/economyPulse.util";
import { writeEconomyTotals } from "@jobs/economyTotals.util";
import { runLotteryDraws } from "@jobs/lotteryDraw.util";
import { sweepMusicScratch } from "@jobs/musicScratchSweep.util";
import { payPassiveIncome } from "@jobs/passiveIncome.util";
import { refreshBotStats } from "@jobs/refreshBotStats.util";
import { deliverDueReminders } from "@jobs/reminders.util";
import { postDueSchedules } from "@jobs/scheduledMessages.util";
import { processExpiredSoftbans } from "@jobs/softbanExpiry.util";
import { expireStaffRequests } from "@jobs/staffRequests.util";
import { recordHeartbeat } from "@jobs/statusHeartbeat.util";
import { sweepTempVoice } from "@jobs/tempVoiceSweep.util";
import { awardPassiveVoiceXp } from "@jobs/voiceXp.util";
import { takeAntiNukeSnapshots } from "@lib/antiNuke";
import { expireDueApplications } from "@lib/applications";
import { flushCommandLog, startEventLoopMonitor, warnAboutBackups, watchDiscordApi } from "@lib/bot";
import { recoverHeists, recoverRaids, sweepHeists, sweepRaids } from "@lib/economy";
import { GIVEAWAY_TIMING, resumeGiveaways, runDueGiveaways } from "@lib/giveaways";
import { flushActivity } from "@lib/info";
import { partIsOff, STATUS_LIMITS } from "@testify/shared";

export default defineEvent({
	name: Events.ClientReady,
	once: true,
	run(client) {
		// A job a switched-off feature owns is never scheduled.
		const on = (name: string): boolean => !partIsOff(client.featuresOff, "jobs", name);
		const every = (name: string, ms: number, task: () => Promise<void> | void): void => {
			if (on(name)) client.timers.every(name, ms, task);
		};
		const after = (name: string, ms: number, task: () => Promise<void> | void): void => {
			if (on(name)) client.timers.after(name, ms, task);
		};

		every("lottery", INTERVALS.lotteryCheckMs, () => runLotteryDraws(client));
		every("softbans", INTERVALS.softbanCheckMs, () => processExpiredSoftbans(client));
		every("reminders", INTERVALS.reminderCheckMs, () => deliverDueReminders(client));
		every("scheduled-messages", INTERVALS.scheduledMessageCheckMs, () => postDueSchedules(client));
		every("staff-requests", MINUTE_MS, () => expireStaffRequests(client));
		every("applications-expire", 15 * MINUTE_MS, async () => {
			await expireDueApplications(client);
		});
		// Undo gives a recreated role back to whoever held it, so who holds what is noted while nothing is wrong.
		after("anti-nuke-snapshot-first", 3 * MINUTE_MS, () => takeAntiNukeSnapshots(client));
		every("anti-nuke-snapshot", HOUR_MS, () => takeAntiNukeSnapshots(client));
		after("birthdays-first", 2 * MINUTE_MS, () => announceBirthdays(client));
		every("birthdays", INTERVALS.birthdayCheckMs, () => announceBirthdays(client));
		every("passive-income", INTERVALS.passiveIncomeMs, () => payPassiveIncome(client));
		every("economy-totals", INTERVALS.economyTotalsMs, () => writeEconomyTotals(client));
		every("economy-pulse", INTERVALS.economyPulseMs, () => countPulses());
		every("bot-stats", INTERVALS.fixedStatsRefreshMs, () => refreshBotStats(client));
		every("insights", INTERVALS.insightsFlushMs, () => flushActivity(client.logger));
		every("command-log", INTERVALS.commandLogFlushMs, () => flushCommandLog(client));
		// Once soon after start-up for what emptied while the bot was away, then as a backstop.
		after("temp-voice-first", 30 * SECOND_MS, () => sweepTempVoice(client));
		every("temp-voice", INTERVALS.tempVoiceSweepMs, () => sweepTempVoice(client));
		// Once, because only a run that died mid-track leaves a download folder behind.
		after("music-scratch", 30 * SECOND_MS, () => sweepMusicScratch(client));
		// A heist's timer dies with the process, so whatever was forming is refunded once the bot is back.
		after("heists", 5 * SECOND_MS, () => recoverHeists(client));
		// So is a raid's: a forming one is called off, and a pay-out cut short is finished.
		after("bounty-raids", 5 * SECOND_MS, () => recoverRaids(client));
		every("stuck-crews", 10 * MINUTE_MS, async () => {
			await sweepHeists(client);
			await sweepRaids(client);
		});
		// The casino is gone, so a stake one of its hands or tables still held goes back to its player.
		after("casino-refunds", 10 * SECOND_MS, () => refundCasino(client));
		after("giveaways-first", 5 * SECOND_MS, () => resumeGiveaways(client));
		every("giveaways", GIVEAWAY_TIMING.checkMs, () => runDueGiveaways(client));

		startEventLoopMonitor();
		watchDiscordApi(client);
		// The first heartbeat waits a minute so the gateway ping it records is a real one.
		after("status-first", MINUTE_MS, () => recordHeartbeat(client));
		every("status", STATUS_LIMITS.sampleEveryMs, () => recordHeartbeat(client));
		// A nightly backup cannot report that it never ran, so the bot is what notices.
		every("backup-watch", HOUR_MS, () => warnAboutBackups(client));
		every("voice-xp", INTERVALS.voiceXpMs, () => awardPassiveVoiceXp(client));

		client.logger.debug({ jobs: client.timers.names() }, "[JOBS] Scheduled the background jobs.");
	},
});
