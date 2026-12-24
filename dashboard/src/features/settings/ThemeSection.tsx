import { contrastRatio, THEME_COLOUR_KEYS, type ResolvedTheme } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Refusal, SavingIndicator, savingStateOf, SettingRows, Warning } from "@/components/form";
import { Button } from "@/components/primitives";
import { EmbedPreview, RankCardPreview } from "@/features/settings/components/ThemePreview";
import { useSaveTheme, useTheme } from "@/features/settings/useTheme";

const THEME_HINT_KEYS = {
	brand: "settings.themeBrandHint",
	highlight: "settings.themeHighlightHint",
	backgroundFrom: "settings.themeBackgroundFromHint",
	backgroundTo: "settings.themeBackgroundToHint",
	surface: "settings.themeSurfaceHint",
	track: "settings.themeTrackHint",
	text: "settings.themeTextHint",
	muted: "settings.themeMutedHint",
} as const;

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
	if (theme.isLoadingError) return <Refusal error={theme.error} />;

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
			<ul className="grid gap-3 sm:grid-cols-2">
				{THEME_COLOUR_KEYS.map((key) => (
					<li key={key} className="flex items-start gap-3">
						<input
							id={`theme-${key}`}
							type="color"
							value={current[key]}
							aria-describedby={`theme-${key}-hint`}
							onChange={(event) => {
								const next = { ...current, [key]: event.target.value.toLowerCase() };
								setDraft(next);
								save.mutate({ [key]: next[key] });
							}}
							className="size-10 shrink-0 cursor-pointer rounded-field border border-border bg-card p-0.5"
						/>
						<div className="flex min-w-0 flex-col">
							<label htmlFor={`theme-${key}`} className="text-sm font-medium">
								{t(THEME_LABEL_KEYS[key])}{" "}
								<code className="text-muted-foreground font-mono text-xs">{current[key]}</code>
							</label>
							<span id={`theme-${key}-hint`} className="text-muted-foreground text-xs">
								{t(THEME_HINT_KEYS[key])}
							</span>
						</div>
					</li>
				))}
			</ul>
			<section aria-label={t("settings.themePreview")} className="grid gap-4 sm:grid-cols-2">
				<EmbedPreview theme={current} />
				<RankCardPreview theme={current} />
			</section>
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
