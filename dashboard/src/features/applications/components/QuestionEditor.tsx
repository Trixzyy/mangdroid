import {
	APPLICATION_LIMITS,
	type ApplicationImageSummary,
	type ApplicationQuestion,
	CHOICE_TYPES,
	GUIDED_TYPES,
	QUESTION_TYPES,
	questionProblems,
	WRITTEN_TYPES,
} from "@testify/shared";
import { ArrowDown, ArrowUp, ChevronDown, GripVertical, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { CHECK_ROW, Field, FIELD, SELECT, Toggle, Warning } from "@/components/form";
import { RowLayout } from "@/components/form/rowLayout";
import { Badge, Button, cardClass } from "@/components/primitives";
import { freshId, QUESTION_PROBLEM_LABEL, retyped, TYPE_LABEL } from "@/features/applications/applications.utils";
import { type HandleProps } from "@/features/applications/useReorder";
import { cn } from "@/lib/cn";

function lengthFrom(text: string): number | null {
	if (text.trim() === "") return null;
	const value = Number(text);
	return Number.isInteger(value) && value >= 0 ? Math.min(value, APPLICATION_LIMITS.longMax) : null;
}

/** One question as a manager edits it; nothing is saved until the whole list is. */
export function QuestionEditor({
	question,
	index,
	count,
	images,
	imageUrl,
	open,
	onOpen,
	handle,
	dragged,
	dropLine,
	onChange,
	onMove,
	onRemove,
}: {
	question: ApplicationQuestion;
	index: number;
	count: number;
	images: ApplicationImageSummary[];
	imageUrl: (imageId: string) => string;
	open: boolean;
	onOpen: (open: boolean) => void;
	handle: HandleProps;
	dragged: boolean;
	/** Where a dragged question would land: above this one, or below it for the last. */
	dropLine: "above" | "below" | null;
	onChange: (question: ApplicationQuestion) => void;
	onMove: (to: number) => void;
	onRemove: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const id = `q-${question.id}`;
	const set = (patch: Partial<ApplicationQuestion>): void => {
		onChange({ ...question, ...patch });
	};
	const problems = questionProblems(question);
	const broken =
		problems.length > 0 || question.title.trim() === "" || question.options.some(({ label }) => label.trim() === "");
	const written = WRITTEN_TYPES.includes(question.type);
	const choice = CHOICE_TYPES.includes(question.type);
	const knowledge = question.type === "knowledge";
	const number = index + 1;

	return (
		<li className={cardClass("none", "relative", dragged ? "opacity-50" : "")} aria-labelledby={`${id}-heading`}>
			{dropLine !== null && (
				<span
					aria-hidden="true"
					className={cn(
						"bg-primary pointer-events-none absolute inset-x-0 h-1 rounded-full",
						dropLine === "above" ? "-top-2.5" : "-bottom-2.5",
					)}
				/>
			)}
			<div className="flex items-center gap-1 p-2">
				<button
					type="button"
					id={`${id}-handle`}
					aria-label={t("applications.dragQuestion", { number })}
					aria-describedby="question-drag-help"
					className="text-muted-foreground hover:text-foreground rounded-field flex size-11 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
					{...handle}
				>
					<GripVertical size={18} aria-hidden="true" />
				</button>
				<h3 id={`${id}-heading`} className="min-w-0 flex-1">
					<button
						type="button"
						aria-expanded={open}
						aria-controls={`${id}-body`}
						onClick={() => {
							onOpen(!open);
						}}
						className="rounded-field flex min-h-11 w-full items-center gap-3 px-2 py-1 text-left"
					>
						<span className="flex min-w-0 flex-1 flex-col">
							<span className={cn("text-sm font-semibold wrap-anywhere", !open && "line-clamp-2")}>
								{question.title.trim() === "" ? t("applications.untitled") : question.title}
							</span>
							<span className="text-muted-foreground text-xs font-normal">
								{t("applications.questionNumber", { number, type: t(TYPE_LABEL[question.type]) })}
							</span>
						</span>
						{broken && !open && <Badge tone="warning">{t("applications.needsFixing")}</Badge>}
						<ChevronDown
							size={16}
							aria-hidden="true"
							className={cn(
								"text-muted-foreground shrink-0 transition-transform duration-200 ease-out",
								open && "rotate-180",
							)}
						/>
					</button>
				</h3>
			</div>
			<div id={`${id}-body`} hidden={!open} className={open ? "flex flex-col gap-4 px-6 pb-6" : ""}>
				<RowLayout.Provider value={false}>
					<div className="flex flex-wrap items-center justify-end gap-2">
						<div className="flex gap-1">
							<Button
								variant="ghost"
								aria-label={t("applications.moveUp", { number })}
								disabled={index === 0}
								onClick={() => {
									onMove(index - 1);
								}}
							>
								<ArrowUp size={15} aria-hidden="true" />
							</Button>
							<Button
								variant="ghost"
								aria-label={t("applications.moveDown", { number })}
								disabled={index === count - 1}
								onClick={() => {
									onMove(index + 1);
								}}
							>
								<ArrowDown size={15} aria-hidden="true" />
							</Button>
							<Button variant="ghost" aria-label={t("applications.removeQuestion", { number })} onClick={onRemove}>
								<Trash2 size={15} aria-hidden="true" />
							</Button>
						</div>
					</div>

					<div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem] [&>*]:min-w-0">
						<Field label={t("applications.questionTitle")} htmlFor={`${id}-title`}>
							<input
								id={`${id}-title`}
								type="text"
								value={question.title}
								maxLength={APPLICATION_LIMITS.titleMax}
								onChange={(event) => {
									set({ title: event.target.value });
								}}
								className={FIELD}
							/>
						</Field>
						<Field label={t("applications.questionType")} htmlFor={`${id}-type`}>
							<select
								id={`${id}-type`}
								className={SELECT}
								value={question.type}
								onChange={(event) => {
									const type = QUESTION_TYPES.find((option) => option === event.target.value);
									if (type !== undefined) onChange(retyped(question, type));
								}}
							>
								{QUESTION_TYPES.map((type) => (
									<option key={type} value={type}>
										{t(TYPE_LABEL[type])}
									</option>
								))}
							</select>
						</Field>
					</div>

					<Field label={t("applications.questionDescription")} htmlFor={`${id}-description`}>
						<textarea
							id={`${id}-description`}
							rows={2}
							value={question.description}
							maxLength={APPLICATION_LIMITS.descriptionMax}
							onChange={(event) => {
								set({ description: event.target.value });
							}}
							className={cn(FIELD, "resize-y")}
						/>
					</Field>

					{question.type !== "info" && (
						<Toggle
							label={t("applications.questionRequired")}
							checked={question.required}
							onChange={(required) => {
								set({ required });
							}}
						/>
					)}

					{written && (
						<div className="flex flex-wrap gap-4">
							<Field label={t("applications.minLength")} htmlFor={`${id}-min`}>
								<input
									id={`${id}-min`}
									type="number"
									inputMode="numeric"
									min={0}
									value={question.minLength ?? ""}
									onChange={(event) => {
										set({ minLength: lengthFrom(event.target.value) });
									}}
									className={cn(FIELD, "max-w-32 tabular-nums")}
								/>
							</Field>
							<Field label={t("applications.maxLength")} htmlFor={`${id}-max`}>
								<input
									id={`${id}-max`}
									type="number"
									inputMode="numeric"
									min={1}
									max={question.type === "short" ? APPLICATION_LIMITS.shortMax : APPLICATION_LIMITS.longMax}
									value={question.maxLength ?? ""}
									onChange={(event) => {
										const length = lengthFrom(event.target.value);
										set({ maxLength: length === 0 ? null : length });
									}}
									className={cn(FIELD, "max-w-32 tabular-nums")}
								/>
							</Field>
						</div>
					)}

					{choice && (
						<fieldset className="flex flex-col gap-2">
							<legend className="mb-2 text-sm font-medium">
								{knowledge ? t("applications.optionsKnowledge") : t("applications.options")}
							</legend>
							<ul className="flex flex-col gap-2">
								{question.options.map((option, at) => (
									<li key={option.id} className="flex min-w-0 items-center gap-2">
										{knowledge && (
											<label className={cn(CHECK_ROW, "shrink-0")}>
												<input
													type="checkbox"
													checked={question.correct.includes(option.id)}
													onChange={(event) => {
														const correct = event.target.checked
															? [...question.correct, option.id]
															: question.correct.filter((right) => right !== option.id);
														set({ correct: question.allowMany ? correct : correct.slice(-1) });
													}}
												/>
												<span className="sr-only">{t("applications.markRight", { number: at + 1 })}</span>
											</label>
										)}
										<label htmlFor={`${id}-option-${option.id}`} className="sr-only">
											{t("applications.optionLabel", { number: at + 1 })}
										</label>
										<input
											id={`${id}-option-${option.id}`}
											type="text"
											value={option.label}
											maxLength={APPLICATION_LIMITS.optionMax}
											onChange={(event) => {
												set({
													options: question.options.map((item) =>
														item.id === option.id ? { ...item, label: event.target.value } : item,
													),
												});
											}}
											className={cn(FIELD, "min-w-0 grow")}
										/>
										<Button
											variant="ghost"
											aria-label={t("applications.removeOption", { number: at + 1 })}
											disabled={question.options.length <= 2}
											onClick={() => {
												set({
													options: question.options.filter((item) => item.id !== option.id),
													correct: question.correct.filter((right) => right !== option.id),
												});
											}}
										>
											<Trash2 size={15} aria-hidden="true" />
										</Button>
									</li>
								))}
							</ul>
							<div>
								<Button
									variant="secondary"
									disabled={question.options.length >= APPLICATION_LIMITS.maxOptions}
									onClick={() => {
										set({
											options: [
												...question.options,
												{ id: freshId(question.options.map((item) => item.id)), label: "" },
											],
										});
									}}
								>
									<Plus size={15} aria-hidden="true" />
									{t("applications.addOption")}
								</Button>
							</div>
							{knowledge && (
								<Toggle
									label={t("applications.allowMany")}
									checked={question.allowMany}
									onChange={(allowMany) => {
										set({ allowMany, correct: allowMany ? question.correct : question.correct.slice(-1) });
									}}
								/>
							)}
						</fieldset>
					)}

					{question.type === "image_scenario" && (
						<Field label={t("applications.picture")} hint={t("applications.pictureHint")} htmlFor={`${id}-image`}>
							<select
								id={`${id}-image`}
								className={SELECT}
								value={question.imageId ?? ""}
								onChange={(event) => {
									set({ imageId: event.target.value === "" ? null : event.target.value });
								}}
							>
								<option value="">{t("applications.noPicture")}</option>
								{images.map((image, at) => (
									<option key={image.id} value={image.id}>
										{t("applications.pictureName", { number: at + 1, width: image.width, height: image.height })}
									</option>
								))}
							</select>
							{question.imageId !== null && (
								<img
									src={imageUrl(question.imageId)}
									alt={t("applications.pictureAlt")}
									className="border-border mt-2 max-h-48 w-fit max-w-full rounded-field border object-contain"
								/>
							)}
						</Field>
					)}

					{GUIDED_TYPES.includes(question.type) && (
						<div className="flex flex-col gap-4">
							<p className="text-muted-foreground text-xs">{t("applications.staffOnly")}</p>
							<Field label={t("applications.rubricGuide")} htmlFor={`${id}-rubric`}>
								<textarea
									id={`${id}-rubric`}
									rows={2}
									value={question.rubric}
									maxLength={APPLICATION_LIMITS.guidanceMax}
									onChange={(event) => {
										set({ rubric: event.target.value });
									}}
									className={cn(FIELD, "resize-y")}
								/>
							</Field>
							<Field label={t("applications.expected")} htmlFor={`${id}-expected`}>
								<textarea
									id={`${id}-expected`}
									rows={2}
									value={question.expected}
									maxLength={APPLICATION_LIMITS.guidanceMax}
									onChange={(event) => {
										set({ expected: event.target.value });
									}}
									className={cn(FIELD, "resize-y")}
								/>
							</Field>
						</div>
					)}

					{problems.map((problem) => (
						<Warning key={problem}>{t(QUESTION_PROBLEM_LABEL[problem])}</Warning>
					))}
				</RowLayout.Provider>
			</div>
		</li>
	);
}
