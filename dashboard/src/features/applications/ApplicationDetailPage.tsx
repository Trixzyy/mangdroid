import {
	APPLICATION_LIMITS,
	type ApplicationDetail,
	isOverride,
	RATINGS,
	type Rating,
	UNDER_REVIEW,
	VOTE_CHOICES,
	type VoteChoice,
} from "@testify/shared";
import { RefreshCw } from "lucide-react";
import { type SubmitEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Field, FIELD, Refusal, SELECT, Warning } from "@/components/form";
import { Avatar, Badge, Button, Card, DataList, PageHeader, SegmentedControl, Skeleton } from "@/components/primitives";
import {
	criterionName,
	RATING_LABEL,
	STATUS_LABEL,
	STATUS_TONE,
	VOTE_LABEL,
} from "@/features/applications/applications.utils";
import { AnswerSummary } from "@/features/applications/components/AnswerSummary";
import { EligibilityList } from "@/features/applications/components/EligibilityList";
import {
	reviewerImageUrl,
	type ReviewStep,
	useApplicationDetail,
	useReviewStep,
} from "@/features/applications/useApplications";
import { LEVEL_LABELS } from "@/features/staff/staff.utils";
import { usePageTitle } from "@/hooks/usePageTitle";
import { isRefusal } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateAndTime, readerTimeZone, shortDate } from "@/lib/datetime";
import { personName } from "@/lib/people";
import { sanitiseInput } from "@/lib/sanitise";

export function ApplicationDetailPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "", applicationId = "" } = useParams();
	const detail = useApplicationDetail(guildId, applicationId);
	const back = { to: `/applications/${guildId}`, label: t("applications.backToInbox") };

	usePageTitle(detail.data === undefined ? t("applications.detailTitle") : detail.data.reference);

	// A reviewer who loses the role loses the page, while a dropped connection leaves a half-written note alone.
	if (detail.isLoadingError || isRefusal(detail.error)) {
		return (
			<>
				<PageHeader title={t("applications.detailTitle")} back={back} />
				<ErrorState as="h2" error={detail.error} onRetry={() => void detail.refetch()} />
			</>
		);
	}
	if (detail.isPending) return <Skeleton className="h-96 w-full" />;

	return <Detail guildId={guildId} detail={detail.data} back={back} />;
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }): React.JSX.Element {
	return (
		<section aria-labelledby={id}>
			<Card className="flex flex-col gap-4">
				<h2 id={id} className="text-base font-semibold">
					{title}
				</h2>
				{children}
			</Card>
		</section>
	);
}

function Detail({
	guildId,
	detail,
	back,
}: {
	guildId: string;
	detail: ApplicationDetail;
	back: { to: string; label: string };
}): React.JSX.Element {
	const { t } = useTranslation();
	const step = useReviewStep(guildId, detail.id);
	const open = UNDER_REVIEW.includes(detail.status);
	const run = (next: ReviewStep): void => {
		step.mutate(next);
	};
	const zone = readerTimeZone();

	return (
		<>
			<PageHeader
				title={detail.username}
				subtitle={t("applications.detailSubtitle", {
					reference: detail.reference,
					when: detail.submittedAt === null ? "" : dateAndTime(detail.submittedAt),
				})}
				back={back}
				action={<Badge tone={STATUS_TONE[detail.status]}>{t(STATUS_LABEL[detail.status])}</Badge>}
			/>

			<Refusal error={step.error} />

			<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
				<div className="flex min-w-0 flex-col gap-6">
					<Section id="app-answers" title={t("applications.answers")}>
						{detail.score !== null && (
							<p className="text-sm">
								{t("applications.score", { right: detail.score.right, total: detail.score.total })}
							</p>
						)}
						<AnswerSummary
							questions={detail.questions}
							answers={detail.answers}
							timezone={detail.timezone}
							readerZone={zone}
							imageUrl={(imageId) => reviewerImageUrl(guildId, imageId)}
						/>
					</Section>

					<Votes detail={detail} open={open} busy={step.isPending} run={run} />
					<Assessments detail={detail} open={open} busy={step.isPending} run={run} />
					<Notes detail={detail} busy={step.isPending} run={run} />
				</div>

				<div className="flex min-w-0 flex-col gap-6">
					<Section id="app-applicant" title={t("applications.applicant")}>
						<div className="flex items-center gap-3">
							<Avatar name={detail.username} url={detail.avatarUrl} seed={detail.userId} />
							<span className="min-w-0 wrap-anywhere">
								{detail.username}
								<span className="text-muted-foreground block text-xs tabular-nums">{detail.userId}</span>
							</span>
						</div>
						<DataList
							dense
							rows={[
								{ label: t("applications.accountCreated"), value: shortDate(detail.applicant.accountCreatedAt) },
								{
									label: t("applications.joined"),
									value:
										detail.applicant.inServer && detail.applicant.joinedAt !== null
											? shortDate(detail.applicant.joinedAt)
											: t("applications.notInServer"),
								},
								...(detail.applicant.level === null
									? []
									: [{ label: t("applications.level"), value: String(detail.applicant.level) }]),
								{ label: t("applications.zoneLabel"), value: detail.timezone },
								...(detail.ageConfirmed
									? [{ label: t("applications.age"), value: t("applications.ageConfirmed") }]
									: []),
							]}
						/>
						<h3 className="text-sm font-semibold">{t("applications.eligibilityAtSending")}</h3>
						<EligibilityList checks={detail.eligibility.checks} label={t("applications.eligibilityAtSending")} />
					</Section>

					<Outcome detail={detail} open={open} busy={step.isPending} run={run} />
				</div>
			</div>
		</>
	);
}

function Votes({
	detail,
	open,
	busy,
	run,
}: {
	detail: ApplicationDetail;
	open: boolean;
	busy: boolean;
	run: (step: ReviewStep) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const mine = detail.votes.find((vote) => vote.reviewerId === detail.yourId) ?? null;
	const [choice, setChoice] = useState<VoteChoice>(detail.myVote ?? "approve");
	const [comment, setComment] = useState(mine?.comment ?? "");
	const canChange = detail.myVote === null || detail.voting.changeVotes;
	const tally = detail.tally;

	return (
		<Section id="app-votes" title={t("applications.votes")}>
			<p className="text-sm">
				{t("applications.tally", {
					approve: tally.approve,
					reject: tally.reject,
					interview: tally.interview,
					abstain: tally.abstain,
				})}{" "}
				{tally.quorum
					? tally.leaning === null
						? t("applications.leaningNone")
						: t("applications.leaning", { status: t(STATUS_LABEL[tally.leaning]) })
					: t("applications.quorumMissing", { count: detail.voting.minReviewers - tally.reviewers })}
			</p>

			{detail.votes.length > 0 && (
				<ul className="flex flex-col gap-3">
					{detail.votes.map((vote) => (
						<li key={vote.reviewerId} className="flex flex-col gap-1 text-sm">
							<span className="flex flex-wrap items-center gap-2">
								<span className="font-medium wrap-anywhere">{personName(vote.reviewerName, t)}</span>
								<Badge tone={vote.vote === "approve" ? "success" : vote.vote === "reject" ? "danger" : "muted"}>
									{t(VOTE_LABEL[vote.vote])}
								</Badge>
								<span className="text-muted-foreground text-xs">
									{vote.level === "manager" ? t("applications.manager") : t(LEVEL_LABELS[vote.level])} ·{" "}
									{dateAndTime(vote.at)}
								</span>
							</span>
							{vote.comment !== "" && <p className="whitespace-pre-line wrap-anywhere">{vote.comment}</p>}
							{vote.history.length > 1 && (
								<details className="text-xs">
									<summary className="text-muted-foreground cursor-pointer">{t("applications.voteHistory")}</summary>
									<ol className="mt-1 flex flex-col gap-1">
										{vote.history.map((entry) => (
											<li key={entry.at}>
												{t(VOTE_LABEL[entry.vote])} · {dateAndTime(entry.at)}
											</li>
										))}
									</ol>
								</details>
							)}
						</li>
					))}
				</ul>
			)}

			{open && detail.you.can.vote && canChange && (
				<form
					className="flex flex-col gap-3"
					onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
						event.preventDefault();
						run({ kind: "vote", vote: choice, comment: sanitiseInput(comment).trim() });
					}}
				>
					<SegmentedControl
						label={t("applications.yourVoteLabel")}
						segments={VOTE_CHOICES.map((option) => ({ value: option, label: t(VOTE_LABEL[option]) }))}
						value={choice}
						onChange={setChoice}
					/>
					<Field label={t("applications.comment")} htmlFor="app-vote-comment">
						<textarea
							id="app-vote-comment"
							rows={2}
							value={comment}
							maxLength={APPLICATION_LIMITS.commentMax}
							onChange={(event) => {
								setComment(event.target.value);
							}}
							className={cn(FIELD, "resize-y")}
						/>
					</Field>
					<div>
						<Button type="submit" disabled={busy}>
							{detail.myVote === null ? t("applications.castVote") : t("applications.changeVote")}
						</Button>
					</div>
				</form>
			)}
			{open && detail.you.can.vote && !canChange && (
				<p className="text-muted-foreground text-sm">{t("applications.voteFixed")}</p>
			)}
		</Section>
	);
}

function Assessments({
	detail,
	open,
	busy,
	run,
}: {
	detail: ApplicationDetail;
	open: boolean;
	busy: boolean;
	run: (step: ReviewStep) => void;
}): React.JSX.Element | null {
	const { t } = useTranslation();
	const mine = detail.assessments.find((assessment) => assessment.reviewerId === detail.yourId) ?? null;
	const [ratings, setRatings] = useState<Record<string, Rating>>(mine?.ratings ?? {});
	const [comment, setComment] = useState(mine?.comment ?? "");
	const canChange = mine === null || detail.voting.changeAssessments;

	if (detail.rubric.length === 0) return null;

	return (
		<Section id="app-assessments" title={t("applications.assessments")}>
			{detail.assessments.length > 0 && (
				<ul className="flex flex-col gap-4">
					{detail.assessments.map((assessment) => (
						<li key={assessment.reviewerId} className="flex flex-col gap-1 text-sm">
							<span className="font-medium wrap-anywhere">
								{personName(assessment.reviewerName, t)}{" "}
								<span className="text-muted-foreground text-xs font-normal">{dateAndTime(assessment.at)}</span>
							</span>
							<DataList
								dense
								rows={detail.rubric.flatMap((criterion) => {
									const rating = assessment.ratings[criterion.id];
									return rating === undefined
										? []
										: [{ label: criterionName(criterion, t), value: t(RATING_LABEL[rating]) }];
								})}
							/>
							{assessment.comment !== "" && <p className="whitespace-pre-line wrap-anywhere">{assessment.comment}</p>}
						</li>
					))}
				</ul>
			)}

			{open && detail.you.can.vote && canChange && (
				<form
					className="flex flex-col gap-3"
					onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
						event.preventDefault();
						run({ kind: "assessment", ratings, comment: sanitiseInput(comment).trim() });
					}}
				>
					<h3 className="text-sm font-semibold">{t("applications.yourAssessment")}</h3>
					{detail.rubric.map((criterion) => (
						<Field key={criterion.id} label={criterionName(criterion, t)} htmlFor={`rate-${criterion.id}`}>
							<select
								id={`rate-${criterion.id}`}
								className={SELECT}
								value={ratings[criterion.id] ?? ""}
								onChange={(event) => {
									const rating = RATINGS.find((option) => option === event.target.value);
									setRatings((held) => {
										const next = { ...held };
										if (rating === undefined) delete next[criterion.id];
										else next[criterion.id] = rating;
										return next;
									});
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
					<Field label={t("applications.comment")} htmlFor="app-assess-comment">
						<textarea
							id="app-assess-comment"
							rows={2}
							value={comment}
							maxLength={APPLICATION_LIMITS.commentMax}
							onChange={(event) => {
								setComment(event.target.value);
							}}
							className={cn(FIELD, "resize-y")}
						/>
					</Field>
					<div>
						<Button type="submit" variant="secondary" disabled={busy || Object.keys(ratings).length === 0}>
							{t("applications.saveAssessment")}
						</Button>
					</div>
				</form>
			)}
		</Section>
	);
}

function Notes({
	detail,
	busy,
	run,
}: {
	detail: ApplicationDetail;
	busy: boolean;
	run: (step: ReviewStep) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [text, setText] = useState("");
	const cleaned = sanitiseInput(text).trim();

	return (
		<Section id="app-notes" title={t("applications.notes")}>
			<p className="text-muted-foreground text-xs">{t("applications.notesPrivate")}</p>
			{detail.notes.length === 0 ? (
				<p className="text-muted-foreground text-sm">{t("applications.noNotes")}</p>
			) : (
				<ul className="flex flex-col gap-3">
					{detail.notes.map((note) => (
						<li key={note.id} className="flex flex-col gap-1 text-sm">
							<span className="font-medium wrap-anywhere">
								{personName(note.authorName, t)}{" "}
								<span className="text-muted-foreground text-xs font-normal">{dateAndTime(note.at)}</span>
							</span>
							<p className="whitespace-pre-line wrap-anywhere">{note.text}</p>
						</li>
					))}
				</ul>
			)}
			{detail.you.can.note && (
				<form
					className="flex flex-col gap-3"
					onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
						event.preventDefault();
						run({ kind: "note", text: cleaned });
						setText("");
					}}
				>
					<Field label={t("applications.addNote")} htmlFor="app-note">
						<textarea
							id="app-note"
							rows={2}
							value={text}
							maxLength={APPLICATION_LIMITS.noteMax}
							onChange={(event) => {
								setText(event.target.value);
							}}
							className={cn(FIELD, "resize-y")}
						/>
					</Field>
					<div>
						<Button type="submit" variant="secondary" disabled={busy || cleaned === ""}>
							{t("applications.saveNote")}
						</Button>
					</div>
				</form>
			)}
		</Section>
	);
}

function Outcome({
	detail,
	open,
	busy,
	run,
}: {
	detail: ApplicationDetail;
	open: boolean;
	busy: boolean;
	run: (step: ReviewStep) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [interviewMessage, setInterviewMessage] = useState("");
	const [status, setStatus] = useState<"accepted" | "rejected">(detail.tally.leaning ?? "accepted");
	const [message, setMessage] = useState("");
	const [explanation, setExplanation] = useState("");
	const override = isOverride(status, detail.tally);
	const cleanedMessage = sanitiseInput(message).trim();
	const cleanedExplanation = sanitiseInput(explanation).trim();
	const ready = (status === "accepted" || cleanedMessage !== "") && (!override || cleanedExplanation !== "");

	return (
		<Section id="app-outcome" title={t("applications.outcome")}>
			{detail.interview !== null && (
				<div className="flex flex-col gap-1 text-sm">
					<p>
						{t("applications.interviewAsked", {
							name: personName(detail.interview.byName, t),
							when: dateAndTime(detail.interview.at),
						})}
					</p>
					{detail.interview.message !== "" && (
						<blockquote className="border-border border-l-2 pl-3 whitespace-pre-line wrap-anywhere">
							{detail.interview.message}
						</blockquote>
					)}
					{detail.status === "interview" && detail.you.can.interview && (
						<div>
							<Button
								variant="secondary"
								disabled={busy}
								onClick={() => {
									run({ kind: "endInterview" });
								}}
							>
								{t("applications.endInterview")}
							</Button>
						</div>
					)}
				</div>
			)}

			{open && detail.status !== "interview" && detail.you.can.interview && (
				<form
					className="flex flex-col gap-3"
					onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
						event.preventDefault();
						run({ kind: "interview", message: sanitiseInput(interviewMessage).trim() });
					}}
				>
					<Field
						label={t("applications.interviewMessage")}
						hint={t("applications.interviewMessageHint")}
						htmlFor="app-interview"
					>
						<textarea
							id="app-interview"
							rows={2}
							value={interviewMessage}
							maxLength={APPLICATION_LIMITS.messageMax}
							onChange={(event) => {
								setInterviewMessage(event.target.value);
							}}
							className={cn(FIELD, "resize-y")}
						/>
					</Field>
					<div>
						<Button type="submit" variant="secondary" disabled={busy}>
							{t("applications.requestInterview")}
						</Button>
					</div>
				</form>
			)}

			{open && detail.you.can.decide && (
				<form
					className="flex flex-col gap-3"
					onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
						event.preventDefault();
						run({
							kind: "decision",
							body: { status, message: cleanedMessage, override, explanation: override ? cleanedExplanation : "" },
						});
					}}
				>
					<SegmentedControl
						label={t("applications.decision")}
						segments={[
							{ value: "accepted", label: t("applications.accept") },
							{ value: "rejected", label: t("applications.reject") },
						]}
						value={status}
						onChange={setStatus}
					/>
					<Field
						label={status === "accepted" ? t("applications.messageOptional") : t("applications.rejectReason")}
						hint={t("applications.messageHint")}
						htmlFor="app-decision-message"
					>
						<textarea
							id="app-decision-message"
							rows={3}
							value={message}
							maxLength={APPLICATION_LIMITS.messageMax}
							onChange={(event) => {
								setMessage(event.target.value);
							}}
							className={cn(FIELD, "resize-y")}
						/>
					</Field>
					{override && (
						<>
							<Warning>{t("applications.overrideWarning")}</Warning>
							<Field
								label={t("applications.explanation")}
								hint={t("applications.explanationHint")}
								htmlFor="app-explanation"
							>
								<textarea
									id="app-explanation"
									rows={2}
									value={explanation}
									maxLength={APPLICATION_LIMITS.messageMax}
									onChange={(event) => {
										setExplanation(event.target.value);
									}}
									className={cn(FIELD, "resize-y")}
								/>
							</Field>
						</>
					)}
					<div>
						<Button type="submit" variant={status === "rejected" ? "destructive" : "primary"} disabled={busy || !ready}>
							{status === "accepted" ? t("applications.confirmAccept") : t("applications.confirmReject")}
						</Button>
					</div>
				</form>
			)}

			{open && !detail.you.can.decide && (
				<p className="text-muted-foreground text-sm">{t("applications.decideLevel")}</p>
			)}

			{detail.decision !== null && (
				<div className="flex flex-col gap-2 text-sm">
					<p>
						{detail.decision.byName === null
							? t("applications.decidedBySystem", {
									status: t(STATUS_LABEL[detail.decision.status]),
									when: dateAndTime(detail.decision.at),
								})
							: t("applications.decidedBy", {
									status: t(STATUS_LABEL[detail.decision.status]),
									name: personName(detail.decision.byName, t),
									when: dateAndTime(detail.decision.at),
								})}
					</p>
					{detail.decision.message !== "" && (
						<blockquote className="border-border border-l-2 pl-3 whitespace-pre-line wrap-anywhere">
							{detail.decision.message}
						</blockquote>
					)}
					{detail.decision.override && (
						<p>
							<span className="font-medium">{t("applications.overrideReason")} </span>
							<span className="whitespace-pre-line wrap-anywhere">{detail.decision.explanation}</span>
						</p>
					)}
				</div>
			)}

			{detail.role.state === "given" && <p className="text-sm">{t("applications.roleGiven")}</p>}
			{detail.role.state === "failed" && (
				<div className="flex flex-col gap-2">
					<Warning>{t("applications.roleFailed")}</Warning>
					{detail.you.can.decide && (
						<div>
							<Button
								variant="secondary"
								disabled={busy}
								onClick={() => {
									run({ kind: "role" });
								}}
							>
								<RefreshCw size={15} aria-hidden="true" />
								{t("applications.retryRole")}
							</Button>
						</div>
					)}
				</div>
			)}
		</Section>
	);
}
