import { formatNumber } from "@lib/format/format.util";
import { type Problem, type ProblemCode } from "@testify/shared";

/** The English sentence for a refusal `@testify/shared` names, so the rule lives there and the wording here. */

const SENTENCES: Record<ProblemCode, (values: Record<string, number>) => string> = {
	"automod.word": () => "Type the word or phrase to block.",
	"automod.mentionLimit": () => "Choose how many mentions to allow.",
	"giveaway.channel": () => "Pick a channel to post it in.",
	"giveaway.gift": () => "Pick what to hand over, and how much of it.",
	"giveaway.prize": () => "Say what is being given away.",
	"giveaway.prizeLength": ({ max = 0 }) => `The prize cannot be longer than ${String(max)} characters.`,
	"giveaway.winners": () => "There has to be at least one winner.",
	"giveaway.maxWinners": ({ max = 0 }) => `Discord will not let one giveaway have more than ${String(max)} winners.`,
	"giveaway.tooShort": () => "A giveaway has to run for at least a minute.",
	"giveaway.tooLong": () => "A giveaway cannot run for longer than 30 days.",
	"giveaway.descriptionLength": ({ max = 0 }) => `The details cannot be longer than ${String(max)} characters.`,
	"giveaway.startPast": () => "That start time has already gone. Pick a later one, or start it now.",
	"giveaway.startTooFar": ({ max = 0 }) => `A giveaway can be scheduled at most ${String(max)} days ahead.`,
	"giveaway.requirementLimit": ({ max = 0 }) => `A giveaway can ask for at most ${String(max)} things.`,
	"giveaway.requirementCount": ({ max = 0 }) => `That number has to be from 1 to ${max.toLocaleString()}.`,
	"giveaway.requirementDays": ({ max = 0 }) => `The days have to be from 1 to ${String(max)}, as far back as I count.`,
	"giveaway.requirementActiveDays": () => "Nobody can chat on more days than the days you are counting.",
	"giveaway.requirementRoles": ({ max = 0 }) => `Pick from 1 to ${String(max)} roles.`,
	"giveaway.requirementQuestion": () => "Write the question, and at least one answer with a letter or a number in it.",
	"giveaway.requirementQuestionLength": ({ question = 0, answers = 0, answer = 0 }) =>
		`A question can be ${String(question)} characters long, with up to ${String(answers)} answers of ${String(answer)} characters each.`,
	"lottery.channel": () => "Choose where draws are announced.",
	"lottery.entryFee": ({ min = 0 }) => `A ticket has to cost at least ${String(min)}.`,
	"money.amount": () => "Enter an amount to add or take away.",
	"money.tooLarge": ({ max = 0 }) => `One change cannot be more than ${formatNumber(max)}.`,
	"money.walletShort": ({ held = 0 }) => `They only have ${formatNumber(held)} in their wallet.`,
	"money.bankShort": ({ held = 0 }) => `They only have ${formatNumber(held)} in their bank.`,
	"warning.reason": () => "Say why they are being warned.",
	"warning.reasonLength": ({ max = 0 }) => `A reason cannot be longer than ${String(max)} characters.`,
	"sticky.channel": () => "Pick a channel for this sticky.",
	"sticky.duplicate": () => "That channel already has a sticky. Edit the existing one instead.",
	"sticky.message": () => "A sticky needs something to say.",
	"ticket.panelChannel": () => "Choose where the panel is posted.",
	"ticket.category": () => "Choose the category new tickets are created in.",
	"ticket.transcriptChannel": () => "Choose where transcripts are sent.",
	"ticket.staffRole": () => "Choose the role that handles tickets.",
	"treasure.messageRange": () => "The fewest messages cannot be more than the most.",
	"treasure.amountRange": () => "The smallest drop cannot be more than the largest.",
	"roleMenu.channel": () => "Choose where the menu is posted.",
	"roleMenu.title": () => "Give the menu a title.",
	"roleMenu.roles": () => "Pick at least one role to offer.",
	"roleMenu.tooManyRoles": ({ max = 0 }) => `One menu cannot offer more than ${String(max)} roles.`,
	"autoResponder.trigger": () => "Say which words it answers.",
	"autoResponder.reply": () => "Write what it replies with.",
	"autoResponder.duplicate": () => "There is already an auto-responder for those words. Edit that one instead.",
	"schedule.channel": () => "Choose the channel it is posted in.",
	"schedule.message": () => "Write the message to post.",
	"schedule.time": () => "Say when to post it, such as `30m`, `2h` or `1d`.",
	"schedule.past": () => "That time has already gone. Pick one at least a minute from now.",
	"schedule.tooFar": ({ max = 0 }) => `A message can be scheduled at most ${String(max)} days ahead.`,
	"notice.startPast": () => "That time has already gone. Pick one at least a minute from now, or post it now.",
	"notice.startTooFar": ({ max = 0 }) => `A notification can go up at most ${String(max)} days ahead.`,
	"notice.endBeforeStart": () => "It has to come down after it goes up, and later than now.",
	"notice.endTooLong": ({ max = 0 }) => `A notification can stay up for at most ${String(max)} days.`,
};

export function problemText(problem: Problem): string;
export function problemText(problem: Problem | null): string | null;
export function problemText(problem: Problem | null): string | null {
	return problem === null ? null : SENTENCES[problem.code](problem.values ?? {});
}
