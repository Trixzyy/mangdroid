import {
	type Answer,
	type AnswerProblem,
	answerProblems,
	type Answers,
	type ApplyForm,
	type DraftBody,
	isTimeZone,
	keptAnswers,
	type OwnApplication,
	UNDER_REVIEW,
} from "@testify/shared";
import { ArrowLeft, ArrowRight, ClipboardCheck, Send, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { CHECK_ROW, Field, FIELD, Refusal, SavingIndicator, savingStateOf, Warning } from "@/components/form";
import { Avatar, Badge, Button, Card, cardClass, PageHeader, SectionHeading, Skeleton } from "@/components/primitives";
import {
	answerProblemText,
	readAnswerIssue,
	STATUS_LABEL,
	STATUS_TONE,
	stepsOf,
} from "@/features/applications/applications.utils";
import { AnswerField } from "@/features/applications/components/AnswerField";
import { AnswerSummary } from "@/features/applications/components/AnswerSummary";
import { EligibilityList } from "@/features/applications/components/EligibilityList";
import {
	applicantImageUrl,
	useApplyForm,
	useSaveDraft,
	useSubmitApplication,
	useWithdrawApplication,
} from "@/features/applications/useApplications";
import { useFeatureOn } from "@/features/site/useFeaturesOff";
import { useDebounced } from "@/hooks/useDebounced";
import { usePageTitle } from "@/hooks/usePageTitle";
import { ApiError, refusalText } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dateAndTime, readerTimeZone } from "@/lib/datetime";

const AUTOSAVE_MS = 1_500;

function zoneChoices(): string[] {
	try {
		return Intl.supportedValuesOf("timeZone");
	} catch {
		return [];
	}
}

/** The server's refusal of particular answers, keyed by the question it is about. */
function problemsFrom(error: unknown): AnswerProblem[] {
	if (!(error instanceof ApiError) || error.code !== "answers") return [];
	return error.issues.flatMap((issue) => {
		const read = readAnswerIssue(issue.message);
		return read === null ? [] : [{ questionId: issue.path, ...read }];
	});
}

export function ApplyPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();
	const on = useFeatureOn("applications");
	const form = useApplyForm(guildId);

	usePageTitle(t("applications.applyTitle"), form.data?.server.name);

	if (on === false) {
		return (
			<>
				<PageHeader title={t("applications.applyTitle")} />
				<Warning>{t("guilds.switchedOff")}</Warning>
			</>
		);
	}
	if (form.isLoadingError) {
		return (
			<>
				<PageHeader title={t("applications.applyTitle")} />
				<ErrorState as="h2" error={form.error} onRetry={() => void form.refetch()} />
			</>
		);
	}
	if (form.isPending) return <Skeleton className="h-96 w-full" />;

	return <ApplyScreen guildId={guildId} form={form.data} />;
}

function ApplyScreen({ guildId, form }: { guildId: string; form: ApplyForm }): React.JSX.Element {
	const { t } = useTranslation();
	const [started, setStarted] = useState(0);
	const current = form.current;
	const waiting = current !== null && UNDER_REVIEW.includes(current.status);

	return (
		<>
			<PageHeader title={form.panelTitle} subtitle={t("applications.applySubtitle", { server: form.server.name })} />

			<Card className="flex flex-col gap-3">
				<div className="flex items-center gap-3">
					<Avatar name={form.server.name} url={form.server.iconUrl} seed={form.server.id} />
					<h2 className="min-w-0 text-base font-semibold wrap-anywhere">{form.server.name}</h2>
				</div>
				<p className="text-sm whitespace-pre-line wrap-anywhere">{form.panelDescription}</p>
			</Card>

			{waiting ? (
				<Waiting guildId={guildId} application={current} />
			) : !form.enabled || !form.open ? (
				<Warning>{t("applications.notTaking")}</Warning>
			) : (
				<section aria-labelledby="apply-eligibility" className={cardClass("default", "flex flex-col gap-3")}>
					<h2 id="apply-eligibility" className="text-base font-semibold">
						{t("applications.eligibilityHeading")}
					</h2>
					<EligibilityList checks={form.eligibility.checks} label={t("applications.eligibilityHeading")} />
					{!form.eligibility.eligible && <p className="text-sm">{t("applications.notEligible")}</p>}
				</section>
			)}

			{!waiting && form.enabled && form.open && form.eligibility.eligible && (
				<ApplicationForm
					key={started}
					guildId={guildId}
					form={form}
					startEmpty={started > 0}
					onDiscarded={() => {
						setStarted(started + 1);
					}}
				/>
			)}

			{form.history.length > 0 && <History guildId={guildId} history={form.history} />}
		</>
	);
}

function Waiting({ guildId, application }: { guildId: string; application: OwnApplication }): React.JSX.Element {
	const { t } = useTranslation();
	const withdraw = useWithdrawApplication(guildId);
	const [confirming, setConfirming] = useState(false);

	return (
		<section aria-labelledby="apply-sent" className={cardClass("default", "flex flex-col gap-3")} role="status">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 id="apply-sent" className="flex items-center gap-2 text-base font-semibold">
					<ClipboardCheck size={18} aria-hidden="true" className="text-success" />
					{t("applications.sentHeading")}
				</h2>
				<Badge tone={STATUS_TONE[application.status]}>{t(STATUS_LABEL[application.status])}</Badge>
			</div>
			<p className="text-sm">
				{t("applications.sentBody", {
					reference: application.reference,
					when: application.submittedAt === null ? "" : dateAndTime(application.submittedAt),
				})}
			</p>
			{application.status === "interview" && application.message !== "" && (
				<blockquote className="border-border border-l-2 pl-3 text-sm whitespace-pre-line wrap-anywhere">
					{application.message}
				</blockquote>
			)}
			<div className="flex flex-wrap gap-2">
				{confirming ? (
					<>
						<Button
							variant="destructive"
							disabled={withdraw.isPending}
							onClick={() => {
								withdraw.mutate();
							}}
						>
							<Undo2 size={15} aria-hidden="true" />
							{t("applications.withdrawConfirm")}
						</Button>
						<Button
							variant="secondary"
							onClick={() => {
								setConfirming(false);
							}}
						>
							{t("applications.keepIt")}
						</Button>
					</>
				) : (
					<Button
						variant="secondary"
						onClick={() => {
							setConfirming(true);
						}}
					>
						{t("applications.withdraw")}
					</Button>
				)}
			</div>
			<Refusal error={withdraw.error} />
		</section>
	);
}

function ApplicationForm({
	guildId,
	form,
	startEmpty,
	onDiscarded,
}: {
	guildId: string;
	form: ApplyForm;
	/** After a draft is deleted, whatever the last read of the form still holds. */
	startEmpty: boolean;
	onDiscarded: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const draft = form.current;
	const opened = startEmpty ? null : draft;
	const [answers, setAnswers] = useState<Answers>(opened?.answers ?? {});
	const [timezone, setTimezone] = useState(opened?.timezone ?? readerTimeZone());
	const [ageConfirmed, setAgeConfirmed] = useState(opened?.ageConfirmed ?? false);
	const [step, setStep] = useState(0);
	const [shown, setShown] = useState<AnswerProblem[]>([]);
	const save = useSaveDraft(guildId);
	const submit = useSubmitApplication(guildId);
	const withdraw = useWithdrawApplication(guildId);
	const zones = useMemo(zoneChoices, []);

	const steps = stepsOf(form.questions);
	const reviewStep = steps.length;
	const zoneOk = isTimeZone(timezone);
	const asksTimes = form.questions.some((question) => question.type === "availability");

	const payload = JSON.stringify({ answers: keptAnswers(form.questions, answers), timezone, ageConfirmed });
	const settled = useDebounced(payload, AUTOSAVE_MS);
	const sent = useRef(
		opened === null
			? null
			: JSON.stringify({ answers: opened.answers, timezone: opened.timezone, ageConfirmed: opened.ageConfirmed }),
	);
	const { mutate: saveDraft } = save;
	const sending = submit.isPending || withdraw.isPending;

	useEffect(() => {
		if (sending || settled === sent.current || !zoneOk) return;
		const body = JSON.parse(settled) as DraftBody;
		if (sent.current === null && Object.keys(body.answers).length === 0) return;
		sent.current = settled;
		saveDraft(body);
	}, [settled, sending, zoneOk, saveDraft]);

	const saveAgain = (): void => {
		sent.current = payload;
		saveDraft(JSON.parse(payload) as DraftBody);
	};

	const serverProblems = problemsFrom(submit.error ?? save.error);
	const problems = shown.length > 0 ? shown : serverProblems;
	const problemFor = (questionId: string): AnswerProblem | undefined =>
		problems.find((problem) => problem.questionId === questionId);
	const ageProblem = problemFor("age");

	const answer = (questionId: string, value: Answer): void => {
		setAnswers((given) => ({ ...given, [questionId]: value }));
		setShown((held) => held.filter((problem) => problem.questionId !== questionId));
	};

	const goTo = (next: number): void => {
		setStep(next);
		document.getElementById("apply-form-heading")?.focus();
	};

	const next = (): void => {
		const here = steps[step] ?? [];
		const found = answerProblems(here, answers, true);
		setShown(found);
		if (found.length === 0) goTo(step + 1);
		else document.getElementById(`answer-${found[0]?.questionId ?? ""}`)?.focus();
	};

	const send = (): void => {
		const found = answerProblems(form.questions, answers, true);
		if (form.minAge !== null && !ageConfirmed) found.push({ questionId: "age", code: "must_confirm" });
		setShown(found);
		if (found.length > 0) {
			const first = steps.findIndex((questions) =>
				questions.some((question) => found.some((problem) => problem.questionId === question.id)),
			);
			if (first !== -1) goTo(first);
			return;
		}
		submit.mutate({ answers: keptAnswers(form.questions, answers), timezone, ageConfirmed, version: form.version });
	};

	const changed = submit.error instanceof ApiError && submit.error.code === "form_changed";
	const progress = Math.round(((Math.min(step, reviewStep) + 1) / (reviewStep + 1)) * 100);

	return (
		<section aria-labelledby="apply-form-heading" className="flex flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 id="apply-form-heading" tabIndex={-1} className="text-base font-semibold outline-none">
					{step >= reviewStep
						? t("applications.reviewStep")
						: t("applications.stepOf", { step: step + 1, steps: reviewStep + 1 })}
				</h2>
				<SavingIndicator state={savingStateOf(save.isPending, save.isSuccess)} />
			</div>
			<div
				role="progressbar"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={progress}
				aria-label={t("applications.progress", { percent: progress })}
				className="bg-muted h-2 w-full overflow-hidden rounded-full"
			>
				<div className="bg-primary h-full rounded-full" style={{ width: `${String(progress)}%` }} />
			</div>
			{save.isError && (
				<div className="flex flex-wrap items-center gap-x-3">
					<Warning>
						{t("applications.draftNotSaved", { reason: refusalText(save.error, t("common.couldNotSave")) })}
					</Warning>
					<Button variant="ghost" onClick={saveAgain}>
						{t("common.tryAgain")}
					</Button>
				</div>
			)}
			{draft !== null && step === 0 && (
				<p className="text-muted-foreground text-sm">
					{t("applications.draftKept", { when: dateAndTime(draft.updatedAt) })}
				</p>
			)}

			{step === 0 && asksTimes && (
				<Card className="flex flex-col gap-2">
					<Field label={t("applications.zone")} hint={t("applications.zoneHint")} htmlFor="apply-zone">
						<input
							id="apply-zone"
							type="text"
							list="apply-zones"
							value={timezone}
							autoComplete="off"
							onChange={(event) => {
								setTimezone(event.target.value.trim());
							}}
							aria-invalid={zoneOk ? undefined : true}
							className={cn(FIELD, "max-w-80")}
						/>
						<datalist id="apply-zones">
							{zones.map((zone) => (
								<option key={zone} value={zone} />
							))}
						</datalist>
					</Field>
					{!zoneOk && <Warning>{t("applications.zoneUnknown")}</Warning>}
				</Card>
			)}

			{step < reviewStep ? (
				<Card className="flex flex-col gap-6">
					{(steps[step] ?? []).map((question) => (
						<AnswerField
							key={question.id}
							question={question}
							answer={answers[question.id]}
							problem={problemFor(question.id)}
							imageUrl={(imageId) => applicantImageUrl(guildId, imageId)}
							onChange={(value) => {
								answer(question.id, value);
							}}
						/>
					))}
				</Card>
			) : (
				<Card className="flex flex-col gap-4">
					<p className="text-sm">{t("applications.reviewBody")}</p>
					<AnswerSummary
						questions={form.questions}
						answers={answers}
						timezone={timezone}
						readerZone={timezone}
						imageUrl={(imageId) => applicantImageUrl(guildId, imageId)}
					/>
					{form.minAge !== null && (
						<div className="flex flex-col gap-1">
							<label className={cn(CHECK_ROW, "px-0")}>
								<input
									type="checkbox"
									checked={ageConfirmed}
									aria-invalid={ageProblem === undefined ? undefined : true}
									onChange={(event) => {
										setAgeConfirmed(event.target.checked);
										setShown((held) => held.filter((problem) => problem.questionId !== "age"));
									}}
								/>
								<span>{t("applications.ageStatement", { age: form.minAge })}</span>
							</label>
							<p className="text-muted-foreground text-xs">{t("applications.ageNotKept")}</p>
							{ageProblem !== undefined && (
								<p className="text-destructive-text text-sm" role="alert">
									{answerProblemText(ageProblem.code, ageProblem.limit, t)}
								</p>
							)}
						</div>
					)}
				</Card>
			)}

			{changed ? <Warning>{t("applications.formChanged")}</Warning> : <Refusal error={submit.error} />}

			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex gap-2">
					{step > 0 && (
						<Button
							variant="secondary"
							onClick={() => {
								setShown([]);
								goTo(step - 1);
							}}
						>
							<ArrowLeft size={15} aria-hidden="true" />
							{t("applications.back")}
						</Button>
					)}
					{draft !== null && (
						<Button
							variant="ghost"
							disabled={withdraw.isPending}
							onClick={() => {
								withdraw.mutate(undefined, { onSuccess: onDiscarded });
							}}
						>
							{t("applications.discardDraft")}
						</Button>
					)}
				</div>
				{step < reviewStep ? (
					<Button onClick={next}>
						{t("applications.next")}
						<ArrowRight size={15} aria-hidden="true" />
					</Button>
				) : (
					<Button disabled={sending || !zoneOk} onClick={send}>
						<Send size={15} aria-hidden="true" />
						{t("applications.send")}
					</Button>
				)}
			</div>
			<Refusal error={withdraw.error} />
		</section>
	);
}

function History({ guildId, history }: { guildId: string; history: OwnApplication[] }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<section aria-labelledby={`apply-history-${guildId}`} className="flex flex-col gap-3">
			<SectionHeading as="h2" id={`apply-history-${guildId}`} count={history.length}>
				{t("applications.history")}
			</SectionHeading>
			<ul className="flex flex-col gap-3">
				{history.map((application) => (
					<li key={application.id} className={cardClass("compact", "flex flex-col gap-2")}>
						<div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
							<h3 className="text-sm font-semibold tabular-nums">{application.reference}</h3>
							<Badge tone={STATUS_TONE[application.status]}>{t(STATUS_LABEL[application.status])}</Badge>
						</div>
						<p className="text-muted-foreground text-xs">
							{application.submittedAt === null
								? t("applications.neverSent")
								: t("applications.sentOn", { when: dateAndTime(application.submittedAt) })}
							{application.decidedAt !== null &&
								` · ${t("applications.decidedOn", { when: dateAndTime(application.decidedAt) })}`}
						</p>
						{application.message !== "" && (
							<blockquote className="border-border border-l-2 pl-3 text-sm whitespace-pre-line wrap-anywhere">
								{application.message}
							</blockquote>
						)}
						{application.againAt !== null && Date.parse(application.againAt) > Date.now() && (
							<p className="text-sm">{t("applications.againAt", { when: dateAndTime(application.againAt) })}</p>
						)}
					</li>
				))}
			</ul>
		</section>
	);
}
