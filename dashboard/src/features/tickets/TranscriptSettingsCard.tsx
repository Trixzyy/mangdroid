import { TRANSCRIPT_KEEP_DAYS, TRANSCRIPT_MODES, type TicketSettings, type TranscriptMode } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Field, Refusal, SELECT, SettingRows, Toggle, Warning } from "@/components/form";
import { useSaveTickets } from "@/features/tickets/useTickets";
import { type TranslationKey } from "@/i18n";

const MODE_LABELS: Record<TranscriptMode, TranslationKey> = {
	hosted: "tickets.modeHosted",
	file: "tickets.modeFile",
	both: "tickets.modeBoth",
};

/** Each control is its own decision, so each writes as it changes. */
export function TranscriptSettingsCard({
	guildId,
	settings,
}: {
	guildId: string;
	settings: TicketSettings;
}): React.JSX.Element {
	const { t } = useTranslation();
	const save = useSaveTickets(guildId);
	const { transcripts } = settings;
	const hosted = transcripts.mode !== "file";

	return (
		<SettingRows title={t("tickets.transcriptsTitle")} description={t("tickets.transcriptsBody")}>
			<Field label={t("tickets.keptAs")} htmlFor="transcript-mode">
				<select
					id="transcript-mode"
					className={SELECT}
					value={transcripts.mode}
					disabled={save.isPending}
					onChange={(event) => {
						const mode = TRANSCRIPT_MODES.find((one) => one === event.target.value);
						if (mode !== undefined) save.mutate({ transcriptMode: mode });
					}}
				>
					{TRANSCRIPT_MODES.map((mode) => (
						<option key={mode} value={mode}>
							{t(MODE_LABELS[mode])}
						</option>
					))}
				</select>
			</Field>

			{transcripts.mode === "both" && <Warning>{t("tickets.bothWarning")}</Warning>}

			{hosted && (
				<>
					<Field label={t("tickets.keepFor")} htmlFor="transcript-keep">
						<select
							id="transcript-keep"
							className={SELECT}
							value={transcripts.keepDays}
							disabled={save.isPending}
							onChange={(event) => {
								const days = TRANSCRIPT_KEEP_DAYS.find((one) => String(one) === event.target.value);
								if (days !== undefined) save.mutate({ keepDays: days });
							}}
						>
							{TRANSCRIPT_KEEP_DAYS.map((days) => (
								<option key={days} value={days}>
									{t("tickets.keepDaysOption", { days })}
								</option>
							))}
						</select>
					</Field>

					<Toggle
						label={t("tickets.copyImages")}
						hint={t("tickets.copyImagesHint")}
						checked={transcripts.copyImages}
						disabled={save.isPending}
						onChange={(copyImages) => {
							save.mutate({ copyImages });
						}}
					/>
					<Toggle
						label={t("tickets.openerCanView")}
						hint={t("tickets.staffAlways")}
						checked={transcripts.openerCanView}
						disabled={save.isPending}
						onChange={(openerCanView) => {
							save.mutate({ openerCanView });
						}}
					/>
					<Toggle
						label={t("tickets.membersCanView")}
						checked={transcripts.membersCanView}
						disabled={save.isPending}
						onChange={(membersCanView) => {
							save.mutate({ membersCanView });
						}}
					/>
					<Toggle
						label={t("tickets.dmOpener")}
						checked={transcripts.dmOpener}
						disabled={save.isPending}
						onChange={(dmOpener) => {
							save.mutate({ dmOpener });
						}}
					/>
				</>
			)}

			<Refusal error={save.error} />
		</SettingRows>
	);
}
