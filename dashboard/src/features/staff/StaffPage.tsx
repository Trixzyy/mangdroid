import { STAFF_ACTIONS, STAFF_LEVELS, STAFF_LIMITS, type StaffPatch } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import {
	Field,
	Refusal,
	RoleChecklist,
	SavingIndicator,
	savingStateOf,
	SELECT,
	SettingRows,
	Toggle,
	Warning,
} from "@/components/form";
import { PageHeader, Skeleton, Summary } from "@/components/primitives";
import { NeedsPermission } from "@/features/guild-overview/components/NeedsPermission";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useLacks } from "@/features/guild-overview/useLacks";
import { useRoles } from "@/features/levelling/useLevelling";
import { ACTION_LABELS, hasRoles, LEVEL_LABELS, roleNames, staffSummary } from "@/features/staff/staff.utils";
import { useStaff, useUpdateStaff } from "@/features/staff/useStaff";
import { usePageTitle } from "@/hooks/usePageTitle";

export function StaffPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();

	const staff = useStaff(guildId);
	const roles = useRoles(guildId);
	const overview = useGuildOverview(guildId);
	const save = useUpdateStaff(guildId);
	const blocked = useLacks(guildId)("Administrator");

	usePageTitle(t("staff.title"), overview.data?.name);

	if (staff.isError) return <ErrorState error={staff.error} onRetry={() => void staff.refetch()} />;
	if (staff.isPending) return <Skeleton className="h-96 w-full" />;

	const settings = staff.data;
	const choosable = (roles.data ?? []).filter((role) => role.id !== guildId && !role.managed);
	const write = (patch: StaffPatch): void => {
		save.mutate(patch);
	};

	return (
		<>
			<PageHeader
				server={overview.data}
				title={t("staff.title")}
				subtitle={t("staff.subtitle")}
				action={<SavingIndicator state={savingStateOf(save.isPending, save.isSuccess)} />}
			/>

			<Summary>{staffSummary(settings, t)}</Summary>

			{settings.aboveBot.length > 0 && (
				<Warning>{t("staff.aboveBot", { roles: roleNames(settings.aboveBot, choosable, t) })}</Warning>
			)}
			{settings.enabled && settings.stillHolding.length > 0 && (
				<Warning>
					{t("staff.stillHolding", {
						roles: roleNames(
							settings.stillHolding.map((entry) => entry.roleId),
							choosable,
							t,
						),
					})}
				</Warning>
			)}

			{/* Staff levels hand out the power to ban, so only Administrator changes them; what is set stays readable. */}
			{blocked ? (
				<NeedsPermission permission="Administrator" />
			) : (
				<>
					<SettingRows description={t("staff.visibility")}>
						<Toggle
							label={t("staff.enabled")}
							hint={hasRoles(settings.levels) ? t("staff.enabledHint") : t("staff.enabledHintNothing")}
							checked={settings.enabled}
							disabled={save.isPending || (!settings.enabled && !hasRoles(settings.levels))}
							onChange={(enabled) => {
								write({ enabled });
							}}
						/>
					</SettingRows>

					<SettingRows title={t("staff.levels")} description={t("staff.levelsBody")}>
						{STAFF_LEVELS.map((level) => (
							<RoleChecklist
								key={level}
								label={t(LEVEL_LABELS[level])}
								roles={choosable}
								value={settings.levels[level]}
								max={STAFF_LIMITS.rolesPerLevel}
								onChange={(roleIds) => {
									write({ levels: { [level]: roleIds } });
								}}
							/>
						))}
					</SettingRows>

					<SettingRows title={t("staff.actions")} description={t("staff.actionsBody")}>
						{STAFF_ACTIONS.map((action) => (
							<Field key={action} label={t(ACTION_LABELS[action])} htmlFor={`staff-${action}`}>
								<select
									id={`staff-${action}`}
									className={SELECT}
									value={settings.actions[action]}
									onChange={(event) => {
										write({ actions: { [action]: event.target.value } });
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
					</SettingRows>
				</>
			)}

			<Refusal error={save.error} />
		</>
	);
}
