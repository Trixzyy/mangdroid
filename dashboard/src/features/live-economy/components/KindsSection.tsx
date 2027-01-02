import { type LiveEconomy, type LiveTally } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Card, Figure, SectionHeading, UsageBars } from "@/components/primitives";
import { type TranslationKey } from "@/i18n";
import { formatNumber } from "@/lib/intl";

const KINDS: readonly { of: "jobs" | "houses" | "businesses" | "pets"; name: TranslationKey }[] = [
	{ of: "jobs", name: "liveEconomy.jobs" },
	{ of: "pets", name: "liveEconomy.pets" },
	{ of: "houses", name: "liveEconomy.houses" },
	{ of: "businesses", name: "liveEconomy.businesses" },
];

export function KindsSection({ economy }: { economy: LiveEconomy }): React.JSX.Element {
	const { t } = useTranslation();
	const rowsOf = (kind: (typeof KINDS)[number]["of"]): LiveTally[] =>
		kind === "jobs" && economy.jobless > 0
			? [...economy.jobs, { id: "none", name: t("liveEconomy.noJob"), count: economy.jobless }]
			: economy[kind];

	return (
		<section aria-labelledby="live-kinds" className="flex flex-col gap-3">
			<SectionHeading as="h2" id="live-kinds">
				{t("liveEconomy.kindsTitle")}
			</SectionHeading>
			<div className="grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
				<div className="flex flex-col gap-4">
					{KINDS.map(({ of, name }) => (
						<Kind key={of} name={t(name)} rows={rowsOf(of)} />
					))}
				</div>
				<Kind name={t("liveEconomy.catches")} rows={economy.catches} />
			</div>
		</section>
	);
}

function Kind({ name, rows }: { name: string; rows: LiveTally[] }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<Card className="flex flex-col gap-3">
			<h3 className="text-sm font-semibold">{name}</h3>
			<UsageBars
				rows={rows.map(({ id, name: label, count }) => ({ id, label, count }))}
				empty={t("liveEconomy.none")}
			/>
		</Card>
	);
}

export function RecordSection({ record }: { record: LiveEconomy["record"] }): React.JSX.Element {
	const { t } = useTranslation();
	const wonOf = ({ won, lost }: { won: number; lost: number }): string =>
		t("liveEconomy.wonOf", { won: formatNumber(won), all: formatNumber(won + lost) });
	const figures: [string, string][] = [
		[t("liveEconomy.shifts"), formatNumber(record.shifts)],
		[t("liveEconomy.fishing"), formatNumber(record.fishing)],
		[t("liveEconomy.hunting"), formatNumber(record.hunting)],
		[t("liveEconomy.scouting"), formatNumber(record.scouting)],
		[t("liveEconomy.caught"), formatNumber(record.catches)],
		[t("liveEconomy.quests"), formatNumber(record.quests)],
		[t("liveEconomy.achievements"), formatNumber(record.achievements)],
		[t("liveEconomy.robberies"), wonOf(record.robberies)],
		[t("liveEconomy.heists"), wonOf(record.heists)],
	];

	return (
		<section aria-labelledby="live-record" className="flex flex-col gap-3">
			<SectionHeading as="h2" id="live-record">
				{t("liveEconomy.recordTitle")}
			</SectionHeading>
			<Card className="flex flex-col gap-4">
				<dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
					{figures.map(([label, value]) => (
						<Figure key={label} size="md" label={label} value={value} />
					))}
				</dl>
				<p className="text-muted-foreground text-sm">
					{t("liveEconomy.heists")}: {t("liveEconomy.heistsHint")}
				</p>
			</Card>
		</section>
	);
}
