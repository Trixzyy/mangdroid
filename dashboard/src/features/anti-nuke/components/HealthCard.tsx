import { type HealthLevel } from "@testify/shared";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Refusal } from "@/components/form";
import { Button, Card, Skeleton } from "@/components/primitives";
import { healthText } from "@/features/anti-nuke/antiNuke.utils";
import { useAntiNukeHealth } from "@/features/anti-nuke/useAntiNuke";
import { useRoles } from "@/features/levelling/useLevelling";
import { type TranslationKey } from "@/i18n";
import { cn } from "@/lib/cn";

const ICONS = { ok: CheckCircle2, info: Info, warn: AlertTriangle, bad: XCircle } as const;
const TONES: Readonly<Record<HealthLevel, string>> = {
	ok: "text-success",
	info: "text-muted-foreground",
	warn: "text-warning",
	bad: "text-destructive-text",
};
const LEVEL_NAMES: Readonly<Record<HealthLevel, TranslationKey>> = {
	ok: "antiNuke.healthLevelOk",
	info: "antiNuke.healthLevelInfo",
	warn: "antiNuke.healthLevelWarn",
	bad: "antiNuke.healthLevelBad",
};
const VERDICTS: Readonly<Record<HealthLevel, TranslationKey>> = {
	ok: "antiNuke.healthAllGood",
	info: "antiNuke.healthAllGood",
	warn: "antiNuke.healthWorksBetter",
	bad: "antiNuke.healthBroken",
};

export function HealthCard({ guildId }: { guildId: string }): React.JSX.Element {
	const { t } = useTranslation();
	const health = useAntiNukeHealth(guildId);
	const roles = useRoles(guildId);
	const roleName = (id: string): string =>
		roles.data?.find((role) => role.id === id)?.name ?? t("antiNuke.healthUnknownRole");

	return (
		<Card>
			<div className="flex flex-col gap-4">
				<div className="flex flex-wrap items-start justify-between gap-3">
					<div className="min-w-0">
						<h2 className="text-base font-semibold">{t("antiNuke.health")}</h2>
						{health.data !== undefined && (
							<p className="text-sm text-muted-foreground">{t(VERDICTS[health.data.worst])}</p>
						)}
					</div>
					<Button
						variant="secondary"
						disabled={health.isFetching}
						onClick={() => {
							void health.refetch();
						}}
					>
						{t("antiNuke.healthRecheck")}
					</Button>
				</div>
				{health.isError && <Refusal error={health.error} fallback="antiNuke.healthUnread" />}
				{health.isPending && <Skeleton className="h-32 w-full" />}
				{health.data !== undefined && (
					<ul className="flex flex-col gap-3">
						{health.data.checks.map((check) => {
							const Icon = ICONS[check.level];
							return (
								<li key={check.key} className="flex min-w-0 items-start gap-3 text-sm">
									<Icon size={16} className={cn("mt-0.5 shrink-0", TONES[check.level])} aria-hidden="true" />
									<span className="sr-only">{t(LEVEL_NAMES[check.level])}</span>
									<span className="min-w-0 wrap-anywhere">{healthText(check, t, roleName)}</span>
								</li>
							);
						})}
					</ul>
				)}
			</div>
		</Card>
	);
}
