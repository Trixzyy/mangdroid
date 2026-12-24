import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
	type UseMutationResult,
	type UseQueryResult,
} from "@tanstack/react-query";
import {
	type ApplicationDetail,
	type ApplicationImageSummary,
	type ApplicationQuestion,
	type ApplicationSettings,
	type ApplicationSettingsPatch,
	type ApplicationTemplate,
	type ApplyForm,
	type DecisionBody,
	type DraftBody,
	type OwnApplication,
	type Rating,
	type ReviewableServer,
	type ReviewFilter,
	type ReviewInbox,
	type SubmitBody,
	type VoteChoice,
} from "@testify/shared";
import { useMe } from "@/features/auth/useMe";
import { useFeatureOn } from "@/features/site/useFeaturesOff";
import { useDocumentMutation } from "@/hooks/useDocumentMutation";
import { api, isRefusal } from "@/lib/api";
import { keys } from "@/lib/queries";

/* ─── Settings, for a server's managers ─────────────────────────────────────────────────────────────────────────── */

export function useApplicationSettings(guildId: string): UseQueryResult<ApplicationSettings> {
	return useQuery({
		queryKey: keys.guild(guildId).applications(),
		queryFn: () => api.get<ApplicationSettings>(`/guilds/${guildId}/applications`),
	});
}

export function useSaveApplicationSettings(
	guildId: string,
): UseMutationResult<ApplicationSettings, Error, ApplicationSettingsPatch> {
	return useDocumentMutation(
		keys.guild(guildId).applications(),
		(patch) => api.patch<ApplicationSettings>(`/guilds/${guildId}/applications`, patch),
		[keys.guild(guildId).overview()],
	);
}

export function useSaveQuestions(
	guildId: string,
): UseMutationResult<{ version: number }, Error, { questions: ApplicationQuestion[]; version: number }> {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (body) => api.put<{ version: number }>(`/guilds/${guildId}/applications/questions`, body),
		onSettled: () => client.invalidateQueries({ queryKey: keys.guild(guildId).applications() }),
	});
}

export function usePublishPanel(guildId: string): UseMutationResult<{ url: string }, Error, void> {
	const client = useQueryClient();
	return useMutation({
		mutationFn: () => api.post<{ url: string }>(`/guilds/${guildId}/applications/panel`),
		onSettled: () => client.invalidateQueries({ queryKey: keys.guild(guildId).applications() }),
	});
}

export function useTemplates(guildId: string): UseQueryResult<ApplicationTemplate[]> {
	return useQuery({
		queryKey: keys.guild(guildId).applicationTemplates(),
		queryFn: () => api.get<ApplicationTemplate[]>(`/guilds/${guildId}/applications/templates`),
	});
}

export function useSaveTemplate(
	guildId: string,
): UseMutationResult<void, Error, { name: string; questions: ApplicationQuestion[] }> {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (body) => api.post<void>(`/guilds/${guildId}/applications/templates`, body),
		onSettled: () => client.invalidateQueries({ queryKey: keys.guild(guildId).applicationTemplates() }),
	});
}

export function useLoadTemplate(
	guildId: string,
): UseMutationResult<{ id: string; name: string; questions: ApplicationQuestion[] }, Error, string> {
	return useMutation({
		mutationFn: (templateId) =>
			api.get<{ id: string; name: string; questions: ApplicationQuestion[] }>(
				`/guilds/${guildId}/applications/templates/${templateId}`,
			),
	});
}

export function useDeleteTemplate(guildId: string): UseMutationResult<void, Error, string> {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (templateId) => api.delete<void>(`/guilds/${guildId}/applications/templates/${templateId}`),
		onSettled: () => client.invalidateQueries({ queryKey: keys.guild(guildId).applicationTemplates() }),
	});
}

export function useUploadImage(guildId: string): UseMutationResult<ApplicationImageSummary, Error, File> {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (file) => api.upload<ApplicationImageSummary>(`/guilds/${guildId}/applications/images`, file),
		onSettled: () => client.invalidateQueries({ queryKey: keys.guild(guildId).applications() }),
	});
}

export function useDeleteImage(guildId: string): UseMutationResult<void, Error, string> {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (imageId) => api.delete<void>(`/guilds/${guildId}/applications/images/${imageId}`),
		onSettled: () => client.invalidateQueries({ queryKey: keys.guild(guildId).applications() }),
	});
}

export const managerImageUrl = (guildId: string, imageId: string): string =>
	`/api/guilds/${guildId}/applications/images/${imageId}`;

/* ─── Applying, for anybody signed in ───────────────────────────────────────────────────────────────────────────── */

export function useApplyForm(guildId: string): UseQueryResult<ApplyForm> {
	return useQuery({ queryKey: keys.applyForm(guildId), queryFn: () => api.get<ApplyForm>(`/apply/${guildId}`) });
}

/** A saved draft replaces the form's current one in place, so typing on is never interrupted by a refetch. */
export function useSaveDraft(guildId: string): UseMutationResult<OwnApplication, Error, DraftBody> {
	const client = useQueryClient();
	return useMutation({
		mutationKey: ["apply-draft", guildId],
		mutationFn: (body) => api.put<OwnApplication>(`/apply/${guildId}/draft`, body),
		onSuccess: (current) => {
			client.setQueryData<ApplyForm>(keys.applyForm(guildId), (form) =>
				form === undefined ? form : { ...form, current },
			);
		},
	});
}

export function useSubmitApplication(guildId: string): UseMutationResult<OwnApplication, Error, SubmitBody> {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (body) => api.post<OwnApplication>(`/apply/${guildId}/submit`, body),
		onSettled: () => client.invalidateQueries({ queryKey: keys.applyForm(guildId) }),
	});
}

export function useWithdrawApplication(guildId: string): UseMutationResult<OwnApplication | undefined, Error, void> {
	const client = useQueryClient();
	return useMutation({
		mutationFn: () => api.post<OwnApplication | undefined>(`/apply/${guildId}/withdraw`),
		onSettled: () => client.invalidateQueries({ queryKey: keys.applyForm(guildId) }),
	});
}

export const applicantImageUrl = (guildId: string, imageId: string): string =>
	`/api/apply/${guildId}/images/${imageId}`;

/* ─── Reviewing, for staff at the levels the server chose ──────────────────────────────────────────────────────── */

/** How often each page asks again. A hidden tab stops asking, and so does one that has been refused. */
const DETAIL_EVERY_MS = 5_000;
const LIST_EVERY_MS = 15_000;
const SERVERS_EVERY_MS = 60_000;

const unlessRefused =
	(every: number) =>
	(query: { state: { error: Error | null } }): number | false =>
		isRefusal(query.state.error) ? false : every;

/** Kept from anybody signed out and from a bot that takes no applications, since the menu asks on every page. */
export function useReviewableServers(): UseQueryResult<ReviewableServer[]> {
	const signedIn = useMe().data?.user !== undefined;
	const on = useFeatureOn("applications") === true;
	return useQuery({
		enabled: signedIn && on,
		refetchInterval: unlessRefused(SERVERS_EVERY_MS),
		queryKey: keys.review.servers(),
		queryFn: () => api.get<ReviewableServer[]>("/applications"),
	});
}

export function useReviewInbox(guildId: string, status: ReviewFilter, page: number): UseQueryResult<ReviewInbox> {
	return useQuery({
		queryKey: keys.review.inbox(guildId, status, page),
		queryFn: () => api.get<ReviewInbox>(`/applications/${guildId}?status=${status}&page=${String(page)}`),
		refetchInterval: unlessRefused(LIST_EVERY_MS),
		placeholderData: keepPreviousData,
	});
}

export function useApplicationDetail(guildId: string, applicationId: string): UseQueryResult<ApplicationDetail> {
	return useQuery({
		queryKey: keys.review.detail(guildId, applicationId),
		queryFn: () => api.get<ApplicationDetail>(`/applications/${guildId}/${applicationId}`),
		refetchInterval: unlessRefused(DETAIL_EVERY_MS),
	});
}

export type ReviewStep =
	| { kind: "vote"; vote: VoteChoice; comment: string }
	| { kind: "assessment"; ratings: Record<string, Rating>; comment: string }
	| { kind: "note"; text: string }
	| { kind: "interview"; message: string }
	| { kind: "endInterview" }
	| { kind: "decision"; body: DecisionBody }
	| { kind: "role" };

function sendStep(base: string, step: ReviewStep): Promise<ApplicationDetail> {
	switch (step.kind) {
		case "vote":
			return api.post(`${base}/vote`, { vote: step.vote, comment: step.comment });
		case "assessment":
			return api.put(`${base}/assessment`, { ratings: step.ratings, comment: step.comment });
		case "note":
			return api.post(`${base}/notes`, { text: step.text });
		case "interview":
			return api.post(`${base}/interview`, { message: step.message });
		case "endInterview":
			return api.post(`${base}/interview/end`);
		case "decision":
			return api.post(`${base}/decision`, step.body);
		case "role":
			return api.post(`${base}/role`);
	}
}

/** Every review step answers with the application as it now stands, which replaces what is shown. */
export function useReviewStep(
	guildId: string,
	applicationId: string,
): UseMutationResult<ApplicationDetail, Error, ReviewStep> {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (step) => sendStep(`/applications/${guildId}/${applicationId}`, step),
		onSuccess: async (detail) => {
			// A refresh that set out before this step would otherwise put back the page as it was.
			await client.cancelQueries({ queryKey: keys.review.detail(guildId, applicationId) });
			client.setQueryData(keys.review.detail(guildId, applicationId), detail);
		},
		onSettled: () => {
			void client.invalidateQueries({ queryKey: keys.review.all() });
			void client.invalidateQueries({ queryKey: keys.guild(guildId).inbox() });
		},
	});
}

export const reviewerImageUrl = (guildId: string, imageId: string): string =>
	`/api/applications/${guildId}/images/${imageId}`;
