import { type EligibilityCheck } from "@testify/shared";
import { Check, CircleHelp, Info, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ELIGIBILITY_STATE_LABEL, eligibilityText } from "@/features/applications/applications.utils";
import { cn } from "@/lib/cn";
import { dateAndTime } from "@/lib/datetime";

const ICON = { pass: Check, fail: X, unknown: CircleHelp, confirm: Info } as const;

const TINT = {
	pass: "text-success",
	fail: "text-destructive-text",
	unknown: "text-warning",
	confirm: "text-muted-foreground",
} as const;

/** Each rule on its own line, so a reader sees which ones they meet rather than a bare yes or no. */
export function EligibilityList({
	checks,
	label,
}: {
	checks: readonly EligibilityCheck[];
	label: string;
}): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<ul className="flex flex-col gap-2" aria-label={label}>
			{checks.map((check) => {
				const Icon = ICON[check.state];
				return (
					<li key={check.kind} className="flex items-start gap-2 text-sm">
						<Icon size={16} aria-hidden="true" className={cn("mt-0.5 shrink-0", TINT[check.state])} />
						<span className="min-w-0">
							{eligibilityText(check, t, dateAndTime)}
							<span className="sr-only"> ({t(ELIGIBILITY_STATE_LABEL[check.state])})</span>
							{check.have !== undefined && check.have !== null && (
								<span className="text-muted-foreground"> {t("applications.youHave", { have: check.have })}</span>
							)}
							{check.state === "unknown" && (
								<span className="text-muted-foreground block text-xs">{t("applications.unknownHint")}</span>
							)}
						</span>
					</li>
				);
			})}
		</ul>
	);
}
