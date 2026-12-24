import {
	WORD_ACTIONS,
	WORD_FILTER_LIMITS,
	WORD_TIERS,
	WORD_TIMEOUT_MINUTES,
	type WordFilterPatch,
	type WordFilterSettings,
	type WordFilterTier,
	tierSettings,
	type ChannelSummary,
	type RoleSummary,
} from "@testify/shared";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import {
	ChannelPicker,
	CheckList,
	FIELD,
	Field,
	postableChannels,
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
import { permissionLabel } from "@/features/commands/permissions.labels";
import { NeedsPermission } from "@/features/guild-overview/components/NeedsPermission";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useLacks } from "@/features/guild-overview/useLacks";
import { useChannels, useRoles } from "@/features/levelling/useLevelling";
import { useUpdateWordFilter, useWordFilter } from "@/features/word-filter/useWordFilter";
import {
	ACTION_NAMES,
	parseWords,
	TIER_BODIES,
	TIER_LABELS,
	TIER_NAMES,
	timeoutText,
	wordFilterSummary,
} from "@/features/word-filter/wordFilter.utils";
import { useDraft } from "@/hooks/useDraft";
import { usePageTitle } from "@/hooks/usePageTitle";
import { type TranslationKey } from "@/i18n";
import { channelLabel, seenChannels } from "@/lib/channels";
import { cn } from "@/lib/cn";

type Write = (patch: WordFilterPatch) => void;

export function WordFilterPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();

	const filter = useWordFilter(guildId);
	const channels = useChannels(guildId);
	const roles = useRoles(guildId);
	const overview = useGuildOverview(guildId);
	const save = useUpdateWordFilter(guildId);
	const blocked = useLacks(guildId)("ModerateMembers");

	usePageTitle(t("wordFilter.title"), overview.data?.name);

	if (filter.isLoadingError) return <ErrorState error={filter.error} onRetry={() => void filter.refetch()} />;
	if (filter.isPending) return <Skeleton className="h-96 w-full" />;

	const settings = filter.data;
	const postable = postableChannels(channels.data ?? []);
	const alertChannel = channelLabel(postable, settings.alertChannelId, t);
	const roleList = (roles.data ?? []).filter((role) => role.id !== guildId);
	const write: Write = (patch) => {
		save.mutate(patch);
	};

	return (
		<>
			<PageHeader
				server={overview.data}
				title={t("wordFilter.title")}
				subtitle={t("wordFilter.subtitle")}
				action={<SavingIndicator state={savingStateOf(save.isPending, save.isSuccess)} />}
			/>

			<Summary>{wordFilterSummary(settings, t)}</Summary>

			{settings.botMissing.length > 0 && (
				<Warning>
					{t("wordFilter.botMissing", {
						permissions: settings.botMissing.map((need) => permissionLabel(need, t)).join(t("common.listSeparator")),
					})}
				</Warning>
			)}

			{/* The filter can time members out, so changing it asks what `/mute` asks; what is set stays readable above. */}
			{blocked ? (
				<NeedsPermission permission="ModerateMembers" />
			) : (
				<>
					<SettingRows title={t("wordFilter.general")} description={t("wordFilter.generalBody")}>
						<ChannelPicker
							label={t("wordFilter.alertChannelId")}
							hint={t("wordFilter.alertHint")}
							channels={postable}
							value={settings.alertChannelId}
							noneLabel={t("wordFilter.noAlerts")}
							onChange={(alertChannelId) => {
								write({ alertChannelId });
							}}
						/>
						{!settings.alertCanSend && <Warning>{t("common.cannotPostIn", { channel: alertChannel })}</Warning>}
						<Toggle
							label={t("wordFilter.checkEdits")}
							hint={t("wordFilter.checkEditsHint")}
							checked={settings.checkEdits}
							disabled={save.isPending}
							onChange={(checkEdits) => {
								write({ checkEdits });
							}}
						/>
						<Toggle
							label={t("wordFilter.nativeSync")}
							hint={t("wordFilter.nativeHint")}
							checked={settings.nativeSync}
							disabled={save.isPending || !settings.slurs}
							onChange={(nativeSync) => {
								write({ nativeSync });
							}}
						/>
						<WordsField
							id="word-filter-allow"
							label={t("wordFilter.allowWords")}
							hint={t("wordFilter.allowHint", { max: WORD_FILTER_LIMITS.maxAllowWords })}
							saved={settings.allowWords}
							onSave={(allowWords) => {
								write({ allowWords });
							}}
						/>
						<Exemptions
							settings={settings}
							channels={channels.data ?? []}
							roles={roleList}
							roleKey="exemptRoleIds"
							channelKey="exemptChannelIds"
							roleText="wordFilter.exemptRoleIds"
							channelText="wordFilter.exemptChannelIds"
							write={write}
						/>
					</SettingRows>

					{WORD_TIERS.map((tier) => (
						<TierRows
							key={tier}
							tier={tier}
							settings={settings}
							channels={channels.data ?? []}
							roles={roleList}
							busy={save.isPending}
							write={write}
						/>
					))}
				</>
			)}

			<Refusal error={save.error} />
		</>
	);
}

function TierRows({
	tier,
	settings,
	channels,
	roles,
	busy,
	write,
}: {
	tier: WordFilterTier;
	settings: WordFilterSettings;
	channels: ChannelSummary[];
	roles: RoleSummary[];
	busy: boolean;
	write: Write;
}): React.JSX.Element {
	const { t } = useTranslation();
	const current = tierSettings(settings, tier);
	const labels = TIER_LABELS[tier];
	const noWords = tier === "custom" && settings.customWords.length === 0;

	return (
		<SettingRows title={t(TIER_NAMES[tier])} description={t(TIER_BODIES[tier])}>
			<Toggle
				label={t(labels.on)}
				{...(noWords ? { hint: t("wordFilter.customEmpty") } : {})}
				checked={current.enabled}
				disabled={busy || (!current.enabled && noWords)}
				onChange={(enabled) => {
					write({ [tier]: enabled });
				}}
			/>
			{tier === "custom" && (
				<WordsField
					id="word-filter-custom"
					label={t("wordFilter.customWords")}
					hint={t("wordFilter.wordsHint", { max: WORD_FILTER_LIMITS.maxCustomWords })}
					saved={settings.customWords}
					onSave={(customWords) => {
						write({ customWords, ...(customWords.length === 0 ? { custom: false } : {}) });
					}}
				/>
			)}
			<CheckList
				label={t(labels.actions)}
				items={WORD_ACTIONS.map((action) => ({ id: action, label: t(ACTION_NAMES[action]) }))}
				value={current.actions}
				max={WORD_ACTIONS.length}
				onChange={(ids) => {
					write({ [`${tier}Actions`]: WORD_ACTIONS.filter((action) => ids.includes(action)) });
				}}
			/>
			<Field label={t(labels.timeout)} htmlFor={`word-filter-${tier}-timeout`} hint={t("wordFilter.timeoutHint")}>
				<select
					id={`word-filter-${tier}-timeout`}
					className={SELECT}
					value={current.timeoutMinutes ?? ""}
					onChange={(event) => {
						write({ [`${tier}Timeout`]: event.target.value === "" ? null : Number(event.target.value) });
					}}
				>
					<option value="">{t("wordFilter.noTimeout")}</option>
					{WORD_TIMEOUT_MINUTES.map((minutes) => (
						<option key={minutes} value={minutes}>
							{timeoutText(minutes)}
						</option>
					))}
				</select>
			</Field>
			<Toggle
				label={t(labels.names)}
				hint={t("wordFilter.namesHint")}
				checked={current.names}
				disabled={busy}
				onChange={(names) => {
					write({ [`${tier}Names`]: names });
				}}
			/>
			<Exemptions
				settings={settings}
				channels={channels}
				roles={roles}
				roleKey={`${tier}ExemptRoleIds`}
				channelKey={`${tier}ExemptChannelIds`}
				roleText={labels.roles}
				channelText={labels.channels}
				hint={t("wordFilter.exemptHint")}
				write={write}
			/>
		</SettingRows>
	);
}

type RoleKey = "exemptRoleIds" | `${WordFilterTier}ExemptRoleIds`;
type ChannelKey = "exemptChannelIds" | `${WordFilterTier}ExemptChannelIds`;

function Exemptions({
	settings,
	channels,
	roles,
	roleKey,
	channelKey,
	roleText,
	channelText,
	hint,
	write,
}: {
	settings: WordFilterSettings;
	channels: ChannelSummary[];
	roles: RoleSummary[];
	roleKey: RoleKey;
	channelKey: ChannelKey;
	roleText: TranslationKey;
	channelText: TranslationKey;
	hint?: string;
	write: Write;
}): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<>
			<RoleChecklist
				label={t(roleText)}
				{...(hint !== undefined ? { hint } : {})}
				roles={roles}
				value={settings[roleKey]}
				max={WORD_FILTER_LIMITS.maxExemptRoles}
				onChange={(next) => {
					write({ [roleKey]: next });
				}}
			/>
			<CheckList
				label={t(channelText)}
				{...(hint !== undefined ? { hint } : {})}
				items={seenChannels(channels).map((channel) => ({ id: channel.id, label: `#${channel.name}` }))}
				value={settings[channelKey]}
				max={WORD_FILTER_LIMITS.maxExemptChannels}
				onChange={(next) => {
					write({ [channelKey]: next });
				}}
			/>
		</>
	);
}

/** Held as a draft until it loses focus, so a list can be typed whole before it is saved. */
function WordsField({
	id,
	label,
	hint,
	saved,
	onSave,
}: {
	id: string;
	label: string;
	hint: string;
	saved: string[];
	onSave: (words: string[]) => void;
}): React.JSX.Element {
	const [draft, setDraft] = useDraft(saved.join("\n"));

	return (
		<Field label={label} htmlFor={id} hint={hint}>
			<textarea
				id={id}
				rows={4}
				value={draft}
				onChange={(event) => {
					setDraft(event.target.value);
				}}
				onBlur={() => {
					const words = parseWords(draft);
					if (words.join("\n") !== saved.join("\n")) onSave(words);
				}}
				className={cn(FIELD, "resize-y font-mono")}
			/>
		</Field>
	);
}
