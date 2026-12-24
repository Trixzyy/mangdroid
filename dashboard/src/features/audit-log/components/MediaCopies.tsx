import {
	AUDIT_MEDIA_KINDS,
	AUDIT_MEDIA_LIMITS,
	type AuditMediaChannelMode,
	type AuditMediaSettings,
	type ChannelSummary,
} from "@testify/shared";
import { useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import { CheckList, Field, Refusal, SELECT, SettingRows, Toggle, Warning } from "@/components/form";
import { SegmentedControl, Skeleton } from "@/components/primitives";
import {
	keepFor,
	MEDIA_KIND_LABELS,
	MEDIA_MODE_LABELS,
	mediaKinds,
	mediaSummary,
} from "@/features/audit-log/auditLog.utils";
import { useAuditMedia, useSaveAuditMedia } from "@/features/audit-log/useAuditLog";
import { seenChannels } from "@/lib/channels";
import { formatUnit } from "@/lib/intl";

export function MediaCopies({ guildId, channels }: { guildId: string; channels: ChannelSummary[] }): React.JSX.Element {
	const { t } = useTranslation();
	const read = useAuditMedia(guildId);
	const save = useSaveAuditMedia(guildId);

	if (read.isLoadingError) return <ErrorState as="h2" error={read.error} onRetry={() => void read.refetch()} />;
	if (read.isPending) return <Skeleton className="h-64 w-full" />;

	const { media, available, uploadMb, hostAllows } = read.data;
	const locked = !available || save.isPending;
	const write = (change: Partial<AuditMediaSettings>): void => {
		save.mutate({ ...media, ...change });
	};
	const listable = seenChannels(channels).filter((channel) => channel.kind !== "category");

	return (
		<SettingRows title={t("auditLog.mediaTitle")} description={mediaSummary(read.data, t)}>
			{!available && <Warning>{t("auditLog.mediaNeedsLog")}</Warning>}
			{!hostAllows && <Warning>{t("auditLog.mediaHostOff")}</Warning>}

			<Toggle
				label={t("auditLog.mediaKeep")}
				hint={t("auditLog.mediaKeepHint")}
				checked={media.enabled}
				disabled={locked || (!hostAllows && !media.enabled)}
				onChange={(enabled) => {
					write({ enabled });
				}}
			/>

			<CheckList
				label={t("auditLog.mediaKinds")}
				items={AUDIT_MEDIA_KINDS.map((kind) => ({
					id: kind,
					label: t(MEDIA_KIND_LABELS[kind]),
					// The last kind cannot be unticked, since keeping copies of nothing is what the switch is for.
					blocked: locked || (media.kinds.length === 1 && media.kinds[0] === kind),
				}))}
				value={media.kinds}
				max={AUDIT_MEDIA_KINDS.length}
				onChange={(kinds) => {
					write({ kinds: mediaKinds(kinds) });
				}}
			/>

			<Field
				label={t("auditLog.mediaSize")}
				hint={t("auditLog.mediaSizeHint", { size: formatUnit(uploadMb, "megabyte") })}
			>
				<select
					className={SELECT}
					value={media.maxMb}
					disabled={locked}
					onChange={(event) => {
						write({ maxMb: Number(event.target.value) });
					}}
				>
					{AUDIT_MEDIA_LIMITS.maxMbChoices.map((mb) => (
						<option key={mb} value={mb}>
							{formatUnit(mb, "megabyte")}
						</option>
					))}
				</select>
			</Field>

			<Field label={t("auditLog.mediaKeepFor")}>
				<select
					className={SELECT}
					value={media.keepMinutes}
					disabled={locked}
					onChange={(event) => {
						write({ keepMinutes: Number(event.target.value) });
					}}
				>
					{AUDIT_MEDIA_LIMITS.keepMinutesChoices.map((minutes) => (
						<option key={minutes} value={minutes}>
							{keepFor(minutes)}
						</option>
					))}
				</select>
			</Field>

			<Field label={t("auditLog.mediaChannels")}>
				<SegmentedControl<AuditMediaChannelMode>
					label={t("auditLog.mediaChannels")}
					segments={(Object.keys(MEDIA_MODE_LABELS) as AuditMediaChannelMode[]).map((mode) => ({
						value: mode,
						label: t(MEDIA_MODE_LABELS[mode]),
					}))}
					value={media.channelMode}
					onChange={(channelMode) => {
						if (!locked) write({ channelMode });
					}}
				/>
			</Field>

			{media.channelMode !== "all" && (
				<CheckList
					label={media.channelMode === "only" ? t("auditLog.mediaOnly") : t("auditLog.mediaExcept")}
					items={listable.map((channel) => ({ id: channel.id, label: `#${channel.name}`, blocked: locked }))}
					value={media.channelIds}
					max={AUDIT_MEDIA_LIMITS.maxChannels}
					onChange={(channelIds) => {
						write({ channelIds });
					}}
				/>
			)}

			<Refusal error={save.error} />
		</SettingRows>
	);
}
