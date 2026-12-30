import { each, economyPage, type EconomyPage, list, n, pct, table } from "./text";
import { ECONOMY_COOLDOWNS } from "@config/constants";
import { findJob } from "@lib/economy/shop.util";
import { atPace, atRate, DEFAULT_TUNING, LOTTERY_LIMITS, TREASURE_LIMITS, TUNING_RATES } from "@testify/shared";

/** What somebody who runs a server can change. */

export function ownersPage(): EconomyPage {
	const doctor = findJob("doctor")!;
	const [low, high] = [TUNING_RATES[0], TUNING_RATES[TUNING_RATES.length - 1]!];
	const intro = [
		"You do not have to set anything up. The economy works from the moment the bot joins, on the numbers in this guide. If you want it faster, slower, kinder or meaner, open `/economy settings` or the **Economy settings** page on the dashboard. Both need **Manage Server**.",
	].join("\n\n");
	const rates = [
		`## Rates\n\nEach one goes from ${pct(low / 100)} to ${pct(high / 100)} of the bot's own numbers.`,
		table(
			["Rate", "What it changes"],
			[
				["Pay", "`/daily`, `/work` and `/beg`"],
				["Cooldowns", "Every wait. Lower is faster"],
				["Passive income", "What houses, businesses and the rarest pets pay each hour"],
				["Gathering", "What fishing, hunting and scouting pay"],
				["Pet strength", "Everything a pet does, including in a heist"],
				["Quests", "What first steps, quests, achievements, the weekly goal and town contracts pay"],
				["XP", "What a message earns towards a level. It has nothing to do with mesos"],
			],
		),
		`**Worked example.** Set **Pay** to 150% and a ${doctor.name}'s shift goes from ${n(doctor.basePay)} to ${n(atRate(doctor.basePay, 150))}. Set **Cooldowns** to 50% as well and they can work ${each(atPace(ECONOMY_COOLDOWNS.work, 50))} instead of ${each(ECONOMY_COOLDOWNS.work)}, so together that is three times the money. Prices never change, so go gently and change one thing at a time.`,
	].join("\n\n");
	const switches = [
		"## Switches and limits",
		list(
			"**Robbing** off stops `/rob`, and bounties with it.",
			"**Bounties** off stops only bounties.",
			`**New accounts start with** sets what a newcomer gets. It is ${n(DEFAULT_TUNING.startingWallet)} unless you change it, and only counts for accounts opened from then on.`,
			`**New accounts can send** sets how much somebody can \`/transfer\` a day in their first week, so that a second account is a poor way to feed a first one. It is ${n(DEFAULT_TUNING.newAccountSend)} unless you change it, and 0 means no limit.`,
		),
	].join("\n\n");
	const commands = [
		"## Everything else you can run",
		table(
			["Command", "What it is for", "Who can"],
			[
				[
					"`/economy server`",
					"How much money there is, who has the most, and how the weekly goal is going",
					"Everybody",
				],
				["`/economy shop-role`", "Sell a role in the shop", "Manage Roles"],
				[
					"`/lottery setup`",
					"Start a lottery",
					`Manage Server. Administrator for a starting pot above ${n(LOTTERY_LIMITS.openBasePool)} mesos`,
				],
				[
					"`/treasure configure`",
					"Hide mesos in chat",
					`Manage Server. Administrator for drops above ${n(TREASURE_LIMITS.openAmount)} mesos`,
				],
				["`/give currency`", "Give a member mesos", "Administrator"],
				["`/give prize`", "Give a member a title, a colour, a pet or an item", "Administrator"],
				["`/reset user`", "Wipe one member's economy", "Administrator"],
				["`/reset server`", "Wipe everybody's. There is no way back", "Administrator"],
			],
		),
	].join("\n\n");
	return economyPage("economy-owners", [intro + "\n\n" + rates, switches, commands]);
}
