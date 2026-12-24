import {
	APPLICATION_LIMITS,
	type ApplicationSettings,
	type ApplicationSettingsPatch,
	BUILT_IN_CRITERIA,
	type CoverHours,
	type Criterion,
	DEFAULT_RUBRIC,
	EMPTY_WEEK,
	isWholePeriod,
	overlaps,
	REVIEW_ACTIONS,
	STAFF_LEVELS,
	type VotingRules,
	WEEKDAYS,
} from "@testify/shared";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LeaveGuard } from "@/app/LeaveGuard";
import { Field, FIELD, SELECT, SettingRows, Toggle } from "@/components/form";
import { Button } from "@/components/primitives";
import { ACTION_LABEL, criterionName, freshId } from "@/features/applications/applications.utils";
import { AvailabilityEditor } from "@/features/applications/components/AvailabilityEditor";
import { NumberSetting } from "@/features/applications/components/NumberSetting";
import { LEVEL_LABELS } from "@/features/staff/staff.utils";
import { useDraft } from "@/hooks/useDraft";
import { cn } from "@/lib/cn";
import { readerTimeZone } from "@/lib/datetime";
import { sanitiseInput } from "@/lib/sanitise";

function CriterionRow({
	criterion,
	onRename,
	onRemove,
}: {
	criterion: Criterion;
	onRename: (label: string) => void;
	onRemove: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [draft, setDraft] = useDraft(criterion.label);
	const builtIn = (BUILT_IN_CRITERIA as readonly string[]).includes(criterion.id);
	const id = `criterion-${criterion.id}`;

	return (
		<li className="flex min-w-0 items-center gap-2">
			<label htmlFor={id} className="sr-only">
				{t("applications.criterionName")}
			</label>
			<input
				id={id}
				type="text"
				value={draft}
				placeholder={builtIn ? criterionName({ ...criterion, label: "" }, t) : ""}
				maxLength={APPLICATION_LIMITS.criterionMax}
				onChange={(event) => {
					setDraft(event.target.value);
				}}
				onBlur={() => {
					const cleaned = sanitiseInput(draft).trim();
					if (cleaned === criterion.label) return;
					if (cleaned === "" && !builtIn) {
						setDraft(criterion.label);
						return;
					}
					onRename(cleaned);
				}}
				className={cn(FIELD, "min-w-0 grow")}
			/>
			<Button
				variant="ghost"
				aria-label={t("applications.removeCriterion", { name: criterionName(criterion, t) })}
				onClick={onRemove}
			>
				<Trash2 size={15} aria-hidden="true" />
			</Button>
		</li>
	);
}

/** Held as a draft until saved, since a week takes several taps to mark. */
function CoverHoursRows({
	cover,
	saving,
	write,
}: {
	cover: CoverHours | null;
	saving: boolean;
	write: (patch: ApplicationSettingsPatch) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [draft, setDraft] = useDraft<CoverHours>(cover ?? { week: EMPTY_WEEK, timezone: readerTimeZone() });
	const marked = WEEKDAYS.some((day) => draft.week[day].length > 0);
	const before = cover ?? { week: EMPTY_WEEK, timezone: draft.timezone };
	const whole = !overlaps(draft.week) && WEEKDAYS.every((day) => draft.week[day].every(isWholePeriod));
	const dirty = JSON.stringify(draft) !== JSON.stringify(before);

	return (
		<SettingRows
			title={t("applications.cover")}
			description={t("applications.coverBody")}
			action={
				<Button
					disabled={!dirty || saving || !whole}
					onClick={() => {
						write({ cover: marked ? draft : null });
					}}
				>
					{t("common.save")}
				</Button>
			}
		>
			<LeaveGuard when={dirty} />
			<AvailabilityEditor
				id="app-cover"
				label={t("applications.cover")}
				week={draft.week}
				onChange={(week) => {
					setDraft((held) => ({ ...held, week }));
				}}
				empty={t("applications.coverNone")}
				zone={draft.timezone}
				onZone={(timezone) => {
					setDraft((held) => ({ ...held, timezone }));
				}}
			/>
		</SettingRows>
	);
}

export function ReviewTab({
	settings,
	saving,
	write,
}: {
	settings: ApplicationSettings;
	saving: boolean;
	write: (patch: ApplicationSettingsPatch) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const voting = settings.voting;
	const vote = (patch: Partial<VotingRules>): void => {
		write({ voting: { ...voting, ...patch } });
	};
	const rubric = settings.rubric;
	const setRubric = (next: Criterion[]): void => {
		write({ rubric: next });
	};

	return (
		<div className="flex flex-col gap-6">
			<SettingRows title={t("applications.levels")} description={t("applications.levelsBody")}>
				{REVIEW_ACTIONS.map((action) => (
					<Field key={action} label={t(ACTION_LABEL[action])} htmlFor={`app-level-${action}`}>
						<select
							id={`app-level-${action}`}
							className={SELECT}
							value={settings.levels[action]}
							disabled={saving}
							onChange={(event) => {
								const level = STAFF_LEVELS.find((choice) => choice === event.target.value);
								if (level !== undefined) write({ levels: { ...settings.levels, [action]: level } });
							}}
						>
							{STAFF_LEVELS.map((level) => (
								<option key={level} value={level}>
									{t("staff.andUp", { level: t(LEVEL_LABELS[level]) })}
								</option>
							))}
						</select>
					</Field>
				))}
				<p className="text-muted-foreground text-sm">{t("applications.levelsManagers")}</p>
			</SettingRows>

			<CoverHoursRows cover={settings.cover} saving={saving} write={write} />

			<SettingRows title={t("applications.voting")} description={t("applications.votingBody")}>
				<NumberSetting
					id="app-min-reviewers"
					label={t("applications.minReviewers")}
					hint={t("applications.minReviewersHint")}
					value={voting.minReviewers}
					min={Math.max(voting.approvals, voting.rejections)}
					max={APPLICATION_LIMITS.maxReviewers}
					optional={false}
					disabled={saving}
					onSave={(minReviewers) => {
						if (minReviewers !== null) vote({ minReviewers });
					}}
				/>
				<NumberSetting
					id="app-approvals"
					label={t("applications.approvals")}
					hint={t("applications.approvalsHint")}
					value={voting.approvals}
					min={1}
					max={voting.minReviewers}
					optional={false}
					disabled={saving}
					onSave={(approvals) => {
						if (approvals !== null) vote({ approvals });
					}}
				/>
				<NumberSetting
					id="app-rejections"
					label={t("applications.rejections")}
					hint={t("applications.rejectionsHint")}
					value={voting.rejections}
					min={1}
					max={voting.minReviewers}
					optional={false}
					disabled={saving}
					onSave={(rejections) => {
						if (rejections !== null) vote({ rejections });
					}}
				/>
				<Toggle
					label={t("applications.confirmation")}
					hint={t("applications.confirmationHint")}
					checked={voting.confirmation}
					disabled={saving}
					onChange={(confirmation) => {
						vote({ confirmation });
					}}
				/>
				<Toggle
					label={t("applications.changeVotes")}
					checked={voting.changeVotes}
					disabled={saving}
					onChange={(changeVotes) => {
						vote({ changeVotes });
					}}
				/>
				<Toggle
					label={t("applications.changeAssessments")}
					checked={voting.changeAssessments}
					disabled={saving}
					onChange={(changeAssessments) => {
						vote({ changeAssessments });
					}}
				/>
				<Toggle
					label={t("applications.interviews")}
					hint={t("applications.interviewsHint")}
					checked={settings.interviews}
					disabled={saving}
					onChange={(interviews) => {
						write({ interviews });
					}}
				/>
			</SettingRows>

			<SettingRows
				title={t("applications.rubric")}
				description={t("applications.rubricBody")}
				action={
					<Button
						variant="ghost"
						disabled={saving}
						onClick={() => {
							setRubric([...DEFAULT_RUBRIC]);
						}}
					>
						<RotateCcw size={15} aria-hidden="true" />
						{t("applications.rubricReset")}
					</Button>
				}
			>
				<ul className="flex flex-col gap-2">
					{rubric.map((criterion) => (
						<CriterionRow
							key={criterion.id}
							criterion={criterion}
							onRename={(label) => {
								setRubric(rubric.map((item) => (item.id === criterion.id ? { ...item, label } : item)));
							}}
							onRemove={() => {
								setRubric(rubric.filter((item) => item.id !== criterion.id));
							}}
						/>
					))}
				</ul>
				<div>
					<Button
						variant="secondary"
						disabled={saving || rubric.length >= APPLICATION_LIMITS.rubricMax}
						onClick={() => {
							setRubric([
								...rubric,
								{ id: freshId(rubric.map((item) => item.id)), label: t("applications.newCriterion") },
							]);
						}}
					>
						<Plus size={15} aria-hidden="true" />
						{t("applications.addCriterion")}
					</Button>
				</div>
			</SettingRows>
		</div>
	);
}
