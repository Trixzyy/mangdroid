import {
	answerable,
	type AnswerProblem,
	type ApplyForm,
	type DraftBody,
	keptAnswers,
	type OwnApplication,
	UNDER_REVIEW,
} from "@testify/shared";
import { AlertTriangle, Check, ClipboardCheck, Loader2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { LeaveGuard } from "@/app/LeaveGuard";
import { Refusal, Warning } from "@/components/form";
import {
	Avatar,
	Badge,
	Button,
	Card,
	cardClass,
	Disclosure,
	PageHeader,
	SectionHeading,
	Skeleton,
} from "@/components/primitives";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { minutesToFill, readAnswerIssue, STATUS_LABEL, STATUS_TONE } from "@/features/applications/applications.utils";
import { EligibilityList } from "@/features/applications/components/EligibilityList";
import { FormSteps } from "@/features/applications/components/FormSteps";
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
import { formatUnit } from "@/lib/intl";

const AUTOSAVE_MS = 1_500;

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
	const taking = !waiting && form.enabled && form.open;

	return (
		<>
			<PageHeader title={form.panelTitle} subtitle={t("applications.applySubtitle", { server: form.server.name })} />

			<Card className="flex flex-col gap-3">
				<div className="flex items-center gap-3">
					<Avatar name={form.server.name} url={form.server.iconUrl} seed={form.server.id} />
					<h2 className="min-w-0 text-base font-semibold wrap-anywhere">{form.server.name}</h2>
				</div>
				<p className="text-sm whitespace-pre-line wrap-anywhere">{form.panelDescription}</p>
				{taking && form.eligibility.eligible && (
					<>
						<p className="text-sm">
							{t("applications.whatToExpect", {
								count: form.questions.filter(answerable).length,
								time: formatUnit(minutesToFill(form.questions), "minute", { display: "long" }),
							})}{" "}
							{t("applications.draftIsKept", {
								length: formatUnit(form.draftDays, "day", { display: "long" }),
							})}
						</p>
						<Disclosure label={t("applications.eligibilityMet")} defaultOpen={false}>
							<EligibilityList checks={form.eligibility.checks} label={t("applications.eligibilityHeading")} />
						</Disclosure>
					</>
				)}
			</Card>

			{waiting ? (
				<Waiting guildId={guildId} application={current} />
			) : !taking ? (
				<Warning>{t("applications.notTaking")}</Warning>
			) : (
				!form.eligibility.eligible && (
					<section aria-labelledby="apply-eligibility" className={cardClass("default", "flex flex-col gap-3")}>
						<h2 id="apply-eligibility" className="text-base font-semibold">
							{t("applications.eligibilityHeading")}
						</h2>
						<EligibilityList checks={form.eligibility.checks} label={t("applications.eligibilityHeading")} />
						<p className="text-sm">{t("applications.notEligible")}</p>
					</section>
				)
			)}

			{taking && form.eligibility.eligible && (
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

/** Whether the draft is kept, said at every moment there is one; a refusal says why and offers to try again. */
function DraftStatus({
	state,
	reason,
	onRetry,
}: {
	state: "empty" | "saving" | "saved" | "failed";
	reason: string;
	onRetry: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<div className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs">
			<span role="status" className={cn("flex min-w-0 items-center gap-2", STATUS_TINT[state])}>
				{state === "saving" && <Loader2 size={13} className="shrink-0 animate-spin" aria-hidden="true" />}
				{state === "saved" && <Check size={13} className="shrink-0" aria-hidden="true" />}
				{state === "failed" && <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />}
				<span className="min-w-0 wrap-anywhere">
					{state === "empty"
						? t("applications.savesAsYouGo")
						: state === "saving"
							? t("common.savingEllipsis")
							: state === "saved"
								? t("common.saved")
								: t("applications.draftNotSaved", { reason })}
				</span>
			</span>
			{state === "failed" && (
				<button type="button" onClick={onRetry} className={cn(INLINE_TARGET, "text-accent underline")}>
					{t("common.tryAgain")}
				</button>
			)}
		</div>
	);
}

const STATUS_TINT = {
	empty: "text-muted-foreground",
	saving: "text-muted-foreground",
	saved: "text-success",
	failed: "text-warning",
} as const;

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
	const opened = startEmpty ? null : form.current;
	const [draft, setDraft] = useState<DraftBody>(() => ({
		answers: opened?.answers ?? {},
		timezone: opened?.timezone ?? readerTimeZone(),
		ageConfirmed: opened?.ageConfirmed ?? false,
	}));
	const [confirming, setConfirming] = useState(false);
	const save = useSaveDraft(guildId);
	const submit = useSubmitApplication(guildId);
	const withdraw = useWithdrawApplication(guildId);

	const written = (body: DraftBody): string =>
		JSON.stringify({ ...body, answers: keptAnswers(form.questions, body.answers) });
	const payload = written(draft);
	const [stored, setStored] = useState(() => (opened === null ? null : payload));
	const settled = useDebounced(payload, AUTOSAVE_MS);
	const sent = useRef(stored);
	const latest = useRef(payload);
	/** Sent or deleted, after which a last save would bring back a draft nobody wants. */
	const finished = useRef(false);
	const { mutate } = save;
	const sending = submit.isPending || withdraw.isPending;
	const empty = stored === null && Object.keys(draft.answers).length === 0;

	const store = useCallback(
		(body: string): void => {
			sent.current = body;
			mutate(JSON.parse(body) as DraftBody, {
				onSuccess: () => {
					setStored(body);
				},
			});
		},
		[mutate],
	);

	useEffect(() => {
		if (sending || settled !== payload || settled === sent.current || (sent.current === null && empty)) return;
		store(settled);
	}, [settled, payload, sending, empty, store]);

	useEffect(() => {
		latest.current = empty ? "" : payload;
	}, [payload, empty]);

	// Leaving inside the pause before a save would otherwise lose the last few words.
	useEffect(
		() => () => {
			if (finished.current || latest.current === "" || latest.current === sent.current) return;
			mutate(JSON.parse(latest.current) as DraftBody);
		},
		[mutate],
	);

	/** The refusal itself is shown from the mutation it came from. */
	const finish = (run: () => Promise<unknown>, then?: () => void): void => {
		finished.current = true;
		run().then(then, () => {
			finished.current = false;
		});
	};

	const refused = useMemo(() => problemsFrom(submit.error), [submit.error]);
	const unsaved = useMemo(() => problemsFrom(save.error), [save.error]);
	const changed = submit.error instanceof ApiError && submit.error.code === "form_changed";
	const state = empty ? "empty" : save.isError ? "failed" : payload === stored ? "saved" : "saving";

	return (
		<>
			<LeaveGuard when={state === "failed"} />
			<FormSteps
				questions={form.questions}
				minAge={form.minAge}
				draft={draft}
				onDraft={setDraft}
				refused={refused}
				unsaved={unsaved}
				sending={sending}
				imageUrl={(imageId) => applicantImageUrl(guildId, imageId)}
				status={
					<DraftStatus
						state={state}
						reason={refusalText(save.error, t("common.couldNotSave"))}
						onRetry={() => {
							store(payload);
						}}
					/>
				}
				notice={
					<>
						{changed ? <Warning>{t("applications.formChanged")}</Warning> : <Refusal error={submit.error} />}
						<Refusal error={withdraw.error} />
					</>
				}
				extra={
					stored !== null &&
					(confirming ? (
						<>
							<Button
								variant="destructive"
								disabled={sending}
								onClick={() => {
									finish(() => withdraw.mutateAsync(), onDiscarded);
								}}
							>
								{t("applications.discardConfirm")}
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
							variant="ghost"
							onClick={() => {
								setConfirming(true);
							}}
						>
							{t("applications.discardDraft")}
						</Button>
					))
				}
				onSend={() => {
					finish(() => submit.mutateAsync({ ...(JSON.parse(payload) as DraftBody), version: form.version }));
				}}
			/>
		</>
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
