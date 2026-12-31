import { randomUUID } from "node:crypto";
import { ButtonStyle, type ColorResolvable, type InteractionReplyOptions, type User } from "discord.js";
import { BOUNTIES, ECONOMY } from "@config/constants";
import type { IconName } from "@config/icons";
import { strings } from "@config/strings";
import { theme } from "@config/theme";
import { customId } from "@core/button";
import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import {
	claimCooldown,
	claimRevenge,
	debitWallet,
	findAccount,
	getOrCreateAccount,
	incrementCounters,
	offerRevenge,
	removeInventoryItem,
	sendMoney,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { card, factsInline, groupsOf, iconFact, linesOf } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { embed } from "@lib/discord/embeds.util";
import { bountiesRefusal, targetWorthOf } from "@lib/economy/bounty.util";
import { ROB_ID } from "@lib/economy/economy.constants";
import { guideLink } from "@lib/economy/guide.util";
import { percentText, petEffects } from "@lib/economy/petEffects.util";
import { cooldownOf } from "@lib/economy/rewards.util";
import {
	planRobbery,
	ROBBERY_STYLE_NAMES,
	ROBBERY_STYLES,
	type RobberyStyle,
	styleOdds,
	takeBackFrom,
} from "@lib/economy/robbery.util";
import { discordTime, escapeMarkdown, formatDuration, formatMesos } from "@lib/format/format.util";

export type RobberyMessage = Required<Pick<InteractionReplyOptions, "embeds" | "allowedMentions">> &
	Pick<InteractionReplyOptions, "content" | "components">;

interface Told {
	icon: IconName;
	title: string;
	line: string;
	result: string;
	colour: ColorResolvable;
	wallet?: number | null;
	nextTry?: number;
}

function told(author: User, about: User, { icon, title, line, result, colour, wallet = null, nextTry }: Told) {
	return embed({
		colour,
		author: { name: author.username, iconURL: author.displayAvatarURL() },
		icon,
		title,
		description: groupsOf(
			`**${result}**`,
			line,
			linesOf(
				wallet !== null && iconFact("wallet", "Your wallet", formatMesos(wallet)),
				nextTry !== undefined && iconFact("clock", "Next try", discordTime(nextTry, "R")),
			),
		),
		thumbnail: about.displayAvatarURL(),
	});
}

interface Robbery {
	guildId: string;
	robber: User;
	target: User;
}

/** Everything that stops a robbery, asked before the choice is shown and again when it is made. */
async function mayRob({ guildId, robber, target }: Robbery, now: number) {
	const tuning = await getTuning(guildId);
	if (!tuning.robbing) throw new UserFacingError("Robbing is switched off in this server.");
	if (target.id === robber.id) throw new UserFacingError(strings.economy.selfTarget);
	if (target.bot) throw new UserFacingError(strings.economy.botTarget);

	const account = await getOrCreateAccount(guildId, robber.id);
	const wait = cooldownOf("rob", tuning);
	const readyAt = (account.lastRobbed?.getTime() ?? 0) + wait;
	if (now < readyAt) throw new UserFacingError(`Lay low for **${formatDuration(readyAt - now)}** first.`);

	const victim = await findAccount(guildId, target.id);
	if (victim === null || victim.wallet < ECONOMY.robMinTargetWallet) {
		throw new UserFacingError(`${escapeMarkdown(target.username)} does not have enough on them to be worth robbing.`);
	}
	return { tuning, account, victim, nextTry: now + wait };
}

const STYLE_BUTTONS: Record<RobberyStyle, ButtonStyle> = {
	quick: ButtonStyle.Success,
	normal: ButtonStyle.Primary,
	big: ButtonStyle.Danger,
};

function styleLine(style: RobberyStyle): string {
	const { chance, take, fine } = styleOdds(style);
	const { label, stake } = ROBBERY_STYLES[style];
	const risk =
		stake > 0
			? `lose ${formatMesos(stake)} if you fail`
			: fine > 0
				? `lose up to ${percentText(fine * 100)} of your own if you fail`
				: "lose nothing if you fail";
	return `**${label}** · ${percentText(chance * 100)} chance\nTake ${percentText(take[0] * 100)} to ${percentText(take[1] * 100)} of their wallet, ${risk}.`;
}

/** The three ways to go about it. Only the robber sees it, so the target is not warned. */
export function robberyChoice(robberId: string, target: User, wallet: number): ContainerMessage {
	return card({
		category: "economy",
		icon: "moneybag",
		title: `Rob ${escapeMarkdown(target.displayName)}`,
		headline: ["**How do you want to do it?**"],
		sections: ROBBERY_STYLE_NAMES.map((style) => ({ lines: [styleLine(style)] })),
		hint: factsInline("A padlock or a Guard pet can still get in the way.", guideLink("bank")),
		controls: [
			row(
				...ROBBERY_STYLE_NAMES.map((style) =>
					button({
						id: customId(ROB_ID, style, target.id, robberId),
						label: ROBBERY_STYLES[style].label,
						style: STYLE_BUTTONS[style],
						disabled: wallet < ROBBERY_STYLES[style].stake,
					}),
				),
			),
		],
	});
}

export async function openRobbery(robbery: Robbery, now = Date.now()): Promise<ContainerMessage> {
	const { account } = await mayRob(robbery, now);
	return robberyChoice(robbery.robber.id, robbery.target, account.wallet);
}

/** A fine owed to the target reaches them the way a transfer does; any other is gone. Null when it was not there. */
async function payFine(
	guildId: string,
	robberId: string,
	amount: number,
	targetId: string | null,
): Promise<EconomyAccount | null> {
	if (targetId === null) return debitWallet(guildId, robberId, amount, "robbery-fine");
	const sent = await sendMoney({
		guildId,
		fromId: robberId,
		toId: targetId,
		amount,
		out: "compensation-paid",
		into: "compensation-received",
	});
	return sent?.from ?? null;
}

const quiet = { parse: [] };

/** Robs somebody the way that was chosen, and gives whoever lost money one try at getting it back. */
export async function robMember(
	robbery: Robbery,
	style: RobberyStyle,
	now = Date.now(),
	plan = planRobbery,
): Promise<RobberyMessage> {
	const { guildId, robber, target } = robbery;
	const { tuning, account, victim, nextTry } = await mayRob(robbery, now);
	const { stake, label } = ROBBERY_STYLES[style];
	if (account.wallet < stake) {
		throw new UserFacingError(`**${label}** needs ${formatMesos(stake, { bold: true })} in your wallet.`);
	}
	if (!(await claimCooldown(guildId, robber.id, "rob", account.lastRobbed, new Date(now)))) {
		throw new UserFacingError("You are already in the middle of a robbery.");
	}

	const plainName = escapeMarkdown(target.displayName);
	const name = `**${plainName}**`;

	// Consumed atomically, so two simultaneous robberies cannot both spend one padlock.
	if (await removeInventoryItem(guildId, target.id, "padlock", 1)) {
		await incrementCounters(guildId, robber.id, { robberyFailed: 1 });
		const held = told(robber, target, {
			icon: "lock",
			title: `${plainName}'s padlock held`,
			line: `You went for ${name}'s wallet, but their padlock held. It broke in the process, so next time it will not.`,
			result: "Nothing taken, nothing lost",
			colour: theme.colours.warning,
			nextTry,
		});
		return { embeds: [held], allowedMentions: quiet };
	}

	const planned = plan({ robber: account.wallet, target: victim.wallet }, style);
	const line = (amount: number): string =>
		planned.line.replaceAll("{amount}", formatMesos(amount)).replaceAll("{target}", () => name);

	if (planned.rule.success) {
		const guard = petEffects(victim.pet, now, tuning.petStrength);
		const stopped = guard === null ? 0 : Math.floor(planned.amount * guard.guardShare);
		const amount = planned.amount - stopped;
		const taken =
			amount <= 0 ||
			(await sendMoney({
				guildId,
				fromId: target.id,
				toId: robber.id,
				amount,
				out: "robbery-lost",
				into: "robbery-gained",
			}));
		if (!taken) {
			throw new UserFacingError(`${escapeMarkdown(target.username)} emptied their wallet before you got there.`);
		}

		const after = await getOrCreateAccount(guildId, robber.id);
		await incrementCounters(guildId, robber.id, { robberySuccess: 1 });
		const robbed = told(robber, target, {
			icon: "moneybag",
			title: `You robbed ${plainName}`,
			line:
				line(amount) +
				(stopped > 0 && guard !== null
					? `\n-# ${guard.species.emoji} Their pet chased you off before you took another ${formatMesos(stopped, { bold: true })}.`
					: ""),
			result: `+${formatMesos(amount, { icon: true })}`,
			colour: theme.colours.success,
			wallet: after.wallet,
			nextTry,
		});
		if (amount <= 0) return { embeds: [robbed], allowedMentions: quiet };

		const revenge = { id: randomUUID().slice(0, 8), until: new Date(now + ECONOMY.revengeMs) };
		await offerRevenge(guildId, target.id, revenge);
		const wanted = bountiesRefusal(tuning) === null && targetWorthOf(after) >= BOUNTIES.minTargetWorth;
		return {
			content:
				`<@${target.id}>, you were robbed. You have one try at getting ${formatMesos(amount, { bold: true })} back, and it runs out ${discordTime(revenge.until, "R")}.` +
				(wanted ? "\n-# You can also put a price on their head with `/bounty place`." : ""),
			embeds: [robbed],
			components: [
				row(
					button({
						id: customId(ROB_ID, "back", robber.id, amount, revenge.id, target.id),
						label: "Get it back",
						style: ButtonStyle.Danger,
					}),
				),
			],
			allowedMentions: { users: [target.id] },
		};
	}

	// A fine is taken only if the wallet still holds it; one spent since the robbery began costs nothing.
	const toTarget = planned.rule.toTarget === true;
	const paid =
		planned.amount > 0 ? await payFine(guildId, robber.id, planned.amount, toTarget ? target.id : null) : null;
	const lost = paid === null ? 0 : planned.amount;
	await incrementCounters(guildId, robber.id, { robberyFailed: 1 });
	const failed = told(robber, target, {
		icon: "alarm",
		title: `Your robbery of ${plainName} failed`,
		line:
			lost > 0 || planned.amount === 0
				? line(lost)
				: `${line(0)}\n-# Your wallet was already empty, so it cost you nothing.`,
		result: lost > 0 ? `−${formatMesos(lost)}${toTarget ? ` to ${plainName}` : ""}` : "Nothing lost",
		colour: lost > 0 ? theme.colours.error : theme.colours.warning,
		wallet: paid?.wallet ?? null,
		nextTry,
	});
	return { embeds: [failed], allowedMentions: quiet };
}

/** What the robbery's message loses once it was answered: the line that pinged, and the button. */
const answered = { content: "", components: [], allowedMentions: quiet };

/**
 * The one try somebody has at getting stolen money back. It never costs them anything, and it cannot be answered in
 * turn, so two members do not go back and forth for ever.
 */
export async function takeRevenge(
	{ guildId, victim, robber, stolen, id }: { guildId: string; victim: User; robber: User; stolen: number; id: string },
	now = Date.now(),
	roll: () => number = Math.random,
): Promise<RobberyMessage> {
	if (!(await getTuning(guildId)).robbing) throw new UserFacingError("Robbing is switched off in this server.");
	const name = escapeMarkdown(robber.displayName);
	const nothing = `${name} has nothing left to take back. You can still try later.`;
	const before = await findAccount(guildId, robber.id);
	if (before === null || takeBackFrom(stolen, before).amount <= 0) throw new UserFacingError(nothing);

	if (!(await claimRevenge(guildId, victim.id, id, new Date(now)))) {
		throw new UserFacingError("You have already tried to get this back, or it was too long ago.");
	}

	if (roll() >= ECONOMY.revengeChance) {
		const missed = told(victim, robber, {
			icon: "alarm",
			title: `${name} got away with it`,
			line: `You went after **${name}**, but they slipped away with your ${formatMesos(stolen)}.`,
			result: "Nothing taken, nothing lost",
			colour: theme.colours.warning,
		});
		return { ...answered, embeds: [missed] };
	}

	// Read again when the money moved between their wallet and bank in the meantime.
	let back = 0;
	for (let attempt = 0; attempt < 3 && back === 0; attempt += 1) {
		const holder = await findAccount(guildId, robber.id);
		if (holder === null) break;
		const { from, amount } = takeBackFrom(stolen, holder);
		if (amount <= 0) break;
		const payment = { guildId, fromId: robber.id, toId: victim.id, amount, from } as const;
		if ((await sendMoney({ ...payment, out: "robbery-lost", into: "robbery-gained" })) !== null) back = amount;
	}
	if (back === 0) {
		await offerRevenge(guildId, victim.id, { id, until: new Date(now + ECONOMY.revengeMs) });
		throw new UserFacingError(nothing);
	}

	const after = await getOrCreateAccount(guildId, victim.id);
	const won = told(victim, robber, {
		icon: "moneybag",
		title: `You got it back from ${name}`,
		line:
			back < stolen
				? `You caught **${name}** and took back what they had left of it.`
				: `You caught **${name}** and took back every meso.`,
		result: `+${formatMesos(back, { icon: true })}`,
		colour: theme.colours.success,
		wallet: after.wallet,
	});
	return { ...answered, embeds: [won] };
}
