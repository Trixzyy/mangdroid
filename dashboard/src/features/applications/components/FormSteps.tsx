import {
	type Answer,
	type AnswerProblem,
	answerProblems,
	type Answers,
	type ApplicantQuestion,
	type DraftBody,
} from "@testify/shared";
import { ArrowLeft, ArrowRight, Send } from "lucide-react";
import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CHECK_ROW } from "@/components/form";
import { Button, Card } from "@/components/primitives";
import { answerProblemText, stepsOf } from "@/features/applications/applications.utils";
import { AnswerField } from "@/features/applications/components/AnswerField";
import { AnswerSummary } from "@/features/applications/components/AnswerSummary";
import { cn } from "@/lib/cn";

const NONE: AnswerProblem[] = [];

/** Puts the reader on the first answer that needs them, on its own control where it has one. */
function focusAnswer(questionId: string): void {
	const field = document.getElementById(`answer-${questionId}`);
	field?.focus();
	field?.scrollIntoView({ block: "center" });
}

/** The form a step at a time, exactly as an applicant fills it in; the settings page previews it with this too. */
export function FormSteps({
	questions,
	minAge,
	draft,
	onDraft,
	refused = NONE,
	unsaved = NONE,
	status,
	notice,
	extra,
	sending,
	imageUrl,
	onSend,
}: {
	questions: readonly ApplicantQuestion[];
	minAge: number | null;
	draft: DraftBody;
	onDraft: Dispatch<SetStateAction<DraftBody>>;
	/** Answers the server would not take when it was sent; the first is brought into view. */
	refused?: AnswerProblem[];
	/** Answers a draft could not be saved with, said beside them without moving somebody who is typing. */
	unsaved?: AnswerProblem[];
	status: ReactNode;
	notice?: ReactNode;
	extra?: ReactNode;
	sending: boolean;
	imageUrl: (imageId: string) => string;
	onSend: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const headingId = useId();
	const heading = useRef<HTMLHeadingElement>(null);
	const [step, setStep] = useState(0);
	const [problems, setProblems] = useState<AnswerProblem[]>(refused);
	const [seenRefusal, setSeenRefusal] = useState(refused);
	/** Focused once the step it is on has been drawn; null for the step's own heading. */
	const [target, setTarget] = useState<{ questionId: string | null } | null>(null);

	const steps = stepsOf(questions);
	const reviewStep = steps.length;
	const at = Math.min(step, reviewStep);

	const show = (found: AnswerProblem[]): void => {
		setProblems(found);
		const first = found[0]?.questionId;
		if (first === undefined) return;
		const holding = steps.findIndex((held) => held.some((question) => question.id === first));
		setStep(holding === -1 ? reviewStep : holding);
		setTarget({ questionId: first });
	};

	if (refused !== seenRefusal) {
		setSeenRefusal(refused);
		if (refused.length > 0) show(refused);
	}

	useEffect(() => {
		if (target === null) return;
		if (target.questionId === null) heading.current?.focus();
		else focusAnswer(target.questionId);
	}, [target]);

	const settle = (questionId: string): void => {
		setProblems((held) => held.filter((problem) => problem.questionId !== questionId));
	};

	const answer = (questionId: string, value: Answer): void => {
		onDraft((held) => ({ ...held, answers: { ...held.answers, [questionId]: value } satisfies Answers }));
		settle(questionId);
	};

	const goTo = (next: number): void => {
		setProblems(NONE);
		setStep(next);
		setTarget({ questionId: null });
	};

	const next = (): void => {
		const found = answerProblems(steps[at] ?? [], draft.answers, true);
		if (found.length === 0) goTo(at + 1);
		else show(found);
	};

	const send = (): void => {
		const found = answerProblems(questions, draft.answers, true);
		if (minAge !== null && !draft.ageConfirmed) found.push({ questionId: "age", code: "must_confirm" });
		if (found.length > 0) show(found);
		else onSend();
	};

	const problemFor = (questionId: string): AnswerProblem | undefined =>
		[...problems, ...unsaved].find((problem) => problem.questionId === questionId);
	const ageProblem = problemFor("age");
	const percent = reviewStep === 0 ? 100 : Math.round((at / reviewStep) * 100);

	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-4">
			<div className="bg-background sticky top-0 z-10 flex flex-col gap-2 py-2">
				<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
					<h2 ref={heading} id={headingId} tabIndex={-1} className="text-base font-semibold outline-none">
						{at === reviewStep
							? t("applications.reviewStep")
							: t("applications.stepOf", { step: at + 1, steps: reviewStep + 1 })}
					</h2>
					{status}
				</div>
				<div
					role="progressbar"
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={percent}
					aria-label={t("applications.progress", { percent })}
					className="bg-muted h-2 w-full overflow-hidden rounded-full"
				>
					<div
						className="bg-primary h-full rounded-full transition-[width] duration-200"
						style={{ width: `${String(percent)}%` }}
					/>
				</div>
			</div>

			{at < reviewStep ? (
				<Card className="flex flex-col gap-6">
					{(steps[at] ?? []).map((question) => (
						<AnswerField
							key={question.id}
							question={question}
							answer={draft.answers[question.id]}
							problem={problemFor(question.id)}
							imageUrl={imageUrl}
							zone={draft.timezone}
							onZone={(timezone) => {
								onDraft((held) => ({ ...held, timezone }));
							}}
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
						questions={questions}
						answers={draft.answers}
						timezone={draft.timezone}
						readerZone={draft.timezone}
						imageUrl={imageUrl}
					/>
					{minAge !== null && (
						<div className="flex flex-col gap-1">
							<label className={cn(CHECK_ROW, "px-0")}>
								<input
									id="answer-age"
									type="checkbox"
									checked={draft.ageConfirmed}
									aria-invalid={ageProblem === undefined ? undefined : true}
									aria-describedby={ageProblem === undefined ? undefined : "answer-age-error"}
									onChange={(event) => {
										const ageConfirmed = event.target.checked;
										onDraft((held) => ({ ...held, ageConfirmed }));
										settle("age");
									}}
								/>
								<span>{t("applications.ageStatement", { age: minAge })}</span>
							</label>
							<p className="text-muted-foreground text-xs">{t("applications.ageNotKept")}</p>
							{ageProblem !== undefined && (
								<p id="answer-age-error" className="text-destructive-text text-sm" role="alert">
									{answerProblemText(ageProblem.code, ageProblem.limit, t)}
								</p>
							)}
						</div>
					)}
				</Card>
			)}

			{notice}

			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex flex-wrap gap-2">
					{at > 0 && (
						<Button
							variant="secondary"
							onClick={() => {
								goTo(at - 1);
							}}
						>
							<ArrowLeft size={15} aria-hidden="true" />
							{t("applications.back")}
						</Button>
					)}
					{extra}
				</div>
				{at < reviewStep ? (
					<Button onClick={next}>
						{t("applications.next")}
						<ArrowRight size={15} aria-hidden="true" />
					</Button>
				) : (
					<Button disabled={sending} onClick={send}>
						<Send size={15} aria-hidden="true" />
						{t("applications.send")}
					</Button>
				)}
			</div>
		</section>
	);
}
