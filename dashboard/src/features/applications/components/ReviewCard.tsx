import {
	APPLICATION_LIMITS,
	type ApplicationDetail,
	type Rating,
	RATINGS,
	VOTE_CHOICES,
	type VoteChoice,
} from "@testify/shared";
import { ArrowRight } from "lucide-react";
import { type SubmitEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { LeaveGuard } from "@/app/LeaveGuard";
import { Field, FIELD, SELECT } from "@/components/form";
import { Button, Card, CARD_HEADING, SELECTED } from "@/components/primitives";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { criterionName, RATING_LABEL, VOTE_LABEL } from "@/features/applications/applications.utils";
import { type ReviewStep } from "@/features/applications/useApplications";
import { cn } from "@/lib/cn";
import { sanitiseInput } from "@/lib/sanitise";

type Edits = Readonly<Record<string, Rating | null>>;

function withEdits(saved: Readonly<Record<string, Rating>>, edits: Edits): Record<string, Rating> {
	return Object.fromEntries(
		Object.entries({ ...saved, ...edits }).filter((entry): entry is [string, Rating] => entry[1] !== null),
	);
}

const sameRatings = (a: Readonly<Record<string, Rating>>, b: Readonly<Record<string, Rating>>): boolean =>
	Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([id, rating]) => b[id] === rating);

/** Everything one reviewer adds, under one button: a vote, some words and, folded away, their ratings. */
export function ReviewCard({
	guildId,
	detail,
	open,
	busy,
	send,
}: {
	guildId: string;
	detail: ApplicationDetail;
	open: boolean;
	busy: boolean;
	/** Sends the steps one after another and stops at the first refused; true when all were taken. */
	send: (steps: readonly ReviewStep[]) => Promise<boolean>;
}): React.JSX.Element | null {
	const { t } = useTranslation();
	const { can } = detail.you;
	const [picked, setPicked] = useState<VoteChoice | null>(null);
	const [text, setText] = useState("");
	const [edits, setEdits] = useState<Edits>({});

	const myAssessment = detail.assessments.find((assessment) => assessment.reviewerId === detail.yourId);
	const savedRatings = myAssessment?.ratings ?? {};
	const mayVote = open && can.vote && (detail.myVote === null || detail.voting.changeVotes);
	const mayRate =
		open && can.vote && detail.rubric.length > 0 && (myAssessment === undefined || detail.voting.changeAssessments);

	const choice = picked ?? detail.myVote;
	const ratings = withEdits(savedRatings, edits);
	const voteChanged = mayVote && choice !== null && choice !== detail.myVote;
	const ratingsChanged = mayRate && !sameRatings(ratings, savedRatings) && Object.keys(ratings).length > 0;
	const comment = sanitiseInput(text).trim();
	// Somebody who may vote but not write notes says it with their vote, which is the only place their words can go.
	const asVote = voteChanged || (comment !== "" && !can.note && mayVote && choice !== null);
	const canWrite = can.note || mayVote;

	if (!canWrite && !mayRate) return null;

	const nothing = !asVote && !ratingsChanged && (comment === "" || !can.note);

	async function submit(): Promise<void> {
		const steps: ReviewStep[] = [];
		// The ratings go first, because a vote can settle the application and nothing is rated after that.
		if (ratingsChanged) steps.push({ kind: "assessment", ratings, comment: myAssessment?.comment ?? "" });
		if (asVote) steps.push({ kind: "vote", vote: choice, comment });
		else if (comment !== "") steps.push({ kind: "note", text: comment });

		if (!(await send(steps))) return;
		// Words typed while the first were on their way are the reader's next ones, so only what was sent goes.
		setText((now) => (now === text ? "" : now));
		setPicked((now) => (now === picked ? null : now));
		setEdits((now) => (now === edits ? {} : now));
	}

	const label = voteChanged
		? detail.myVote === null
			? t("applications.castVote")
			: t("applications.changeVote")
		: comment === "" && ratingsChanged
			? t("applications.saveRatings")
			: t("applications.addComment");

	return (
		<section id="your-review" aria-labelledby="app-your-review" className="scroll-mt-4">
			<LeaveGuard when={comment !== "" || voteChanged || ratingsChanged} />
			<Card>
				<form
					className="flex flex-col gap-4"
					onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
						event.preventDefault();
						void submit();
					}}
				>
					<h2 id="app-your-review" className={CARD_HEADING}>
						{t("applications.yourReview")}
					</h2>

					{mayVote && (
						<div role="group" aria-label={t("applications.yourVoteLabel")} className="grid grid-cols-2 gap-2">
							{VOTE_CHOICES.filter((option) => option !== "interview" || detail.interviews).map((option) => (
								<button
									key={option}
									type="button"
									aria-pressed={choice === option}
									onClick={() => {
										setPicked(option);
									}}
									className={cn(
										"border-border rounded-field min-h-11 border px-3 py-2 text-sm font-medium transition-colors duration-150",
										choice === option ? SELECTED : "hover:bg-muted/60",
									)}
								>
									{t(VOTE_LABEL[option])}
								</button>
							))}
						</div>
					)}
					{open && can.vote && !mayVote && (
						<p className="text-muted-foreground text-sm">{t("applications.voteFixed")}</p>
					)}

					{canWrite && (
						<Field label={t("applications.comment")} hint={t("applications.commentHint")} htmlFor="app-comment">
							<textarea
								id="app-comment"
								rows={3}
								value={text}
								maxLength={mayVote ? APPLICATION_LIMITS.commentMax : APPLICATION_LIMITS.noteMax}
								onChange={(event) => {
									setText(event.target.value);
								}}
								className={cn(FIELD, "resize-y")}
							/>
						</Field>
					)}

					{mayRate && (
						<details>
							<summary className="text-muted-foreground cursor-pointer py-1 text-sm">
								{t("applications.rateIt", {
									done: Object.keys(ratings).length,
									total: detail.rubric.length,
								})}
							</summary>
							<div className="mt-3 flex flex-col gap-3">
								{detail.rubric.map((criterion) => (
									<Field key={criterion.id} label={criterionName(criterion, t)} htmlFor={`rate-${criterion.id}`}>
										<select
											id={`rate-${criterion.id}`}
											className={SELECT}
											value={ratings[criterion.id] ?? ""}
											onChange={(event) => {
												const rating = RATINGS.find((option) => option === event.target.value) ?? null;
												setEdits((held) => ({ ...held, [criterion.id]: rating }));
											}}
										>
											<option value="">{t("applications.notRated")}</option>
											{RATINGS.map((rating) => (
												<option key={rating} value={rating}>
													{t(RATING_LABEL[rating])}
												</option>
											))}
										</select>
									</Field>
								))}
							</div>
						</details>
					)}

					<div className="flex flex-wrap items-center justify-between gap-3">
						<Button type="submit" disabled={busy || nothing}>
							{label}
						</Button>
						{detail.next !== null && nothing && (detail.myVote !== null || !open) && (
							<Link
								to={`/applications/${guildId}/${detail.next}`}
								className={cn(INLINE_TARGET, "text-accent gap-1 text-sm underline")}
							>
								{t("applications.nextApplication")}
								<ArrowRight size={14} aria-hidden="true" />
							</Link>
						)}
					</div>
				</form>
			</Card>
		</section>
	);
}
