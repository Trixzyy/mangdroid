import {
	handleAlikePatch,
	handledAlike,
	listSwitchPatch,
	rulesPatch,
	sharedRules,
	sharedRulesPatch,
	WORD_ACTIONS,
	WORD_FILTER_LIMITS,
	WORD_TIERS,
	WORD_TIMEOUT_MINUTES,
	type WordFilterPatch,
	type WordFilterRules,
	type WordFilterSettings,
	type WordFilterTier,
	tierSettings,
	type ChannelSummary,
	type RoleSummary,
} from "@testify/shared";
import { useState } from "react";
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
import { Button, PageHeader, Skeleton, Summary } from "@/components/primitives";
import { permissionLabel } from "@/features/commands/permissions.labels";
import { NeedsPermission } from "@/features/guild-overview/components/NeedsPermission";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useLacksSetting } from "@/features/guild-overview/useLacks";
import { useChannels, useRoles } from "@/features/levelling/useLevelling";
import { useUpdateWordFilter, useWordFilter } from "@/features/word-filter/useWordFilter";
import {
	ACTION_NAMES,
	LIST_ORDER,
	parseWords,
	type RuleLabels,
	SHARED_LABELS,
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
	const blocked = useLacksSetting(guildId)("timeout");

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
					<SettingRows title={t("wordFilter.catches")} description={t("wordFilter.catchesBody")}>
						{LIST_ORDER.map((tier) => (
							<ListSwitch key={tier} tier={tier} settings={settings} busy={save.isPending} write={write} />
						))}
						<WordsField
							id="word-filter-custom"
							label={t("wordFilter.customWords")}
							hint={t("wordFilter.wordsHint", { max: WORD_FILTER_LIMITS.maxCustomWords })}
							saved={settings.customWords}
							onSave={(customWords) => {
								write({ customWords, ...(customWords.length === 0 ? { custom: false } : {}) });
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
					</SettingRows>

					<WhatHappens
						settings={settings}
						channels={channels.data ?? []}
						roles={roleList}
						busy={save.isPending}
						write={write}
					/>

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
				</>
			)}

			<Refusal error={save.error} />
		</>
	);
}

function ListSwitch({
	tier,
	settings,
	busy,
	write,
}: {
	tier: WordFilterTier;
	settings: WordFilterSettings;
	busy: boolean;
	write: Write;
}): React.JSX.Element {
	const { t } = useTranslation();
	const noWords = tier === "custom" && settings.customWords.length === 0;

	return (
		<Toggle
			label={t(TIER_LABELS[tier].on)}
			hint={t(noWords ? "wordFilter.customEmpty" : TIER_BODIES[tier])}
			checked={settings[tier]}
			disabled={busy || (!settings[tier] && noWords)}
			onChange={(enabled) => {
				write(listSwitchPatch(settings, tier, enabled));
			}}
		/>
	);
}

/** One set of rules for the whole filter, or a panel for each list that is on while they are set apart. */
function WhatHappens({
	settings,
	channels,
	roles,
	busy,
	write,
}: {
	settings: WordFilterSettings;
	channels: ChannelSummary[];
	roles: RoleSummary[];
	busy: boolean;
	write: Write;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [setApart, setSetApart] = useState(false);
	const alike = handledAlike(settings);
	const on = WORD_TIERS.filter((tier) => settings[tier]);

	if (alike && (!setApart || on.length === 0)) {
		return (
			<SettingRows
				title={t("wordFilter.rules")}
				description={t("wordFilter.rulesBody")}
				action={
					on.length > 0 && (
						<Button
							variant="secondary"
							onClick={() => {
								setSetApart(true);
							}}
						>
							{t("wordFilter.setApart")}
						</Button>
					)
				}
			>
				<RuleFields
					id="shared"
					rules={sharedRules(settings)}
					labels={SHARED_LABELS}
					busy={busy}
					onChange={(change) => {
						write(sharedRulesPatch(settings, change));
					}}
				/>
			</SettingRows>
		);
	}

	const patch = handleAlikePatch(settings);
	return (
		<>
			<SettingRows
				title={t("wordFilter.rules")}
				description={t("wordFilter.rulesApart")}
				action={
					<Button
						variant="secondary"
						disabled={busy || patch === null}
						onClick={() => {
							setSetApart(false);
							if (!alike && patch !== null) write(patch);
						}}
					>
						{t("wordFilter.handleAlike")}
					</Button>
				}
			>
				<p className="text-muted-foreground text-sm">
					{patch === null
						? t("wordFilter.handleAlikeFull")
						: t("wordFilter.handleAlikeHint", { list: t(TIER_NAMES[on[0] ?? "slurs"]) })}
				</p>
			</SettingRows>
			{on.map((tier) => (
				<SettingRows key={tier} title={t(TIER_NAMES[tier])}>
					<RuleFields
						id={tier}
						rules={tierSettings(settings, tier)}
						labels={TIER_LABELS[tier]}
						busy={busy}
						onChange={(change) => {
							write(rulesPatch([tier], change));
						}}
					/>
					<Exemptions
						settings={settings}
						channels={channels}
						roles={roles}
						roleKey={`${tier}ExemptRoleIds`}
						channelKey={`${tier}ExemptChannelIds`}
						roleText={TIER_LABELS[tier].roles}
						channelText={TIER_LABELS[tier].channels}
						hint={t("wordFilter.exemptHint")}
						write={write}
					/>
				</SettingRows>
			))}
		</>
	);
}

function RuleFields({
	id,
	rules,
	labels,
	busy,
	onChange,
}: {
	id: string;
	rules: WordFilterRules;
	labels: RuleLabels;
	busy: boolean;
	onChange: (change: Partial<WordFilterRules>) => void;
}): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<>
			<CheckList
				label={t(labels.actions)}
				items={WORD_ACTIONS.map((action) => ({ id: action, label: t(ACTION_NAMES[action]) }))}
				value={rules.actions}
				max={WORD_ACTIONS.length}
				onChange={(ids) => {
					onChange({ actions: WORD_ACTIONS.filter((action) => ids.includes(action)) });
				}}
			/>
			<Field label={t(labels.timeout)} htmlFor={`word-filter-${id}-timeout`} hint={t("wordFilter.timeoutHint")}>
				<select
					id={`word-filter-${id}-timeout`}
					className={SELECT}
					value={rules.timeoutMinutes ?? ""}
					onChange={(event) => {
						const minutes = Number(event.target.value);
						onChange({ timeoutMinutes: WORD_TIMEOUT_MINUTES.find((length) => length === minutes) ?? null });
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
				checked={rules.names}
				disabled={busy}
				onChange={(names) => {
					onChange({ names });
				}}
			/>
		</>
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
