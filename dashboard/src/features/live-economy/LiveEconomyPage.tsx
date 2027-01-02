import { type GrowthWindow, type LiveEconomy } from "@testify/shared";
import {
	Briefcase,
	ChartNoAxesColumn,
	Coins,
	House,
	type LucideIcon,
	Trophy,
	Users,
	Vault,
	Wallet,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Card, EmptyState, PageHeader, Skeleton, StatTile, Summary } from "@/components/primitives";
import { mayOpen } from "@/config/navigation";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { DaysSection } from "@/features/live-economy/components/DaysSection";
import { GrowthSection } from "@/features/live-economy/components/GrowthSection";
import { KindsSection, RecordSection } from "@/features/live-economy/components/KindsSection";
import { PeopleSection } from "@/features/live-economy/components/PeopleSection";
import { SourcesSection } from "@/features/live-economy/components/SourcesSection";
import { useLiveEconomy } from "@/features/live-economy/useLiveEconomy";
import { DailyBooks } from "@/features/money/DailyBooks";
import { usePageTitle } from "@/hooks/usePageTitle";
import { calendarDate } from "@/lib/datetime";
import { formatNumber, formatPercent } from "@/lib/intl";
import { currentData } from "@/lib/queries";

export function LiveEconomyPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();
	const overview = useGuildOverview(guildId);
	const [window, setWindow] = useState<GrowthWindow>("week");
	const live = useLiveEconomy(guildId, window);

	usePageTitle(t("liveEconomy.title"), overview.data?.name);

	const economy = currentData(live);

	return (
		<>
			<PageHeader server={overview.data} title={t("liveEconomy.title")} subtitle={t("liveEconomy.subtitle")} />
			{live.isError ? (
				<ErrorState as="h2" error={live.error} onRetry={() => void live.refetch()} />
			) : economy === undefined ? (
				<Skeleton className="h-96 w-full" />
			) : economy.now.accounts === 0 ? (
				<Card>
					<EmptyState
						icon={<Coins size={20} />}
						title={t("liveEconomy.emptyTitle")}
						body={t("liveEconomy.emptyBody")}
					/>
				</Card>
			) : (
				<>
					<div className="flex flex-col gap-2">
						<Summary>
							{t("liveEconomy.summary", {
								total: formatNumber(economy.now.wallet + economy.now.bank),
								count: economy.now.accounts,
							})}
						</Summary>
						<p className="text-muted-foreground max-w-prose text-sm">
							{t("liveEconomy.refreshes")}
							{economy.openedOn !== null && ` ${t("liveEconomy.restarted", { day: calendarDate(economy.openedOn) })}`}
						</p>
					</div>
					<Figures now={economy.now} />
					<GrowthSection economy={economy} window={window} onWindow={setWindow} />
					<SourcesSection economy={economy} />
					<DaysSection daily={economy.daily} />
					<PeopleSection
						people={economy.people}
						guildId={guildId}
						mayOpenMembers={mayOpen(`/guilds/${guildId}/members`, guildId, overview.data?.yourAreas)}
					/>
					<KindsSection economy={economy} />
					<RecordSection record={economy.record} />
					<DailyBooks guildId={guildId} />
				</>
			)}
		</>
	);
}

function Figures({ now }: { now: LiveEconomy["now"] }): React.JSX.Element {
	const { t } = useTranslation();
	const liquid = now.wallet + now.bank;
	const tiles: { label: string; value: string | number; icon: LucideIcon }[] = [
		{ label: t("liveEconomy.circulation"), value: liquid, icon: Wallet },
		{ label: t("liveEconomy.inBanks"), value: formatPercent(now.bank, liquid), icon: Vault },
		{ label: t("liveEconomy.property"), value: now.property, icon: House },
		{ label: t("liveEconomy.held"), value: now.held, icon: Briefcase },
		{ label: t("liveEconomy.accounts"), value: now.accounts, icon: Users },
		{ label: t("liveEconomy.average"), value: now.average, icon: ChartNoAxesColumn },
		{
			label: t("liveEconomy.median"),
			value: now.median,
			icon: ChartNoAxesColumn,
		},
		{ label: t("liveEconomy.topTen"), value: formatPercent(now.topTenShare, 1), icon: Trophy },
		{ label: t("liveEconomy.activeDay"), value: now.activeToday, icon: Users },
		{ label: t("liveEconomy.activeWeek"), value: now.activeWeek, icon: Users },
	];

	return (
		<div className="grid grid-cols-2 gap-4 lg:grid-cols-3 lg:[&>:first-child]:col-span-3 [&>*]:min-w-0">
			{tiles.map((tile) => (
				<StatTile key={tile.label} tint="text-hue-amber" {...tile} />
			))}
		</div>
	);
}
