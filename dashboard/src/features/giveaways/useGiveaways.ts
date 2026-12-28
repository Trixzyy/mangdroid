import { useQuery, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { type GiveawayEdit, type GiveawayList, type GiveawayStart } from "@testify/shared";
import { useDocumentMutation } from "@/hooks/useDocumentMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

const pathOf = (guildId: string, id = ""): string => `/guilds/${guildId}/giveaways${id === "" ? "" : `/${id}`}`;

export function useGiveaways(guildId: string): UseQueryResult<GiveawayList> {
	return useQuery({
		queryKey: keys.guild(guildId).giveaways(),
		queryFn: () => api.get<GiveawayList>(pathOf(guildId)),
	});
}

export function useStartGiveaway(guildId: string): UseMutationResult<GiveawayList, Error, GiveawayStart> {
	return useListMutation(guildId, (body) => api.post<GiveawayList>(pathOf(guildId), body));
}

/** Something done to one giveaway already on the list. */
export type GiveawayAction =
	| { id: string; kind: "edit"; changes: GiveawayEdit }
	| { id: string; kind: "start" | "end" }
	| { id: string; kind: "reroll"; winnerId?: string };

export function useGiveawayAction(guildId: string): UseMutationResult<GiveawayList, Error, GiveawayAction> {
	return useListMutation(guildId, (action) => {
		const path = pathOf(guildId, action.id);
		switch (action.kind) {
			case "edit":
				return api.put<GiveawayList>(path, action.changes);
			case "reroll":
				return api.post<GiveawayList>(
					`${path}/reroll`,
					action.winnerId === undefined ? {} : { winnerId: action.winnerId },
				);
			case "start":
			case "end":
				return api.post<GiveawayList>(`${path}/${action.kind}`, {});
		}
	});
}

export function useDeleteGiveaway(guildId: string): UseMutationResult<GiveawayList, Error, string> {
	return useListMutation(guildId, (id) => api.delete<GiveawayList>(pathOf(guildId, id)));
}

function useListMutation<Body>(
	guildId: string,
	send: (body: Body) => Promise<GiveawayList>,
): UseMutationResult<GiveawayList, Error, Body> {
	return useDocumentMutation(keys.guild(guildId).giveaways(), send);
}
