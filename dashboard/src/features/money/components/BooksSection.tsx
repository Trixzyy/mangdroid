import { type MoneyReport } from "@testify/shared";
import { CircleCheck, Flag, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card, Figure, SectionHeading } from "@/components/primitives";
import { booksMatch } from "@/features/money/money.utils";
import { calendarDate } from "@/lib/datetime";
import { formatChange } from "@/lib/intl";

export function BooksSection({ report: { latest, daily } }: { report: MoneyReport }): React.JSX.Element | null {
	const { t } = useTranslation();
	if (latest === null) return null;

	const { comparison, day } = latest;
	const matches = booksMatch(latest);
	const earlier = daily.some(({ count }) => count !== null && count.day !== day && booksMatch(count) === false);
	const shown = (value: number): string => (value === 0 ? "0" : formatChange(value));
	const tone = (value: number): string | undefined => (value === 0 ? undefined : "text-warning");

	return (
		<section aria-labelledby="money-books" className="flex flex-col gap-3">
			<SectionHeading as="h2" id="money-books">
				{t("money.booksTitle")}
			</SectionHeading>
			<Card className="flex flex-col gap-4">
				<p className="flex items-start gap-2 text-sm font-medium">
					{comparison === null ? (
						<Flag size={18} aria-hidden="true" className="text-muted-foreground shrink-0" />
					) : matches === true ? (
						<CircleCheck size={18} aria-hidden="true" className="text-success shrink-0" />
					) : (
						<TriangleAlert size={18} aria-hidden="true" className="text-warning shrink-0" />
					)}
					<span>
						{comparison === null
							? t("money.firstCount", { day: calendarDate(day) })
							: t(matches === true ? "money.allMatch" : "money.someMismatch", {
									day: calendarDate(day),
									since: calendarDate(comparison.since),
								})}
					</span>
				</p>
				{comparison !== null && (
					<div className="grid gap-6 lg:grid-cols-3">
						<div className="flex flex-col gap-3 lg:col-span-2">
							<h3 className="text-sm font-semibold">{t("money.unreconciled")}</h3>
							<dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
								{(["liquid", "held", "property"] as const).map((measure) => (
									<Figure
										key={measure}
										size="md"
										label={t(
											measure === "liquid" ? "money.liquid" : measure === "held" ? "money.held" : "money.property",
										)}
										value={shown(comparison.unreconciled[measure])}
										{...(comparison.unreconciled[measure] === 0 ? {} : { tone: "text-warning" })}
									/>
								))}
							</dl>
							<p className="text-muted-foreground max-w-prose text-sm">{t("money.unreconciledHint")}</p>
						</div>
						<div className="flex flex-col gap-3">
							<h3 className="text-sm font-semibold">{t("money.undelivered")}</h3>
							<p className={`text-lg font-semibold tabular-nums ${tone(comparison.undelivered) ?? ""}`}>
								{shown(comparison.undelivered)}
							</p>
							<p className="text-muted-foreground max-w-prose text-sm">{t("money.undeliveredHint")}</p>
						</div>
					</div>
				)}
				{earlier && <p className="text-muted-foreground max-w-prose text-sm">{t("money.earlierMismatch")}</p>}
			</Card>
		</section>
	);
}
