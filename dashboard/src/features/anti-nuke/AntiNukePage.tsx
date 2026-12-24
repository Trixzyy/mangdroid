import { ANTI_NUKE_LIMITS, ANTI_NUKE_TIERS, type AntiNukePatch, isAntiNukeTier } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import {
	ChannelPicker,
	Field,
	FIELD,
	Refusal,
	RoleChecklist,
	SavingIndicator,
	savingStateOf,
	SELECT,
	SettingRows,
	Toggle,
	Warning,
} from "@/components/form";
import { Button, Card, PageHeader, Skeleton, Summary } from "@/components/primitives";
import { antiNukeSummary, TIER_LABELS, tierDescription, trustedIdFrom } from "@/features/anti-nuke/antiNuke.utils";
import { HealthCard } from "@/features/anti-nuke/components/HealthCard";
import { IncidentList } from "@/features/anti-nuke/components/IncidentList";
import { useAntiNuke, useStandDown, useUpdateAntiNuke } from "@/features/anti-nuke/useAntiNuke";
import { permissionLabel } from "@/features/commands/permissions.labels";
import { NeedsPermission } from "@/features/guild-overview/components/NeedsPermission";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useLacks } from "@/features/guild-overview/useLacks";
import { useChannels, useRoles } from "@/features/levelling/useLevelling";
import { usePageTitle } from "@/hooks/usePageTitle";
import { cn } from "@/lib/cn";
import { clockTime } from "@/lib/datetime";

export function AntiNukePage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();

	const antiNuke = useAntiNuke(guildId);
	const roles = useRoles(guildId);
	const channels = useChannels(guildId);
	const overview = useGuildOverview(guildId);
	const save = useUpdateAntiNuke(guildId);
	const standDown = useStandDown(guildId);
	const blocked = useLacks(guildId)("Administrator");
	const [typed, setTyped] = useState("");

	usePageTitle(t("antiNuke.title"), overview.data?.name);

	if (antiNuke.isLoadingError) return <ErrorState error={antiNuke.error} onRetry={() => void antiNuke.refetch()} />;
	if (antiNuke.isPending) return <Skeleton className="h-96 w-full" />;

	const settings = antiNuke.data;
	const choosable = (roles.data ?? []).filter((role) => role.id !== guildId);
	const write = (patch: AntiNukePatch): void => {
		save.mutate(patch);
	};
	const adding = trustedIdFrom(typed, settings.trustedUserIds);
	const full = settings.trustedUserIds.length >= ANTI_NUKE_LIMITS.maxTrusted;

	return (
		<>
			<PageHeader
				server={overview.data}
				title={t("antiNuke.title")}
				subtitle={t("antiNuke.subtitle")}
				action={<SavingIndicator state={savingStateOf(save.isPending, save.isSuccess)} />}
			/>

			<Summary>{antiNukeSummary(settings, t)}</Summary>

			{settings.alarmUntil !== null && (
				<Card>
					<div className="flex flex-col gap-3" role="status">
						<p className="font-medium text-warning">
							{t("antiNuke.alarmRaised", { time: clockTime(settings.alarmUntil) })}
						</p>
						{!blocked && (
							<div>
								<Button
									variant="destructive"
									disabled={standDown.isPending}
									onClick={() => {
										standDown.mutate();
									}}
								>
									{t("antiNuke.standDown")}
								</Button>
							</div>
						)}
						<Refusal error={standDown.error} />
					</div>
				</Card>
			)}

			{settings.botMissing.length > 0 && (
				<Warning>
					{t("antiNuke.botMissing", {
						permissions: settings.botMissing.map((flag) => permissionLabel(flag, t)).join(t("common.listSeparator")),
					})}
				</Warning>
			)}

			{/* Trusting somebody exempts them from the watchdog, so only Administrator changes it. */}
			{blocked ? (
				<NeedsPermission permission="Administrator" />
			) : (
				<>
					<SettingRows description={t("antiNuke.neverActs")}>
						<Toggle
							label={t("antiNuke.enabled")}
							hint={t("antiNuke.enabledHint")}
							checked={settings.enabled}
							disabled={save.isPending}
							onChange={(enabled) => {
								write({ enabled });
							}}
						/>
						<Field label={t("antiNuke.tier")} htmlFor="anti-nuke-tier" hint={tierDescription(settings.tier, t)}>
							<select
								id="anti-nuke-tier"
								className={SELECT}
								value={settings.tier}
								onChange={(event) => {
									if (isAntiNukeTier(event.target.value)) write({ tier: event.target.value });
								}}
							>
								{ANTI_NUKE_TIERS.map((tier) => (
									<option key={tier} value={tier}>
										{t(TIER_LABELS[tier])}
									</option>
								))}
							</select>
						</Field>
						<ChannelPicker
							label={t("antiNuke.alertChannel")}
							hint={t("antiNuke.alertChannelHint")}
							channels={channels.data ?? []}
							value={settings.alertChannelId}
							onChange={(alertChannelId) => {
								write({ alertChannelId });
							}}
						/>
						<Toggle
							label={t("antiNuke.autoUndo")}
							hint={t("antiNuke.autoUndoHint", { seconds: ANTI_NUKE_LIMITS.autoUndoDelaySeconds })}
							checked={settings.autoUndo}
							disabled={save.isPending}
							onChange={(autoUndo) => {
								write({ autoUndo });
							}}
						/>
					</SettingRows>

					<SettingRows title={t("antiNuke.trusted")} description={t("antiNuke.trustedBody")}>
						<RoleChecklist
							label={t("antiNuke.trustedRoles")}
							roles={choosable}
							value={settings.trustedRoleIds}
							max={ANTI_NUKE_LIMITS.maxTrusted}
							onChange={(trustedRoleIds) => {
								write({ trustedRoleIds });
							}}
						/>
						<Field
							label={t("antiNuke.trustedPeople")}
							htmlFor="anti-nuke-person"
							hint={t("antiNuke.trustedPeopleHint")}
						>
							<div className="flex min-w-0 flex-col gap-3">
								{settings.trustedUserIds.length > 0 && (
									<ul className="flex flex-col gap-2">
										{settings.trustedUserIds.map((userId) => (
											<li key={userId} className="flex min-w-0 flex-wrap items-center justify-between gap-3">
												<span className="min-w-0 font-mono text-sm wrap-anywhere">{userId}</span>
												<Button
													variant="secondary"
													disabled={save.isPending}
													onClick={() => {
														write({ trustedUserIds: settings.trustedUserIds.filter((id) => id !== userId) });
													}}
												>
													{t("antiNuke.untrust")}
												</Button>
											</li>
										))}
									</ul>
								)}
								<form
									className="flex min-w-0 flex-wrap gap-2"
									onSubmit={(event) => {
										event.preventDefault();
										if (adding === null) return;
										write({ trustedUserIds: [...settings.trustedUserIds, adding] });
										setTyped("");
									}}
								>
									<input
										id="anti-nuke-person"
										value={typed}
										onChange={(event) => {
											setTyped(event.target.value);
										}}
										placeholder={t("antiNuke.trustedPeoplePlaceholder")}
										className={cn(FIELD, "max-w-72 min-w-0 flex-1")}
										disabled={full}
									/>
									<Button type="submit" variant="secondary" disabled={adding === null || full || save.isPending}>
										{t("antiNuke.trust")}
									</Button>
								</form>
							</div>
						</Field>
					</SettingRows>
				</>
			)}

			<Refusal error={save.error} />

			<HealthCard guildId={guildId} />

			<IncidentList guildId={guildId} incidents={settings.incidents} mayUndo={!blocked} />
		</>
	);
}
