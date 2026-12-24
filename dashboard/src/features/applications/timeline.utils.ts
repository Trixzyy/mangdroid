import { type ApplicationDetail, type Rating, type VoteChoice, type VoteRow } from "@testify/shared";

/** Everything that happened to an application, as one list in the order it happened. */

interface Entry {
	key: string;
	at: string;
	/** Null for the applicant's own step and for a decision the votes made. */
	who: { id: string | null; name: string } | null;
}

export type TimelineEntry = Entry &
	(
		| { kind: "sent" }
		| {
				kind: "vote";
				vote: VoteChoice;
				level: VoteRow["level"];
				comment: string;
				/** Changed since, so it no longer counts. */
				replaced: boolean;
		  }
		| { kind: "assessment"; ratings: Readonly<Record<string, Rating>>; comment: string }
		| { kind: "note"; text: string }
		| { kind: "interview"; message: string }
		| { kind: "decision"; decision: NonNullable<ApplicationDetail["decision"]> }
	);

export function timelineOf(detail: ApplicationDetail): TimelineEntry[] {
	const entries: TimelineEntry[] = [
		...(detail.submittedAt === null ? [] : [{ kind: "sent" as const, key: "sent", at: detail.submittedAt, who: null }]),
		...detail.votes.flatMap((row) => {
			const who = { id: row.reviewerId, name: row.reviewerName };
			return [...row.history.map((past) => ({ ...past, replaced: true })), { ...row, replaced: false }].map(
				({ vote, comment, at, replaced }) => ({
					kind: "vote" as const,
					key: `vote:${row.reviewerId}:${at}`,
					at,
					who,
					vote,
					level: row.level,
					comment,
					replaced,
				}),
			);
		}),
		...detail.assessments.map((row) => ({
			kind: "assessment" as const,
			key: `assessment:${row.reviewerId}:${row.at}`,
			at: row.at,
			who: { id: row.reviewerId, name: row.reviewerName },
			ratings: row.ratings,
			comment: row.comment,
		})),
		...detail.notes.map((note) => ({
			kind: "note" as const,
			key: `note:${note.id}`,
			at: note.at,
			who: { id: note.authorId, name: note.authorName },
			text: note.text,
		})),
		...(detail.interview === null
			? []
			: [
					{
						kind: "interview" as const,
						key: `interview:${detail.interview.at}`,
						at: detail.interview.at,
						who: { id: null, name: detail.interview.byName },
						message: detail.interview.message,
					},
				]),
		...(detail.decision === null
			? []
			: [
					{
						kind: "decision" as const,
						key: "decision",
						at: detail.decision.at,
						who: detail.decision.byName === null ? null : { id: null, name: detail.decision.byName },
						decision: detail.decision,
					},
				]),
	];
	return entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}
