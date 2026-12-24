import {
	APPLICATION_LIMITS,
	type ApplicationSettings,
	type ApplicationSettingsPatch,
	type ChannelSummary,
	type RoleSummary,
} from "@testify/shared";
import { ExternalLink, Send } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ChannelPicker, Field, Refusal, SELECT, SettingRows, Toggle, Warning } from "@/components/form";
import { Button } from "@/components/primitives";
import { TextSetting } from "@/features/applications/components/TextSetting";
import { usePublishPanel } from "@/features/applications/useApplications";
import { type TranslationKey } from "@/i18n";

type DayKey = "cooldownDays" | "expiryDays" | "draftDays" | "retentionDays";

const DAY_LABEL: Readonly<Record<DayKey, { label: TranslationKey; hint: TranslationKey }>> = {
	cooldownDays: { label: "applications.cooldownDays", hint: "applications.cooldownDaysHint" },
	expiryDays: { label: "applications.expiryDays", hint: "applications.expiryDaysHint" },
	draftDays: { label: "applications.draftDays", hint: "applications.draftDaysHint" },
	retentionDays: { label: "applications.retentionDays", hint: "applications.retentionDaysHint" },
};

const DAY_CHOICES: Readonly<Record<DayKey, readonly number[]>> = {
	cooldownDays: APPLICATION_LIMITS.cooldownChoices,
	expiryDays: APPLICATION_LIMITS.expiryChoices,
	draftDays: APPLICATION_LIMITS.draftChoices,
	retentionDays: APPLICATION_LIMITS.retentionChoices,
};

function RoleSelect({
	id,
	label,
	hint,
	roles,
	value,
	refusePowerful,
	onChange,
}: {
	id: string;
	label: string;
	hint: string;
	roles: RoleSummary[];
	value: string | null;
	refusePowerful: boolean;
	onChange: (roleId: string | null) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	return (
		<Field label={label} hint={hint} htmlFor={id}>
			<select
				id={id}
				className={SELECT}
				value={value ?? ""}
				onChange={(event) => {
					onChange(event.target.value === "" ? null : event.target.value);
				}}
			>
				<option value="">{t("applications.noRole")}</option>
				{roles.map((role) => {
					const refused = !role.assignableByBot || (refusePowerful && role.powerful);
					return (
						<option key={role.id} value={role.id} disabled={refused}>
							{role.name}
							{refused ? t("settings.cannotGiveThis") : ""}
						</option>
					);
				})}
			</select>
		</Field>
	);
}

export function GeneralTab({
	guildId,
	settings,
	channels,
	roles,
	saving,
	write,
}: {
	guildId: string;
	settings: ApplicationSettings;
	channels: ChannelSummary[];
	roles: RoleSummary[];
	saving: boolean;
	write: (patch: ApplicationSettingsPatch) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const publish = usePublishPanel(guildId);
	const choosable = roles.filter((role) => role.id !== guildId && !role.managed);
	const hasForm = settings.questions.length > 0;
	const canEnable = hasForm && settings.reviewChannelId !== null && settings.applyUrl !== null;

	return (
		<div className="flex flex-col gap-6">
			{settings.applyUrl === null && <Warning>{t("applications.noWebsite")}</Warning>}
			{!settings.staffEnabled && (
				<Warning>
					{t("applications.staffOff")}{" "}
					<Link className="text-accent underline" to={`/guilds/${guildId}/staff`}>
						{t("applications.staffOffLink")}
					</Link>
				</Warning>
			)}

			<SettingRows>
				<Toggle
					label={t("applications.enabled")}
					hint={
						canEnable
							? t("applications.enabledHint")
							: hasForm
								? t("applications.enabledHintNoChannel")
								: t("applications.enabledHintNoForm")
					}
					checked={settings.enabled}
					disabled={saving || (!settings.enabled && !canEnable)}
					onChange={(enabled) => {
						write({ enabled });
					}}
				/>
				<Toggle
					label={t("applications.closed")}
					hint={t("applications.closedHint")}
					checked={settings.closed}
					disabled={saving || !settings.enabled}
					onChange={(closed) => {
						write({ closed });
					}}
				/>
				{settings.applyUrl !== null && (
					<Field label={t("applications.applyLink")} hint={t("applications.applyLinkHint")}>
						<a className="text-accent text-sm break-all underline" href={settings.applyUrl}>
							{settings.applyUrl}
						</a>
					</Field>
				)}
			</SettingRows>

			<SettingRows title={t("applications.channels")} description={t("applications.channelsBody")}>
				<ChannelPicker
					label={t("applications.reviewChannel")}
					hint={t("applications.reviewChannelHint")}
					channels={channels}
					value={settings.reviewChannelId}
					allowNone={false}
					onChange={(reviewChannelId) => {
						write({ reviewChannelId });
					}}
				/>
				{settings.reviewChannelId !== null && !settings.canPostReview && (
					<Warning>{t("applications.cannotPostReview")}</Warning>
				)}
				<ChannelPicker
					label={t("applications.panelChannel")}
					hint={t("applications.panelChannelHint")}
					channels={channels}
					value={settings.panelChannelId}
					onChange={(panelChannelId) => {
						write({ panelChannelId });
					}}
				/>
				{settings.panelChannelId !== null && !settings.canPostPanel && (
					<Warning>{t("applications.cannotPostPanel")}</Warning>
				)}
				<div className="flex flex-wrap items-center gap-3">
					<Button
						variant="secondary"
						disabled={publish.isPending || !settings.enabled || settings.panelChannelId === null}
						onClick={() => {
							publish.mutate();
						}}
					>
						<Send size={15} aria-hidden="true" />
						{settings.panelMessageUrl === null ? t("applications.postPanel") : t("applications.repostPanel")}
					</Button>
					{settings.panelMessageUrl !== null && (
						<a className="text-accent inline-flex items-center gap-1 text-sm underline" href={settings.panelMessageUrl}>
							{t("applications.panelPosted")}
							<ExternalLink size={13} aria-hidden="true" />
						</a>
					)}
				</div>
				<Refusal error={publish.error} />
			</SettingRows>

			<SettingRows title={t("applications.panel")} description={t("applications.panelBody")}>
				<TextSetting
					id="app-panel-title"
					label={t("applications.panelTitle")}
					value={settings.panelTitle}
					max={APPLICATION_LIMITS.panelTitleMax}
					onSave={(panelTitle) => {
						write({ panelTitle });
					}}
				/>
				<TextSetting
					id="app-panel-description"
					label={t("applications.panelDescription")}
					value={settings.panelDescription}
					max={APPLICATION_LIMITS.panelDescriptionMax}
					rows={4}
					onSave={(panelDescription) => {
						write({ panelDescription });
					}}
				/>
				<TextSetting
					id="app-button"
					label={t("applications.buttonLabel")}
					value={settings.buttonLabel}
					max={APPLICATION_LIMITS.buttonMax}
					onSave={(buttonLabel) => {
						write({ buttonLabel });
					}}
				/>
			</SettingRows>

			<SettingRows title={t("applications.roles")} description={t("applications.rolesBody")}>
				<RoleSelect
					id="app-pending-role"
					label={t("applications.pendingRole")}
					hint={t("applications.pendingRoleHint")}
					roles={choosable}
					value={settings.pendingRoleId}
					refusePowerful
					onChange={(pendingRoleId) => {
						write({ pendingRoleId });
					}}
				/>
				<RoleSelect
					id="app-accepted-role"
					label={t("applications.acceptedRole")}
					hint={t("applications.acceptedRoleHint")}
					roles={choosable}
					value={settings.acceptedRoleId}
					refusePowerful={false}
					onChange={(acceptedRoleId) => {
						write({ acceptedRoleId });
					}}
				/>
			</SettingRows>

			<SettingRows title={t("applications.timing")} description={t("applications.timingBody")}>
				{(Object.keys(DAY_CHOICES) as DayKey[]).map((key) => (
					<Field key={key} label={t(DAY_LABEL[key].label)} hint={t(DAY_LABEL[key].hint)} htmlFor={`app-${key}`}>
						<select
							id={`app-${key}`}
							className={SELECT}
							value={String(settings[key])}
							disabled={saving}
							onChange={(event) => {
								const days = DAY_CHOICES[key].find((choice) => String(choice) === event.target.value);
								if (days !== undefined) write({ [key]: days });
							}}
						>
							{DAY_CHOICES[key].map((days) => (
								<option key={days} value={days}>
									{days === 0 ? t("applications.noWait") : t("applications.days", { count: days })}
								</option>
							))}
						</select>
					</Field>
				))}
			</SettingRows>

			<SettingRows title={t("applications.messages")} description={t("applications.messagesBody")}>
				<Toggle
					label={t("applications.notify")}
					hint={t("applications.notifyHint")}
					checked={settings.notifyApplicant}
					disabled={saving}
					onChange={(notifyApplicant) => {
						write({ notifyApplicant });
					}}
				/>
				<TextSetting
					id="app-accept-message"
					label={t("applications.acceptMessage")}
					value={settings.acceptMessage}
					max={APPLICATION_LIMITS.messageMax}
					rows={3}
					onSave={(acceptMessage) => {
						write({ acceptMessage });
					}}
				/>
				<TextSetting
					id="app-reject-message"
					label={t("applications.rejectMessage")}
					value={settings.rejectMessage}
					max={APPLICATION_LIMITS.messageMax}
					rows={3}
					onSave={(rejectMessage) => {
						write({ rejectMessage });
					}}
				/>
			</SettingRows>
		</div>
	);
}
