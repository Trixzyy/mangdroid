import { PET_TRIPS } from "@config/constants";
import { type Pet } from "@database/models/economy.schema";
import { type Catch, findCatch } from "@lib/economy/gathering.util";

/** Where a pet goes when it is sent on a trip, what it writes home, and what it carries back, with the rolls passed in. */

export interface TripPlace {
	id: string;
	name: string;
	/** What the postcard says, in the pet's own words. */
	cards: readonly [string, string];
	/** The catch it may bring back from there. */
	catchId: string;
}

export const TRIP_PLACES: readonly TripPlace[] = [
	{
		id: "beach",
		name: "the beach",
		cards: [
			"I dug a hole. It filled with water. I dug it again.",
			"The sea keeps coming back. I have warned it twice.",
		],
		catchId: "squid",
	},
	{
		id: "woods",
		name: "the woods",
		cards: ["Every tree here is excellent.", "I followed a noise for an hour. It was me."],
		catchId: "broken_antler",
	},
	{
		id: "river",
		name: "the river",
		cards: ["I crossed it on the stones. All but one stone.", "The fish here are rude, so I brought evidence."],
		catchId: "trout",
	},
	{
		id: "market",
		name: "the market",
		cards: [
			"Somebody dropped a sausage. I will say no more.",
			"I was told not to touch anything. I touched everything.",
		],
		catchId: "mackerel",
	},
	{
		id: "lighthouse",
		name: "the lighthouse",
		cards: ["Two hundred steps up, and then two hundred down.", "I chased the light all night. I nearly had it."],
		catchId: "herring",
	},
	{
		id: "farm",
		name: "the farm",
		cards: ["I am friends with a cow now.", "The chickens have a system. I am not allowed to join."],
		catchId: "rabbit",
	},
	{
		id: "town",
		name: "the big town",
		cards: ["Eleven people said I was good.", "I rode the tram to the end and back. Nobody asked for a ticket."],
		catchId: "tin_can",
	},
	{
		id: "mango_grove",
		name: "the mango grove",
		cards: ["Mango was here first. He made that very clear.", "I ate one off the ground. Worth it."],
		catchId: "pheasant",
	},
];

export type TripState =
	| { kind: "home" }
	/** Home and welcomed, but not ready to go out again yet. */
	| { kind: "resting"; nextAt: Date }
	| { kind: "away"; backAt: Date }
	/** Back, with a postcard nobody has read. */
	| { kind: "back"; leftAt: Date };

export function tripState({ trip }: Pick<Pet, "trip">, now: number): TripState {
	if (!trip) return { kind: "home" };
	const leftAt = new Date(trip.leftAt).getTime();
	if (!trip.welcomed) {
		return now < leftAt + PET_TRIPS.awayMs
			? { kind: "away", backAt: new Date(leftAt + PET_TRIPS.awayMs) }
			: { kind: "back", leftAt: new Date(leftAt) };
	}
	return now < leftAt + PET_TRIPS.everyMs
		? { kind: "resting", nextAt: new Date(leftAt + PET_TRIPS.everyMs) }
		: { kind: "home" };
}

export interface TripFind {
	place: TripPlace;
	card: string;
	bait: number;
	caught: Catch | undefined;
}

/** The place, which of its two cards, and whether there is bait, a catch or only the card. */
export function rollTrip([where, wrote, brought]: readonly [number, number, number]): TripFind {
	const place = TRIP_PLACES[Math.floor(where * TRIP_PLACES.length)]!;
	const card = place.cards[wrote < 0.5 ? 0 : 1];
	if (brought < PET_TRIPS.baitChance) return { place, card, bait: PET_TRIPS.bait, caught: undefined };
	if (brought < PET_TRIPS.baitChance + PET_TRIPS.catchChance) {
		return { place, card, bait: 0, caught: findCatch(place.catchId) };
	}
	return { place, card, bait: 0, caught: undefined };
}

/** The places somebody has a postcard from, in the order of the list. */
export function postcardsFrom(ids: readonly string[] | undefined): TripPlace[] {
	return TRIP_PLACES.filter((place) => ids?.includes(place.id));
}
