import { type LivePerson } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import {
	Avatar,
	Badge,
	CELL,
	CELL_NUM,
	DataTable,
	LARGE_ONLY,
	SectionHeading,
	TH,
	TH_NUM,
	WIDE_ONLY,
} from "@/components/primitives";
import { cn } from "@/lib/cn";
import { formatNumber, formatPercent } from "@/lib/intl";

export function PeopleSection({
	people,
	guildId,
	mayOpenMembers,
}: {
	people: LivePerson[];
	guildId: string;
	mayOpenMembers: boolean;
}): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<section aria-labelledby="live-people" className="flex flex-col gap-3">
			<SectionHeading as="h2" id="live-people">
				{t("liveEconomy.peopleTitle")}
			</SectionHeading>
			<p className="text-muted-foreground max-w-prose text-sm">
				{t("liveEconomy.peopleBody", { count: people.length })}
			</p>
			<DataTable
				caption={t("liveEconomy.peopleTitle")}
				head={
					<>
						<th scope="col" className={TH}>
							{t("liveEconomy.name")}
						</th>
						<th scope="col" className={cn(TH_NUM, WIDE_ONLY)}>
							{t("liveEconomy.wallet")}
						</th>
						<th scope="col" className={TH_NUM}>
							{t("liveEconomy.bank")}
						</th>
						<th scope="col" className={cn(TH_NUM, LARGE_ONLY)}>
							{t("liveEconomy.worth")}
						</th>
						<th scope="col" className={cn(TH, WIDE_ONLY, "w-40")}>
							{t("liveEconomy.job")}
						</th>
						<th scope="col" className={cn(TH_NUM, LARGE_ONLY)}>
							{t("liveEconomy.share")}
						</th>
					</>
				}
			>
				{people.map((person) => (
					<tr key={person.userId}>
						<th scope="row" className={cn(CELL, "text-left font-normal")}>
							{mayOpenMembers ? (
								<Link
									to={`/guilds/${guildId}/members/${person.userId}`}
									className="hover:text-accent flex min-w-0 items-center gap-2 transition-colors duration-150"
								>
									<Who person={person} />
								</Link>
							) : (
								<span className="flex min-w-0 items-center gap-2">
									<Who person={person} />
								</span>
							)}
							<span className="text-muted-foreground mt-1 block text-xs tabular-nums sm:hidden">
								{t("liveEconomy.wallet")}: {formatNumber(person.wallet)}
							</span>
						</th>
						<td className={cn(CELL_NUM, WIDE_ONLY)}>{formatNumber(person.wallet)}</td>
						<td className={CELL_NUM}>{formatNumber(person.bank)}</td>
						<td className={cn(CELL_NUM, LARGE_ONLY)}>{formatNumber(person.wallet + person.bank + person.property)}</td>
						<td className={cn(CELL, WIDE_ONLY, person.job === null && "text-muted-foreground")}>
							{person.job ?? t("liveEconomy.noJob")}
						</td>
						<td className={cn(CELL_NUM, LARGE_ONLY, "text-muted-foreground")}>{formatPercent(person.share, 1)}</td>
					</tr>
				))}
			</DataTable>
		</section>
	);
}

function Who({ person }: { person: LivePerson }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<>
			<Avatar name={person.displayName} url={person.avatarUrl} size={24} seed={person.userId} />
			{person.inGuild ? (
				<span className="min-w-0 truncate" title={person.displayName}>
					{person.displayName}
				</span>
			) : (
				<Badge tone="warning">{t("members.leftServer")}</Badge>
			)}
		</>
	);
}
