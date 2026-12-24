import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/intl";

/** How many wait behind a link, drawn as a number and spoken as words; nothing while none do. */
export function CountBadge({ count, expanded }: { count: number; expanded: boolean }): React.JSX.Element | null {
	const { t } = useTranslation();
	if (count === 0) return null;

	return (
		<>
			<span
				aria-hidden="true"
				className={cn(
					"bg-accent-wash text-accent ml-auto rounded-full px-1.5 text-xs font-medium tabular-nums",
					!expanded && "hidden lg:inline",
				)}
			>
				{formatNumber(count)}
			</span>
			{!expanded && (
				<span aria-hidden="true" className="bg-accent absolute top-1.5 left-7 size-2 rounded-full lg:hidden" />
			)}
			<span className="sr-only">{t("inbox.waiting", { count })}</span>
		</>
	);
}
