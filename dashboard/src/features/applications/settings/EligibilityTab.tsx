import { APPLICATION_LIMITS, type ApplicationSettings, type EligibilityRules } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Field, SELECT, SettingRows, Toggle, Warning } from "@/components/form";
import { NumberSetting } from "@/features/applications/components/NumberSetting";

export function EligibilityTab({
	guildId,
	settings,
	saving,
	write,
}: {
	guildId: string;
	settings: ApplicationSettings;
	saving: boolean;
	write: (eligibility: EligibilityRules) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const rules = settings.eligibility;
	const change = (patch: Partial<EligibilityRules>): void => {
		write({ ...rules, ...patch });
	};
	const { min, max } = APPLICATION_LIMITS.minAge;
	const ages = Array.from({ length: max - min + 1 }, (_, index) => min + index);

	return (
		<div className="flex flex-col gap-6">
			<SettingRows title={t("applications.eligibility")} description={t("applications.eligibilityBody")}>
				{settings.levellingEnabled || rules.minLevel !== null ? (
					<NumberSetting
						id="app-min-level"
						label={t("applications.minLevel")}
						hint={t("applications.minLevelHint")}
						value={rules.minLevel}
						min={1}
						max={APPLICATION_LIMITS.maxLevel}
						optional
						disabled={saving}
						onSave={(minLevel) => {
							change({ minLevel });
						}}
					/>
				) : (
					<Field label={t("applications.minLevel")}>
						<p className="text-muted-foreground text-sm">
							{t("applications.minLevelOff")}{" "}
							<Link className="text-accent underline" to={`/guilds/${guildId}/levelling`}>
								{t("applications.minLevelOffLink")}
							</Link>
						</p>
					</Field>
				)}
				{!settings.levellingEnabled && rules.minLevel !== null && <Warning>{t("applications.minLevelStale")}</Warning>}
				<NumberSetting
					id="app-member-days"
					label={t("applications.minMemberDays")}
					hint={t("applications.minMemberDaysHint")}
					value={rules.minMemberDays}
					min={1}
					max={APPLICATION_LIMITS.maxDays}
					optional
					disabled={saving}
					onSave={(minMemberDays) => {
						change({ minMemberDays });
					}}
				/>
				<NumberSetting
					id="app-account-days"
					label={t("applications.minAccountDays")}
					hint={t("applications.minAccountDaysHint")}
					value={rules.minAccountDays}
					min={1}
					max={APPLICATION_LIMITS.maxDays}
					optional
					disabled={saving}
					onSave={(minAccountDays) => {
						change({ minAccountDays });
					}}
				/>
				<Field label={t("applications.minAge")} hint={t("applications.minAgeHint")} htmlFor="app-min-age">
					<select
						id="app-min-age"
						className={SELECT}
						value={rules.minAge === null ? "" : String(rules.minAge)}
						disabled={saving}
						onChange={(event) => {
							change({ minAge: event.target.value === "" ? null : Number(event.target.value) });
						}}
					>
						<option value="">{t("applications.noMinAge")}</option>
						{ages.map((age) => (
							<option key={age} value={age}>
								{t("applications.ageOrOver", { age })}
							</option>
						))}
					</select>
				</Field>
				<Toggle
					label={t("applications.requireMfa")}
					hint={t("applications.requireMfaHint")}
					checked={rules.requireMfa}
					disabled={saving}
					onChange={(requireMfa) => {
						change({ requireMfa });
					}}
				/>
			</SettingRows>
			<p className="text-muted-foreground text-sm">{t("applications.eligibilityAlways")}</p>
		</div>
	);
}
