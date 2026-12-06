import { type ResolvedTheme } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { formatNumber } from "@/lib/intl";

/** The server's own colours are data, so they are the one thing here drawn with inline styles rather than tokens. */

export function EmbedPreview({ theme }: { theme: ResolvedTheme }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<figure className="flex flex-col gap-2">
			<figcaption className="text-muted-foreground text-sm">{t("settings.themePreviewEmbed")}</figcaption>
			<div className="flex overflow-hidden rounded-field border bg-muted" data-testid="theme-embed">
				<span aria-hidden className="w-1 shrink-0" style={{ backgroundColor: theme.brand }} />
				<div className="flex flex-col gap-1 p-3">
					<strong className="text-sm">{t("settings.themePreviewEmbedTitle")}</strong>
					<span className="text-muted-foreground text-sm">{t("settings.themePreviewSample")}</span>
				</div>
			</div>
		</figure>
	);
}

export function RankCardPreview({ theme }: { theme: ResolvedTheme }): React.JSX.Element {
	const { t } = useTranslation();
	const name = t("settings.themePreviewRankName");

	return (
		<figure className="flex flex-col gap-2">
			<figcaption className="text-muted-foreground text-sm">{t("settings.themePreviewRank")}</figcaption>
			<div
				className="rounded-card p-3"
				data-testid="theme-rank"
				style={{ background: `linear-gradient(135deg, ${theme.backgroundFrom}, ${theme.backgroundTo})` }}
			>
				<div className="flex items-center gap-3 rounded-card p-3" style={{ backgroundColor: theme.surface }}>
					<span
						aria-hidden
						className="flex size-12 shrink-0 items-center justify-center rounded-full border-4 font-semibold"
						style={{ borderColor: theme.brand, color: theme.text }}
					>
						{name.slice(0, 1)}
					</span>
					<div className="flex min-w-0 flex-1 flex-col gap-1">
						<div className="flex items-baseline justify-between gap-2">
							<span className="truncate font-semibold" style={{ color: theme.text }}>
								{name}
							</span>
							<span className="shrink-0 text-xs" style={{ color: theme.muted }}>
								{t("settings.themePreviewRankRank", { rank: 4 })}{" "}
								<strong style={{ color: theme.highlight }}>{t("settings.themePreviewRankLevel", { level: 12 })}</strong>
							</span>
						</div>
						<span aria-hidden className="h-2 overflow-hidden rounded-full" style={{ backgroundColor: theme.track }}>
							<span className="block h-full w-3/5 rounded-full" style={{ backgroundColor: theme.brand }} />
						</span>
						<span className="text-xs" style={{ color: theme.muted }}>
							{t("settings.themePreviewRankXp", { have: formatNumber(1250), need: formatNumber(2000) })}
						</span>
					</div>
				</div>
			</div>
		</figure>
	);
}
