import {
	answerable,
	APPLICATION_LIMITS,
	type ApplicationQuestion,
	type ApplicationSettings,
	QUESTION_TYPES,
	questionProblems,
	type QuestionType,
} from "@testify/shared";
import { Download, ImagePlus, ListChecks, Plus, Save, Sparkles, Trash2, Undo2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LeaveGuard } from "@/app/LeaveGuard";
import { Field, FIELD, Refusal, SELECT, SettingRows, Warning } from "@/components/form";
import { Button, Disclosure, EmptyState, SegmentedControl } from "@/components/primitives";
import {
	blankQuestion,
	freshId,
	fromBank,
	isLongForm,
	minutesToFill,
	moved,
	QUESTION_BANK,
	readySet,
	TYPE_LABEL,
} from "@/features/applications/applications.utils";
import { FormPreview } from "@/features/applications/components/FormPreview";
import { QuestionEditor } from "@/features/applications/components/QuestionEditor";
import {
	managerImageUrl,
	useDeleteImage,
	useDeleteTemplate,
	useLoadTemplate,
	useSaveQuestions,
	useSaveTemplate,
	useTemplates,
	useUploadImage,
} from "@/features/applications/useApplications";
import { landing, useReorder } from "@/features/applications/useReorder";
import { useDraft } from "@/hooks/useDraft";
import { cn } from "@/lib/cn";
import { shortDate } from "@/lib/datetime";
import { formatUnit } from "@/lib/intl";
import { sanitiseInput } from "@/lib/sanitise";

const PICTURE_TYPES = "image/png,image/jpeg,image/webp,image/gif";

/** Every text cleaned as the server will clean it, so what is checked here is what is sent. */
function cleaned(questions: readonly ApplicationQuestion[]): ApplicationQuestion[] {
	return questions.map((question) => ({
		...question,
		title: sanitiseInput(question.title).trim(),
		description: sanitiseInput(question.description).trim(),
		rubric: sanitiseInput(question.rubric).trim(),
		expected: sanitiseInput(question.expected).trim(),
		options: question.options.map((option) => ({ ...option, label: sanitiseInput(option.label).trim() })),
	}));
}

function savable(questions: readonly ApplicationQuestion[]): boolean {
	return questions.every(
		(question) =>
			question.title !== "" &&
			question.options.every((option) => option.label !== "") &&
			questionProblems(question).length === 0,
	);
}

export function QuestionsTab({
	guildId,
	settings,
}: {
	guildId: string;
	settings: ApplicationSettings;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [draft, setDraft] = useDraft(settings.questions);
	const [newType, setNewType] = useState<QuestionType>("long");
	const [templateName, setTemplateName] = useState("");
	const save = useSaveQuestions(guildId);
	const templates = useTemplates(guildId);
	const saveTemplate = useSaveTemplate(guildId);
	const loadTemplate = useLoadTemplate(guildId);
	const deleteTemplate = useDeleteTemplate(guildId);
	const upload = useUploadImage(guildId);
	const removeImage = useDeleteImage(guildId);
	const uploadId = useId();

	const [view, setView] = useState<"edit" | "preview">("edit");
	const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
	const [moveSaid, setMoveSaid] = useState("");
	const list = useRef<HTMLOListElement>(null);
	const refocus = useRef<string | null>(null);

	const move = (from: number, to: number): void => {
		const question = draft[from];
		if (question === undefined || to < 0 || to >= draft.length) return;
		refocus.current = question.id;
		setDraft((questions) => moved(questions, from, to));
		setMoveSaid(t("applications.movedTo", { number: to + 1, count: draft.length }));
	};
	const { drag, handle } = useReorder(list, draft.length, move);

	// Moving a row in the page takes focus off it, which would strand somebody pressing the arrow keys.
	useEffect(() => {
		if (refocus.current === null) return;
		document.getElementById(`q-${refocus.current}-handle`)?.focus({ preventScroll: true });
		refocus.current = null;
	}, [draft]);

	const dirty = JSON.stringify(draft) !== JSON.stringify(settings.questions);
	const ready = cleaned(draft);
	const ok = savable(ready);
	const full = draft.length >= APPLICATION_LIMITS.maxQuestions;
	const add = (question: ApplicationQuestion): void => {
		setDraft((questions) => [...questions, question]);
		setOpened((held) => new Set([...held, question.id]));
	};
	const imageUrl = (imageId: string): string => managerImageUrl(guildId, imageId);

	const saveButtons = (
		<div className="flex flex-wrap gap-2">
			<Button
				variant="secondary"
				disabled={save.isPending}
				onClick={() => {
					setDraft(settings.questions);
				}}
			>
				<Undo2 size={15} aria-hidden="true" />
				<span className="max-sm:sr-only">{t("applications.discard")}</span>
			</Button>
			<Button
				disabled={!ok || save.isPending}
				onClick={() => {
					save.mutate({ questions: ready, version: settings.version });
				}}
			>
				<Save size={15} aria-hidden="true" />
				{t("applications.saveQuestions")}
			</Button>
		</div>
	);

	return (
		<div className="flex flex-col gap-6">
			<LeaveGuard when={dirty} />

			<div className="flex flex-wrap items-center justify-between gap-3">
				<SegmentedControl
					label={t("applications.viewLabel")}
					segments={[
						{ value: "edit", label: t("applications.viewEdit") },
						{ value: "preview", label: t("applications.viewPreview") },
					]}
					value={view}
					onChange={setView}
				/>
				{draft.length > 0 && (
					<p className="text-muted-foreground text-sm">
						{t("applications.whatToExpect", {
							count: draft.filter(answerable).length,
							time: formatUnit(minutesToFill(draft), "minute", { display: "long" }),
						})}
					</p>
				)}
			</div>
			{isLongForm(draft) && <Warning>{t("applications.longForm")}</Warning>}

			{view === "preview" && draft.length > 0 && (
				<FormPreview guildId={guildId} questions={ready} minAge={settings.eligibility.minAge} />
			)}
			{view === "preview" && draft.length === 0 && (
				<p className="text-muted-foreground text-sm">{t("applications.previewEmpty")}</p>
			)}
			{view === "edit" && (
				<>
					<SettingRows
						title={t("applications.questions")}
						description={t("applications.questionsBody", { max: APPLICATION_LIMITS.maxQuestions })}
					>
						<p id="question-drag-help" className="text-muted-foreground text-sm">
							{t("applications.dragHelp")}
						</p>
						<p role="status" className="sr-only">
							{moveSaid}
						</p>
						{draft.length === 0 ? (
							<EmptyState
								icon={<ListChecks size={28} aria-hidden="true" />}
								title={t("applications.noQuestions")}
								body={t("applications.noQuestionsBody")}
								action={
									<Button
										onClick={() => {
											setDraft(readySet(t));
										}}
									>
										<Sparkles size={15} aria-hidden="true" />
										{t("applications.startReady")}
									</Button>
								}
							/>
						) : (
							<ol ref={list} className="flex flex-col gap-4">
								{draft.map((question, index) => (
									<QuestionEditor
										key={question.id}
										question={question}
										index={index}
										count={draft.length}
										images={settings.images}
										imageUrl={imageUrl}
										open={opened.has(question.id)}
										onOpen={(open) => {
											setOpened((held) => {
												const next = new Set(held);
												if (open) next.add(question.id);
												else next.delete(question.id);
												return next;
											});
										}}
										handle={handle(index)}
										dragged={drag?.from === index}
										dropLine={
											drag === null || landing(drag) === drag.from
												? null
												: drag.gap === index
													? "above"
													: drag.gap === draft.length && index === draft.length - 1
														? "below"
														: null
										}
										onChange={(next) => {
											setDraft((questions) => questions.map((item) => (item.id === next.id ? next : item)));
										}}
										onMove={(to) => {
											move(index, to);
										}}
										onRemove={() => {
											setDraft((questions) => questions.filter((item) => item.id !== question.id));
										}}
									/>
								))}
							</ol>
						)}
						<div className="flex flex-wrap items-end gap-3">
							<Field label={t("applications.newQuestionType")} htmlFor="app-new-type">
								<select
									id="app-new-type"
									className={SELECT}
									value={newType}
									onChange={(event) => {
										const type = QUESTION_TYPES.find((option) => option === event.target.value);
										if (type !== undefined) setNewType(type);
									}}
								>
									{QUESTION_TYPES.map((type) => (
										<option key={type} value={type}>
											{t(TYPE_LABEL[type])}
										</option>
									))}
								</select>
							</Field>
							<Button
								variant="secondary"
								disabled={full}
								onClick={() => {
									add(blankQuestion(newType, freshId(draft.map((item) => item.id)), ""));
								}}
							>
								<Plus size={15} aria-hidden="true" />
								{t("applications.addQuestion")}
							</Button>
						</div>
					</SettingRows>

					<Disclosure label={t("applications.bank")} defaultOpen={settings.questions.length === 0}>
						<p className="text-muted-foreground mb-3 text-sm">{t("applications.bankBody")}</p>
						<ul className="flex flex-col gap-2">
							{QUESTION_BANK.map((entry) => (
								<li
									key={entry.key}
									className="bg-card border-border rounded-field flex flex-wrap items-center justify-between gap-3 border px-4 py-3"
								>
									<span className="min-w-0 grow basis-64 text-sm">
										{t(entry.title)}
										<span className="text-muted-foreground block text-xs">{t(TYPE_LABEL[entry.type])}</span>
									</span>
									<Button
										variant="secondary"
										disabled={full}
										aria-label={t("applications.bankAdd", { title: t(entry.title) })}
										onClick={() => {
											add(fromBank(entry, freshId(draft.map((item) => item.id)), t));
										}}
									>
										<Plus size={15} aria-hidden="true" />
										{t("applications.bankAddShort")}
									</Button>
								</li>
							))}
						</ul>
					</Disclosure>

					<SettingRows
						title={t("applications.pictures")}
						description={t("applications.picturesBody", {
							size: formatUnit(APPLICATION_LIMITS.imageMaxBytes / 1024 / 1024, "megabyte"),
							max: APPLICATION_LIMITS.imagesPerServer,
						})}
					>
						<div className="flex flex-col gap-2">
							<label
								htmlFor={uploadId}
								className={cn(
									"border-border bg-muted rounded-field inline-flex w-fit cursor-pointer items-center gap-2 border px-3 py-2 text-sm",
									upload.isPending && "opacity-60",
								)}
							>
								<ImagePlus size={15} aria-hidden="true" />
								{t("applications.uploadPicture")}
							</label>
							<input
								id={uploadId}
								type="file"
								accept={PICTURE_TYPES}
								className="sr-only"
								disabled={upload.isPending || settings.images.length >= APPLICATION_LIMITS.imagesPerServer}
								onChange={(event) => {
									const file = event.target.files?.[0];
									event.target.value = "";
									if (file !== undefined) upload.mutate(file);
								}}
							/>
							<Refusal error={upload.error} />
						</div>
						{settings.images.length > 0 && (
							<ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 [&>li]:min-w-0">
								{settings.images.map((image, at) => (
									<li key={image.id} className="flex flex-col gap-2">
										<img
											src={imageUrl(image.id)}
											alt={t("applications.pictureName", { number: at + 1, width: image.width, height: image.height })}
											className="border-border rounded-field aspect-video w-full border object-contain"
											loading="lazy"
										/>
										<Button
											variant="ghost"
											disabled={removeImage.isPending}
											onClick={() => {
												removeImage.mutate(image.id);
											}}
										>
											<Trash2 size={15} aria-hidden="true" />
											{t("applications.deletePicture", { number: at + 1 })}
										</Button>
									</li>
								))}
							</ul>
						)}
						<Refusal error={removeImage.error} />
					</SettingRows>

					<SettingRows
						title={t("applications.templates")}
						description={t("applications.templatesBody", { max: APPLICATION_LIMITS.templatesPerServer })}
					>
						<form
							className="flex flex-wrap items-end gap-3"
							onSubmit={(event) => {
								event.preventDefault();
								saveTemplate.mutate(
									{ name: sanitiseInput(templateName).trim(), questions: cleaned(settings.questions) },
									{
										onSuccess: () => {
											setTemplateName("");
										},
									},
								);
							}}
						>
							<Field
								label={t("applications.templateName")}
								htmlFor="app-template-name"
								hint={t("applications.templateNameHint")}
							>
								<input
									id="app-template-name"
									type="text"
									value={templateName}
									maxLength={APPLICATION_LIMITS.templateNameMax}
									onChange={(event) => {
										setTemplateName(event.target.value);
									}}
									className={FIELD}
								/>
							</Field>
							<Button
								type="submit"
								variant="secondary"
								disabled={saveTemplate.isPending || templateName.trim() === "" || settings.questions.length === 0}
							>
								<Save size={15} aria-hidden="true" />
								{t("applications.saveTemplate")}
							</Button>
						</form>
						<Refusal error={saveTemplate.error} />
						{(templates.data ?? []).length > 0 && (
							<ul className="flex flex-col gap-2">
								{(templates.data ?? []).map((template) => (
									<li key={template.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3">
										<span className="min-w-0 wrap-anywhere text-sm">
											{template.name}
											<span className="text-muted-foreground block text-xs">
												{t("applications.templateMeta", {
													count: template.questions,
													date: shortDate(template.createdAt),
												})}
											</span>
										</span>
										<span className="flex gap-2">
											<Button
												variant="secondary"
												disabled={loadTemplate.isPending}
												onClick={() => {
													loadTemplate.mutate(template.id, {
														onSuccess: (loaded) => {
															setDraft(loaded.questions);
														},
													});
												}}
											>
												<Download size={15} aria-hidden="true" />
												{t("applications.useTemplate")}
											</Button>
											<Button
												variant="ghost"
												aria-label={t("applications.deleteTemplate", { name: template.name })}
												disabled={deleteTemplate.isPending}
												onClick={() => {
													deleteTemplate.mutate(template.id);
												}}
											>
												<Trash2 size={15} aria-hidden="true" />
											</Button>
										</span>
									</li>
								))}
							</ul>
						)}
						{templates.isError && <Refusal error={templates.error} />}
						<Refusal error={loadTemplate.error ?? deleteTemplate.error} />
						<p className="text-muted-foreground text-xs">{t("applications.templateUseHint")}</p>
					</SettingRows>
				</>
			)}

			{dirty && (
				<div className="bg-card border-border rounded-card sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 border px-4 py-3 shadow-lg">
					<p className="min-w-0 flex-1 basis-40 text-sm">
						{ok ? t("applications.unsavedQuestions") : t("applications.fixQuestions")}
					</p>
					{saveButtons}
					<Refusal error={save.error} />
				</div>
			)}
		</div>
	);
}
