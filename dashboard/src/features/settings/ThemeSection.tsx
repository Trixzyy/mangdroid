import { contrastRatio, THEME_COLOUR_KEYS, type ResolvedTheme } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, Refusal, SavingIndicator, savingStateOf, SettingRows, Warning } from "@/components/form";
import { Button } from "@/components/primitives";
import { useSaveTheme, useTheme } from "@/features/settings/useTheme";

const THEME_LABEL_KEYS = {
	brand: "settings.themeBrand",
	highlight: "settings.themeHighlight",
	backgroundFrom: "settings.themeBackgroundFrom",
	backgroundTo: "settings.themeBackgroundTo",
	surface: "settings.themeSurface",
	track: "settings.themeTrack",
	text: "settings.themeText",
	muted: "settings.themeMuted",
} as const;

export function ThemeSection({ guildId }: { guildId: string }): React.JSX.Element {
	const { t } = useTranslation();
	const theme = useTheme(guildId);
	const save = useSaveTheme(guildId);
	const [draft, setDraft] = useState<ResolvedTheme | null>(null);

	if (theme.isPending) return <div className="h-40 animate-pulse rounded-field bg-muted" />;
	if (theme.isError) return <Refusal error={theme.error} />;

	const current = draft ?? theme.data;
	const issues = THEME_COLOUR_KEYS.flatMap((field) =>
		field === "text" || field === "muted"
			? (["backgroundFrom", "backgroundTo", "surface"] as const)
					.filter((backdrop) => contrastRatio(current[field], current[backdrop]) < 4.5)
					.map((backdrop) => ({ field, backdrop }))
			: [],
	);

	return (
		<SettingRows title={t("settings.themeTitle")} description={t("settings.themeHint")}>
			<div className="grid gap-3 sm:grid-cols-2">
				{THEME_COLOUR_KEYS.map((key) => (
					<Field key={key} label={t(THEME_LABEL_KEYS[key])} htmlFor={`theme-${key}`}>
						<input
							id={`theme-${key}`}
							type="color"
							value={current[key]}
							onChange={(event) => {
								const next = { ...current, [key]: event.target.value.toLowerCase() };
								setDraft(next);
								save.mutate({ [key]: next[key] });
							}}
							className="h-10 w-full rounded-field border border-border bg-card p-1"
						/>
					</Field>
				))}
			</div>
			<div
				className="rounded-card border p-5"
				style={{
					background: `linear-gradient(135deg, ${current.backgroundFrom}, ${current.backgroundTo})`,
					color: current.text,
				}}
			>
				<div className="text-sm" style={{ color: current.muted }}>
					{t("settings.themePreview")}
				</div>
				<div className="mt-2 border-l-4 pl-3" style={{ borderColor: current.brand }}>
					{t("settings.themePreviewSample")}
				</div>
			</div>
			{issues.length > 0 && <Warning>{t("settings.themeContrastWarning")}</Warning>}
			<Refusal error={save.error} />
			<div className="flex items-center justify-between">
				<SavingIndicator state={savingStateOf(save.isPending, save.isSuccess)} />
				<Button type="button" onClick={() => save.mutate({ reset: true })}>
					{t("settings.themeReset")}
				</Button>
			</div>
		</SettingRows>
	);
}
