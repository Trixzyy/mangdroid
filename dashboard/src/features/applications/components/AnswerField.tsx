import {
	type Answer,
	type AnswerProblem,
	type ApplicantQuestion,
	EMPTY_WEEK,
	lengthBounds,
	WRITTEN_TYPES,
} from "@testify/shared";
import { useTranslation } from "react-i18next";
import { CHECK_ROW, FIELD } from "@/components/form";
import { answerProblemText } from "@/features/applications/applications.utils";
import { AvailabilityEditor } from "@/features/applications/components/AvailabilityEditor";
import { cn } from "@/lib/cn";

/** One question as an applicant answers it, with what is wrong with the answer said beside it. */
export function AnswerField({
	question,
	answer,
	problem,
	imageUrl,
	zone,
	onZone,
	onChange,
}: {
	question: ApplicantQuestion;
	answer: Answer | undefined;
	problem: AnswerProblem | undefined;
	imageUrl: (imageId: string) => string;
	/** The zone an availability answer is written in. */
	zone: string;
	onZone: (zone: string) => void;
	onChange: (answer: Answer) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const id = `answer-${question.id}`;
	const hintId = `${id}-hint`;
	const errorId = `${id}-error`;
	const countId = `${id}-count`;
	const described = [
		question.description === "" ? null : hintId,
		problem === undefined ? null : errorId,
		WRITTEN_TYPES.includes(question.type) ? countId : null,
	]
		.filter((part) => part !== null)
		.join(" ");
	const aria = {
		"aria-invalid": problem === undefined ? undefined : true,
		"aria-describedby": described === "" ? undefined : described,
	} as const;
	const heading = (
		<>
			{question.title}
			{question.required && question.type !== "info" && (
				<span className="text-muted-foreground"> {t("applications.requiredMark")}</span>
			)}
		</>
	);
	const description =
		question.description === "" ? null : (
			<p id={hintId} className="text-muted-foreground text-sm whitespace-pre-line wrap-anywhere">
				{question.description}
			</p>
		);
	const error =
		problem === undefined ? null : (
			<p id={errorId} className="text-destructive-text text-sm" role="alert">
				{answerProblemText(problem.code, problem.limit, t)}
			</p>
		);
	const picture =
		question.imageId === null ? null : (
			<img
				src={imageUrl(question.imageId)}
				alt={t("applications.scenarioPicture")}
				className="border-border rounded-field max-h-96 w-fit max-w-full border object-contain"
			/>
		);

	if (question.type === "info") {
		return (
			<section className="flex flex-col gap-2" aria-labelledby={`${id}-title`}>
				<h3 id={`${id}-title`} className="text-base font-semibold wrap-anywhere">
					{question.title}
				</h3>
				{description}
			</section>
		);
	}

	if (WRITTEN_TYPES.includes(question.type)) {
		const text = answer?.text ?? "";
		const { min, max } = lengthBounds(question);
		const short = question.type === "short";
		return (
			<div className="flex flex-col gap-2">
				<label htmlFor={id} className="text-sm font-medium wrap-anywhere">
					{heading}
				</label>
				{description}
				{picture}
				{short ? (
					<input
						id={id}
						type="text"
						value={text}
						maxLength={max}
						onChange={(event) => {
							onChange({ text: event.target.value });
						}}
						className={FIELD}
						{...aria}
					/>
				) : (
					<textarea
						id={id}
						rows={6}
						value={text}
						maxLength={max}
						onChange={(event) => {
							onChange({ text: event.target.value });
						}}
						className={cn(FIELD, "resize-y")}
						{...aria}
					/>
				)}
				<span id={countId} className="text-muted-foreground text-xs tabular-nums">
					{min > 0
						? t("applications.counterMin", { length: text.length, max, min })
						: t("common.partOf", { part: text.length, whole: max })}
				</span>
				{error}
			</div>
		);
	}

	if (question.type === "checkbox") {
		return (
			<div className="flex flex-col gap-2">
				{description}
				<label className={cn(CHECK_ROW, "px-0")}>
					<input
						id={id}
						type="checkbox"
						checked={answer?.checked === true}
						onChange={(event) => {
							onChange({ checked: event.target.checked });
						}}
						{...aria}
					/>
					<span className="wrap-anywhere">{heading}</span>
				</label>
				{error}
			</div>
		);
	}

	if (question.type === "availability") {
		return (
			<fieldset id={id} tabIndex={-1} className="flex flex-col gap-2 outline-none" {...aria}>
				<legend className="mb-2 text-sm font-medium wrap-anywhere">{heading}</legend>
				{description}
				<AvailabilityEditor
					id={id}
					label={question.title}
					zone={zone}
					onZone={onZone}
					week={answer?.availability ?? EMPTY_WEEK}
					onChange={(availability) => {
						onChange({ availability });
					}}
				/>
				{error}
			</fieldset>
		);
	}

	const many = question.type === "multiple" || (question.type === "knowledge" && question.allowMany);
	const chosen = answer?.choices ?? [];
	return (
		<fieldset id={id} tabIndex={-1} className="flex flex-col gap-2 outline-none" {...aria}>
			<legend className="mb-2 text-sm font-medium wrap-anywhere">{heading}</legend>
			{description}
			{many && <p className="text-muted-foreground text-xs">{t("applications.pickMany")}</p>}
			<div className="flex flex-col">
				{question.options.map((option) => (
					<label key={option.id} className={cn(CHECK_ROW, "px-0")}>
						<input
							type={many ? "checkbox" : "radio"}
							name={id}
							checked={chosen.includes(option.id)}
							onChange={(event) => {
								const choices = many
									? event.target.checked
										? [...chosen, option.id]
										: chosen.filter((choice) => choice !== option.id)
									: [option.id];
								onChange({ choices });
							}}
						/>
						<span className="wrap-anywhere">{option.label}</span>
					</label>
				))}
			</div>
			{error}
		</fieldset>
	);
}
