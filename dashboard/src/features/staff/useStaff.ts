import { useQuery, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { type StaffOverview, type StaffPatch } from "@testify/shared";
import { patched } from "@/features/staff/staff.utils";
import { useDocumentMutation } from "@/hooks/useDocumentMutation";
import { useOptimisticMutation } from "@/hooks/useOptimisticMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

export function useStaff(guildId: string): UseQueryResult<StaffOverview> {
	return useQuery({
		queryKey: keys.guild(guildId).staff(),
		queryFn: () => api.get<StaffOverview>(`/guilds/${guildId}/staff`),
	});
}

export function useUpdateStaff(guildId: string): UseMutationResult<StaffOverview, Error, StaffPatch> {
	return useOptimisticMutation(
		keys.guild(guildId).staff(),
		(patch: StaffPatch) => api.patch<StaffOverview>(`/guilds/${guildId}/staff`, patch),
		patched,
		[keys.guild(guildId).overview()],
	);
}

export function useLiftSuspension(guildId: string): UseMutationResult<StaffOverview, Error, string> {
	return useDocumentMutation(keys.guild(guildId).staff(), (userId: string) =>
		api.delete<StaffOverview>(`/guilds/${guildId}/staff/suspensions/${userId}`),
	);
}
