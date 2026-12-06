import { type TranscriptSummary } from "@testify/shared";
import { ExternalLink, FileText, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import { useUndo } from "@/app/undo";
import { Field, FIELD, Refusal } from "@/components/form";
import { Button, Card, CARD_HEADING, DividedList, EmptyState, Pager, Skeleton } from "@/components/primitives";
import { useLacks } from "@/features/guild-overview/useLacks";
import { useDeleteTranscript, useTranscripts } from "@/features/tickets/useTickets";
import { useDebounced } from "@/hooks/useDebounced";
import { shortDate, dateAndTime } from "@/lib/datetime";
import { currentData } from "@/lib/queries";

/** The page lives outside the dashboard, behind its own live check, so the link opens it in a tab of its own. */
export function transcriptHref(id: string): string {
	return `/t/r/${id}`;
}

export function TranscriptsCard({ guildId }: { guildId: string }): React.JSX.Element {
	const { t } = useTranslation();
	const [query, setQuery] = useState("");
	const [page, setPage] = useState(1);
	const search = useDebounced(query.trim());
	const list = useTranscripts(guildId, search, page);
	const results = currentData(list);
	const remove = useDeleteTranscript(guildId);
	const undo = useUndo();
	const mayDelete = !useLacks(guildId)("ManageGuild");

	const shown = results?.transcripts.filter((row) => !undo.isHidden(`transcript:${row.id}`)) ?? [];

	return (
		<section aria-labelledby="transcripts-heading">
			<Card className="flex flex-col gap-4">
				<div>
					<h2 id="transcripts-heading" className={CARD_HEADING}>
						{t("tickets.listTitle")}
					</h2>
					<p className="text-muted-foreground text-sm">{t("tickets.listBody")}</p>
				</div>

				<Field label={t("tickets.listSearch")} htmlFor="transcripts-search">
					<input
						id="transcripts-search"
						type="search"
						className={FIELD}
						value={query}
						maxLength={100}
						autoComplete="off"
						onChange={(event) => {
							setQuery(event.target.value);
							setPage(1);
						}}
					/>
				</Field>

				{list.isError ? (
					<ErrorState as="h2" error={list.error} onRetry={() => void list.refetch()} />
				) : results === undefined ? (
					<Skeleton className="h-32 w-full" />
				) : shown.length === 0 ? (
					<EmptyState
						icon={<FileText size={28} />}
						title={search === "" ? t("tickets.noTranscripts") : t("tickets.noTranscriptMatches")}
						body={search === "" ? t("tickets.noTranscriptsBody") : t("tickets.noTranscriptMatchesBody")}
					/>
				) : (
					<DividedList>
						{shown.map((row) => (
							<TranscriptRow
								key={row.id}
								row={row}
								mayDelete={mayDelete}
								onDelete={() => {
									undo.schedule({
										key: `transcript:${row.id}`,
										label: t("undo.transcript", { id: row.ticketId }),
										commit: () => remove.mutateAsync(row.id),
									});
								}}
							/>
						))}
					</DividedList>
				)}

				{results !== undefined && <Pager page={results.page} pages={results.pages} onChange={setPage} />}
				<Refusal error={remove.error} />
			</Card>
		</section>
	);
}

function TranscriptRow({
	row,
	mayDelete,
	onDelete,
}: {
	row: TranscriptSummary;
	mayDelete: boolean;
	onDelete: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
			<div className="flex min-w-0 flex-col gap-1">
				<span className="text-sm font-medium">{t("tickets.transcriptRow", { id: row.ticketId })}</span>
				<p className="text-muted-foreground text-xs wrap-anywhere">
					{t("tickets.transcriptWho", {
						owner: row.ownerName,
						closer: row.closedByName,
						when: dateAndTime(row.closedAt),
					})}
				</p>
				<p className="text-muted-foreground text-xs">{t("tickets.keptUntil", { when: shortDate(row.expiresAt) })}</p>
			</div>
			<div className="flex flex-wrap gap-2">
				<a
					href={transcriptHref(row.id)}
					target="_blank"
					rel="noopener noreferrer"
					aria-label={t("tickets.openTranscript", { id: row.ticketId })}
					className="border-border hover:bg-muted rounded-field inline-flex items-center gap-2 border px-3 py-1.5 text-sm font-medium transition-colors duration-150"
				>
					<ExternalLink size={16} aria-hidden="true" /> {t("tickets.open")}
				</a>
				{mayDelete && (
					<Button variant="ghost" aria-label={t("tickets.deleteTranscript", { id: row.ticketId })} onClick={onDelete}>
						<Trash2 size={16} aria-hidden="true" /> {t("tickets.delete")}
					</Button>
				)}
			</div>
		</li>
	);
}
