import {
	type GiveawayRequirement,
	isCountKind,
	isExcluding,
	isRoleKind,
	isWindowKind,
	REQUIREMENT_KINDS,
	REQUIREMENT_LIMITS,
	type RequirementKind,
	type RoleSummary,
	withoutRequirement,
	withRequirement,
} from "@testify/shared";
import { X } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { FIELD, Field, FieldGroup, RoleChecklist, RowLayout, SELECT } from "@/components/form";
import { Button, SegmentedControl } from "@/components/primitives";
import { type GiveawayDraft, newRequirement, REQUIREMENT_LOOK } from "@/features/giveaways/giveaways.utils";
import { cn } from "@/lib/cn";

/** Who can enter: nothing asked for lets anybody in. */
export function RequirementFields({
	id,
	value,
	roles,
	unavailable,
	running,
	onChange,
}: {
	id: string;
	value: GiveawayDraft;
	roles: RoleSummary[];
	unavailable: readonly RequirementKind[];
	running: boolean;
	onChange: (next: GiveawayDraft) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const { requirements, anyRequirement } = value;
	const set = (next: GiveawayRequirement[]): void => onChange({ ...value, requirements: next });
	const left = REQUIREMENT_KINDS.filter((kind) => requirements.every((entry) => entry.kind !== kind));
	const choosesAny = requirements.filter(({ kind }) => !isExcluding(kind)).length > 1;

	return (
		<FieldGroup
			label={t("giveaways.whoCanEnter")}
			hint={t(running ? "giveaways.whoCanEnterRunning" : "giveaways.whoCanEnterHint")}
		>
			<RowLayout.Provider value={false}>
				{choosesAny && (
					<div className="flex flex-col gap-1">
						<SegmentedControl
							label={t("giveaways.howManyNeeded")}
							className="w-fit"
							segments={[
								{ value: "all", label: t("giveaways.needsAll") },
								{ value: "any", label: t("giveaways.needsAny") },
							]}
							value={anyRequirement ? "any" : "all"}
							onChange={(next) => onChange({ ...value, anyRequirement: next === "any" })}
						/>
						{anyRequirement && requirements.some(({ kind }) => isExcluding(kind)) && (
							<p className="text-muted-foreground text-xs">{t("giveaways.needsAlways")}</p>
						)}
					</div>
				)}

				{requirements.length > 0 && (
					<ul className="flex flex-col gap-2">
						{requirements.map((entry) => (
							<Requirement
								key={entry.kind}
								id={`${id}-${entry.kind}`}
								entry={entry}
								roles={roles}
								onChange={(next) => set(withRequirement(requirements, next))}
								onRemove={() => set(withoutRequirement(requirements, entry.kind))}
							/>
						))}
					</ul>
				)}

				{requirements.length < REQUIREMENT_LIMITS.maxPerGiveaway && (
					<select
						aria-label={t("giveaways.addRequirement")}
						value=""
						onChange={(event) => {
							const kind = left.find((entry) => entry === event.target.value);
							if (kind !== undefined) set(withRequirement(requirements, newRequirement(kind)));
						}}
						className={SELECT}
					>
						<option value="">{t("giveaways.addRequirement")}</option>
						{left.map((kind) => {
							const off = unavailable.includes(kind);
							const name = t(REQUIREMENT_LOOK[kind].labelKey);
							return (
								<option key={kind} value={kind} disabled={off}>
									{off ? t("giveaways.needOff", { name }) : name}
								</option>
							);
						})}
					</select>
				)}
			</RowLayout.Provider>
		</FieldGroup>
	);
}

function Requirement({
	id,
	entry,
	roles,
	onChange,
	onRemove,
}: {
	id: string;
	entry: GiveawayRequirement;
	roles: RoleSummary[];
	onChange: (next: GiveawayRequirement) => void;
	onRemove: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const headingId = useId();
	const look = REQUIREMENT_LOOK[entry.kind];
	const name = t(look.labelKey);

	return (
		<li aria-labelledby={headingId} className="border-border rounded-field flex flex-col gap-2 border p-3">
			<div className="flex items-start justify-between gap-2">
				<div className="flex min-w-0 flex-col gap-1">
					<span id={headingId} className="text-sm font-medium">
						{name}
					</span>
					<span className="text-muted-foreground text-xs">{t(look.hintKey)}</span>
				</div>
				<Button variant="ghost" onClick={onRemove}>
					<X size={16} aria-hidden="true" />
					<span className="sr-only">{t("giveaways.removeRequirement", { name })}</span>
				</Button>
			</div>

			{isCountKind(entry.kind) && "count" in entry && !("days" in entry) && (
				<NumberInput label={name} value={entry.count} onChange={(count) => onChange({ ...entry, count })} />
			)}

			{isWindowKind(entry.kind) && "days" in entry && (
				<div className="flex flex-wrap items-end gap-3">
					<NumberInput label={name} value={entry.count} onChange={(count) => onChange({ ...entry, count })} />
					<Field htmlFor={`${id}-days`} label={t("giveaways.inLastDays")}>
						<NumberInput id={`${id}-days`} value={entry.days} onChange={(days) => onChange({ ...entry, days })} />
					</Field>
				</div>
			)}

			{isRoleKind(entry.kind) && "roleIds" in entry && (
				<RoleChecklist
					roles={roles}
					label={t("giveaways.needRoles")}
					value={entry.roleIds}
					max={REQUIREMENT_LIMITS.maxRoles}
					onChange={(roleIds) => onChange({ ...entry, roleIds })}
				/>
			)}
			{entry.kind === "roles" && entry.roleIds.length > 1 && (
				<SegmentedControl
					label={t("giveaways.howManyRoles")}
					className="w-fit"
					segments={[
						{ value: "any", label: t("giveaways.needsAny") },
						{ value: "all", label: t("giveaways.needsAll") },
					]}
					value={entry.all ? "all" : "any"}
					onChange={(next) => onChange({ ...entry, all: next === "all" })}
				/>
			)}

			{entry.kind === "question" && (
				<>
					<Field htmlFor={`${id}-question`} label={t("giveaways.question")}>
						<input
							id={`${id}-question`}
							value={entry.question}
							maxLength={REQUIREMENT_LIMITS.maxQuestion}
							autoComplete="off"
							onChange={(event) => onChange({ ...entry, question: event.target.value })}
							className={FIELD}
						/>
					</Field>
					<Field htmlFor={`${id}-answers`} label={t("giveaways.answers")} hint={t("giveaways.answersHint")}>
						<textarea
							id={`${id}-answers`}
							rows={2}
							value={entry.answers.join("\n")}
							onChange={(event) => onChange({ ...entry, answers: event.target.value.split("\n") })}
							className={cn(FIELD, "resize-y")}
						/>
					</Field>
				</>
			)}
		</li>
	);
}

function NumberInput({
	id,
	label,
	value,
	onChange,
}: {
	id?: string;
	label?: string;
	value: number;
	onChange: (value: number) => void;
}): React.JSX.Element {
	return (
		<input
			id={id}
			aria-label={label}
			type="number"
			inputMode="numeric"
			min={1}
			value={value}
			onChange={(event) => onChange(Number(event.target.value))}
			className={cn(FIELD, "w-32 tabular-nums")}
		/>
	);
}
