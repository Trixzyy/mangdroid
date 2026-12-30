import { DAY_MS } from "@config/constants";

/** The people in town who ask for the daily quests and the contracts. They change the words and nothing that is counted or paid. */

interface Townsperson {
	name: string;
	/** What they do, to read after the name. */
	role: string;
}

const TOWNSFOLK = {
	marla: { name: "Marla", role: "the baker" },
	bisk: { name: "Captain Bisk", role: "the harbour master" },
	fern: { name: "Fern", role: "the forest warden" },
	plum: { name: "Doctor Plum", role: "the vet" },
	pip: { name: "Pip", role: "the postie" },
	stranger: { name: "A stranger", role: "in a long coat" },
} as const satisfies Record<string, Townsperson>;

interface Errand {
	who: keyof typeof TOWNSFOLK;
	/** Why they ask; one is picked for the day. */
	asks: readonly [string, ...string[]];
	thanks: string;
}

export const ERRANDS: Readonly<Record<string, Errand>> = {
	work_2: {
		who: "bisk",
		asks: [
			"Two of my crew have called in sea-sick. We are on land.",
			"The rota has two holes in it and one of them is me.",
		],
		thanks: "Good work. I have told everybody it was my idea.",
	},
	work_4: {
		who: "bisk",
		asks: [
			"Three ships are due today and nobody told the harbour.",
			"The crane is stuck, the tide is not, and I am one captain.",
		],
		thanks: "You did the work of four. I have only got the one medal, and I am wearing it.",
	},
	daily: {
		who: "pip",
		asks: [
			"There is a parcel here with your name on it, and it is ticking. It might be a clock.",
			"Please collect your post. The pigeons have started reading it.",
		],
		thanks: "Signed for. That is one less thing for the pigeons.",
	},
	fish_3: {
		who: "marla",
		asks: [
			"The fish pie is on the menu. The fish is not in the kitchen.",
			"I promised somebody fish cakes. It turns out they expect fish in them.",
		],
		thanks: "Still wriggling! That is what I call fresh. The crust is on me.",
	},
	fish_6: {
		who: "marla",
		asks: [
			"There is a wedding on Saturday and both families only eat fish.",
			"I wrote sixty instead of six on the order. Help me with the six, at least.",
		],
		thanks: "You have saved the day, and the buffet.",
	},
	hunt_3: {
		who: "fern",
		asks: [
			"Something is eating the signposts. I would like it to stop before people get lost.",
			"The tracks go round the cabin three times and then up onto the roof.",
		],
		thanks: "The forest is quiet again. Too quiet, but one thing at a time.",
	},
	scout_2: {
		who: "fern",
		asks: [
			"I lost my hat, my map and my lunch. I would settle for the lunch.",
			"Have a look around for me, would you? The trees have moved.",
		],
		thanks: "So that is where it was. I had looked there twice.",
	},
	scout_4: {
		who: "fern",
		asks: [
			"Every path needs checking before the school trip, and the school trip is today.",
			"Four paths, one warden, and a goose on the shortest one.",
		],
		thanks: "All clear, and you still have both boots. That is better than last year.",
	},
	sell_10: {
		who: "marla",
		asks: [
			"My market stall is empty and people are starting to buy the table.",
			"Bring whatever you have caught to the market. I have told everybody it is a festival.",
		],
		thanks: "Sold out by noon. Even the boots went.",
	},
	feed: {
		who: "plum",
		asks: [
			"I was told that a certain pet has not eaten since breakfast. I was told by the pet.",
			"A full bowl a day keeps me away. I would like a quiet day.",
		],
		thanks: "A clean bowl and a happy face. My favourite kind of patient.",
	},
	walk: {
		who: "plum",
		asks: [
			"I prescribe one walk. It is for the pet, but it will do you good too.",
			"Somebody has been chewing the furniture. A walk usually helps, whoever it was.",
		],
		thanks: "Fresh air, muddy paws, no charge.",
	},
	heist: {
		who: "stranger",
		asks: [
			"There is a door that is not locked as well as people think. That is all I am saying.",
			"Bring friends. Wear something dark. We have not spoken.",
		],
		thanks: "I have no idea what you are talking about. Well done.",
	},
};

/** Who asks for the town's contracts, by the contract's id. */
export const CONTRACT_ASKERS: Readonly<Record<string, keyof typeof TOWNSFOLK>> = {
	harbour_festival: "bisk",
	old_lodge: "fern",
	lost_river: "pip",
	market_day: "marla",
};

const introduced = ({ name, role }: Townsperson): string =>
	role.startsWith("the ") ? `${name}, ${role}` : `${name} ${role}`;

export interface Asked {
	name: string;
	/** "Marla, the baker". */
	who: string;
	why: string;
	thanks: string;
}

/** Who asks for a quest and why. The same all day, and the same for everybody who has it, so people can talk about it. */
export function askerOf(quest: { id: string }, day: string): Asked | undefined {
	const errand = ERRANDS[quest.id];
	if (errand === undefined) return undefined;
	const person = TOWNSFOLK[errand.who];
	const turn = Math.floor(Date.parse(day) / DAY_MS) % errand.asks.length;
	return {
		name: person.name,
		who: introduced(person),
		why: errand.asks[turn] ?? errand.asks[0],
		thanks: errand.thanks,
	};
}

export function contractAsker({ id }: { id: string }): string | undefined {
	const who = CONTRACT_ASKERS[id];
	return who === undefined ? undefined : introduced(TOWNSFOLK[who]);
}
