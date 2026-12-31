import { capital, economyPage, type EconomyPage, list, each, n, pct, table, topic, wait } from "./text";
import { ECONOMY, ECONOMY_COOLDOWNS, FACILITIES, OPENING, PETS } from "@config/constants";
import { COSMETICS, findCosmetic } from "@lib/economy/cosmetics.util";
import { FACILITY_TEXT, type FacilityOwner } from "@lib/economy/facilities.util";
import { sellBack } from "@lib/economy/rewards.util";
import {
	ROBBERY_SCENES,
	ROBBERY_STYLE_NAMES,
	ROBBERY_STYLES,
	type SceneRule,
	styleOdds,
} from "@lib/economy/robbery.util";
import { BUSINESSES, findShopItem, HOUSES, SHOP_ITEMS } from "@lib/economy/shop.util";

/** Keeping mesos safe, and everything there is to spend them on. */

const LAPTOP = findShopItem("laptop")!;
const RETURNING = findCosmetic(OPENING.returningTitle, "title")!.name;
const FIRST_WEEK = findCosmetic(OPENING.firstWeekTitle, "title")!.name;

const SCENE_NAMES: Record<SceneRule["scene"], string> = {
	pickpocket: "A quick pickpocket",
	clean: "A clean getaway",
	jackpot: "Jackpot",
	scraps: "Loose change",
	caught: "Caught and fined",
	fought: "They fight back",
	dog: "Chased by a dog",
	slipped: "You slip up",
	dropped: "You drop it",
};

function sceneResult({ take, fine, toTarget }: SceneRule): string {
	if (take !== undefined) return `You take ${pct(take[0])} to ${pct(take[1])} of their wallet`;
	if (fine === undefined) return "Nothing happens";
	return `You lose ${pct(fine)} of your wallet${toTarget === true ? ", and they get it" : ""}`;
}

function bank(): string {
	const wins = ROBBERY_SCENES.filter((rule) => rule.success);
	const weight = wins.reduce((sum, rule) => sum + rule.weight, 0);
	const share = wins.reduce((sum, { take = [0, 0], ...rule }) => sum + (rule.weight * (take[0] + take[1])) / 2, 0);
	const lost = ROBBERY_SCENES.reduce((sum, rule) => sum + (rule.weight * (rule.fine ?? 0)) / 100, 0);
	const average = share / weight;
	const target = 5000;
	const big = styleOdds("big");
	const bigTake = (big.take[0] + big.take[1]) / 2;
	const padlock = findShopItem("padlock")!;
	return topic({
		title: "Bank and robbing",
		plain: [
			"Your mesos are in two places. The **wallet** is what you spend from, and what robbers go for. The **bank** is where you keep the rest.",
			"`/bank deposit all` puts everything away. `/bank withdraw` takes it out again. Both are free, and you can do them as often as you like.",
			`\`/rob\` tries to take some of another member's wallet, once ${each(ECONOMY_COOLDOWNS.rob)}. You choose how: a **Quick grab** that takes little and costs nothing, a **Normal** try, or **Go big** for about half of what they carry, with ${n(ECONOMY.robBigStake)} of yours at risk. If you are robbed, you get one try at taking it back.`,
		],
		questions: [
			[
				"Can I lose money in the bank?",
				"Not your own money, to `/rob`. Two things can reach a bank: a [bounty raid](together.md#bounties), if you are rich enough for somebody to put a bounty on you, and somebody taking back exactly what you stole from them.",
			],
			[
				"How do I stop people robbing me?",
				`Bank your mesos. If you like to carry them, buy a ${padlock.name} for ${n(padlock.price)}: it stops one robbery, then breaks. A Guard pet stops part of every robbery.`,
			],
			[
				"Somebody robbed me. What can I do?",
				`Press **Get it back** on the message that told you. You have one try within ${wait(ECONOMY.revengeMs)}, it works ${pct(ECONOMY.revengeChance)} of the time and failing costs nothing. Hiding the money in a bank does not help them, and they cannot answer it in turn.`,
			],
			[
				"Which way of robbing is best?",
				`**Quick grab** when you have a lot on you, since it never costs anything. **Normal** when your own wallet is almost empty, since a fine is a share of what you carry. **Go big** only pays off over time against somebody carrying more than about ${n((ECONOMY.robBigStake * (1 - big.chance)) / (big.chance * bigTake))}.`,
			],
			[
				"Why can't I rob somebody?",
				`They need at least ${n(ECONOMY.robMinTargetWallet)} in their wallet. Some servers turn robbing off altogether.`,
			],
		],
		nerdy: [
			table(
				["Way", "Chance", "Takes", "If it fails"],
				ROBBERY_STYLE_NAMES.map((style) => {
					const { chance, take, fine } = styleOdds(style);
					const { label, stake } = ROBBERY_STYLES[style];
					return [
						label,
						pct(chance),
						`${pct(take[0])} to ${pct(take[1])} of their wallet`,
						stake > 0 ? `${n(stake)} from your wallet` : fine > 0 ? `up to ${pct(fine)} of your wallet` : "nothing",
					];
				}),
				[1],
			),
			`A **Normal** robbery works **${pct(ECONOMY.robSuccessChance)}** of the time. This is everything that can happen in one:`,
			table(
				["What happens", "Chance", "Result"],
				ROBBERY_SCENES.map((rule) => [SCENE_NAMES[rule.scene], pct(rule.weight / 100), sceneResult(rule)]),
				[1],
			),
			`**Worked example.** You rob somebody the normal way who carries ${n(target)}. When it works you take ${pct(average)} on average, about ${n(target * average)}. Over many tries that is ${n(target * average * ECONOMY.robSuccessChance)} a try. The fines average ${pct(lost)} of your own wallet a try, so carrying more than about ${n((target * average * ECONOMY.robSuccessChance) / lost)} yourself makes it a losing game.`,
			`A Guard pet at full care stops ${pct(PETS.guardShare)} of what would have been taken.`,
		],
	});
}

const IMPROVED: Record<FacilityOwner, string> = {
	coffee_shop: "Only if you work several times a day. Once a day, it gains you nothing",
	supermarket: "If you often buy tools",
	restaurant: "For convenience: it saves less than it costs",
	tech_company: "For convenience: it saves less than it costs",
};

function improvements(): string {
	const rows = (Object.keys(FACILITIES) as FacilityOwner[]).map((id) => {
		const [first, second] = FACILITIES[id].prices;
		const business = BUSINESSES.find((entry) => entry.id === id)!;
		const { does } = FACILITY_TEXT[id];
		return [`${business.emoji} ${business.name}`, does[0], n(first), does[1], n(second), IMPROVED[id]];
	});
	return [
		"**Improving a business.** An improvement goes when you sell the business or take a prestige, and nothing comes back for it.",
		table(["Business", "First", "Price", "Then", "Price", "Worth it?"], rows, [2, 4]),
	].join("\n\n");
}

function property(): string {
	const places = [...HOUSES, ...BUSINESSES];
	const cafe = BUSINESSES[0]!;
	const day = (cafe.income * ECONOMY.passiveWindowMs) / 3_600_000;
	const back = sellBack(cafe.price, null, null, 0).refund;
	return topic({
		title: "Property",
		plain: [
			"Houses and businesses pay you every hour, on the hour, straight into your bank. You can own one house, and one of each business. Buy them in `/shop`.",
			`They pay while you are around. After ${wait(ECONOMY.passiveWindowMs)} without an economy command they stop and wait for you, and start again when you come back.`,
			"A Coffee Shop, a Supermarket, a Restaurant and a Tech Company can each be **improved** twice, on their own page in the shop. An improvement does not pay you. It makes something easier, such as starting a shift early.",
		],
		questions: [
			[
				"Why has my income stopped?",
				`You have not used an economy command for ${wait(ECONOMY.passiveWindowMs)}. Use any of them, such as \`/daily\`, and it carries on from the next hour.`,
			],
			[
				"Should I buy a small one now or save for a big one?",
				"Buy the small one. The cheaper ones earn their price back sooner, and what they pay helps you save.",
			],
			[
				"Are improvements worth it?",
				"For most people, not as a way to get rich. The table below says who each one is for, and the shop says so too before you buy.",
			],
			[
				"Can I sell one?",
				`Yes, for ${pct(ECONOMY.sellBackShare)} of its price. You have to sell your house before you can move to a bigger one.`,
			],
		],
		nerdy: [
			table(
				["Property", "Price", "An hour", "A day", "Pays for itself in", "Sells for"],
				places.map((place) => [
					`${place.emoji} ${place.name}`,
					n(place.price),
					n(place.income),
					n(place.income * 24),
					`${String(Math.round((place.price / place.income / 24) * 10) / 10)} days`,
					n(sellBack(place.price, null, null, 0).refund),
				]),
				[1, 2, 3, 4, 5],
			),
			improvements(),
			`**Worked example.** A ${cafe.name} costs ${n(cafe.price)} and pays ${n(cafe.income)} an hour. Play once a day and it never stops, so it makes ${n(day)} a day. Sell it after 10 days and you have had ${n(day * 10)} from it and get ${n(back)} back, ${n(Math.abs(day * 10 + back - cafe.price))} ${day * 10 + back >= cafe.price ? "more" : "less"} than you paid.`,
		],
	});
}

function shop(): string {
	return topic({
		title: "The shop",
		plain: [
			"`/shop` opens on a front page, and the menu at the bottom takes you to each of its six parts. **View** shows what something does and costs, and the **Buy** button is there. It takes the price from your wallet, so if your money is in the bank, take it out first.",
			list(
				"**Items**: tools for fishing and hunting, locks, a laptop and a smoothie.",
				"**Property**: houses and businesses, which pay you every hour. See [Property](#property).",
				"**Jobs**: free. See [Jobs](earning.md#jobs).",
				"**Pets**: see [Pets](pets.md#what-a-pet-does).",
				"**Looks**: titles and colours, just for show. See [Titles and colours](#titles-and-colours).",
				"**Roles**: any roles your server sells.",
			),
			"What you own is in `/inventory`, with a **Use** button beside anything you can use.",
		],
		questions: [
			[
				"What should I buy first?",
				`A ${LAPTOP.name}, for the better job. Then a Fishing Rod, for something to do between shifts. Then a cheap pet or a Small Apartment.`,
			],
			[
				"Can I sell things back?",
				"Houses, businesses and pets, for part of what they cost. Not items, titles or colours.",
			],
		],
		nerdy: [
			table(
				["Item", "Price", "What it does"],
				SHOP_ITEMS.map((item) => [`${item.emoji} ${item.name}`, n(item.price), item.description]),
				[1],
			),
			`You can carry ${n(ECONOMY.maxInventorySize)} items. A pet that is rehomed gives back half its price.`,
		],
	});
}

function looks(): string {
	const priced = COSMETICS.filter((entry) => entry.price !== undefined);
	const earned = COSMETICS.filter((entry) => entry.how !== undefined && entry.hidden !== true);
	return topic({
		title: "Titles and colours",
		plain: [
			"A **title** is a few words beside your name, and a **colour** is the colour of your cards. Wear one of each, from **Looks** in `/shop`. They show on `/profile view`, `/economy stats`, your `/rank` card and the `/leaderboard`.",
			"Some are for sale. The others have to be earned, and money cannot buy them.",
		],
		questions: [
			["Do they do anything?", "No. They never change what you earn."],
			[
				"Do I lose them?",
				"No. They are yours to keep, also after a [prestige](goals.md#prestige). Put them on and take them off as you like.",
			],
			[
				"I have a custom role. Can my card match it?",
				"Yes, once staff have chosen that role. Your `/rank` card and your place on the `/leaderboard` then show the role's own colours, a gradient included, and follow it when they change. With several chosen roles, your highest one counts.",
			],
			[
				"Which shows, my role's colours or my colour from the shop?",
				"The one from the shop, while you wear it. Take it off under **Looks** in `/shop` to show your role's colours again. Titles work with both.",
			],
			[
				`How do I get ${RETURNING} or ${FIRST_WEEK}?`,
				`They come only with a fresh start, when a server's whole economy begins again. **${RETURNING}** goes to everybody who had an account before, when they come back. **${FIRST_WEEK}** goes to everybody who opens an account within ${wait(OPENING.lastsMs)} of the start. After that week, ${FIRST_WEEK} is never given again.`,
			],
			["Do they follow me to other servers?", "No. What you own belongs to the server you got it in."],
		],
		nerdy: [
			table(
				["For sale", "Kind", "Price"],
				priced.map((entry) => [entry.name, entry.slot === "title" ? "Title" : "Colour", n(entry.price ?? 0)]),
				[2],
			),
			table(
				["Title you earn", "How"],
				earned.map((entry) => [entry.name, capital(entry.how ?? "")]),
			),
			"Every [job](earning.md#jobs) has three titles of its own as well.",
		],
	});
}

export function spendingPage(): EconomyPage {
	return economyPage("economy-spending", [bank(), property(), shop(), looks()]);
}
