import { type ChannelSummary, type GiveawayRow as Row, type RequirementKind, type RoleSummary } from "@testify/shared";
import { Dices, Pencil, Play, Square, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LeaveGuard } from "@/app/LeaveGuard";
import { Refusal, Warning } from "@/components/form";
import { Badge, Button, CARD_HEADING, cardClass } from "@/components/primitives";
import { GiveawayFields } from "@/features/giveaways/components/GiveawayFields";
import {
	changesOf,
	draftOf,
	editProblem,
	type GiveawayDraft,
	REQUIREMENT_LOOK,
	STATUS_LOOK,
} from "@/features/giveaways/giveaways.utils";
import { type GiveawayAction } from "@/features/giveaways/useGiveaways";
import { channelLabel } from "@/lib/channels";
import { dateAndTime } from "@/lib/datetime";
import { problemText } from "@/lib/problemText";
import { markupWarning } from "@/lib/sanitise";

/** What cannot be taken back once it is pressed, so the row asks first. */
interface Question {
	ask: string;
	yes: string;
	action: GiveawayAction;
}

export function GiveawayRow({
	row,
	channels,
	roles,
	unavailable,
	busy,
	error,
	onAct,
	onDelete,
}: {
	row: Row;
	channels: ChannelSummary[];
	roles: RoleSummary[];
	unavailable: readonly RequirementKind[];
	busy: boolean;
	error: Error | null;
	onAct: (action: GiveawayAction, onSuccess?: () => void) => void;
	onDelete: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [draft, setDraft] = useState<GiveawayDraft | null>(null);
	const [asking, setAsking] = useState<Question | null>(null);
	const { labelKey, tone } = STATUS_LOOK[row.status];
	const waiting = row.status !== "running" && row.status !== "ended";
	/** A new winner gets the prize too, and nothing is taken back from the last one. */
	const withGift = (ask: string): string =>
		row.gift === null ? ask : [ask, t("giveaways.giftKept")].join(t("common.sentenceSeparator"));
	const channel = channelLabel(channels, row.channelId, t, "title");

	return (
		<li className={cardClass("compact", "flex flex-col gap-3")}>
			<div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
				<div className="min-w-0">
					<h3 className={CARD_HEADING}>{row.prize}</h3>
					<p className="text-muted-foreground text-xs">
						{channel} · {t("giveaways.winnerCount", { count: row.winnerCount })}
					</p>
				</div>
				<Badge tone={tone}>{t(labelKey)}</Badge>
			</div>

			{row.description !== "" && draft === null && (
				<p className="text-muted-foreground line-clamp-2 text-sm whitespace-pre-line">{row.description}</p>
			)}
			{row.status === "failed" && <Warning>{t("giveaways.failedBody")}</Warning>}

			{row.status === "draft" && <p className="text-muted-foreground text-sm">{t("giveaways.draftBody")}</p>}

			<Facts row={row} waiting={waiting} />

			{row.canReroll && row.winners.length > 0 && asking === null && (
				<ul className="flex flex-wrap gap-2" aria-label={t("giveaways.replaceWinners")}>
					{row.winners.map((winner) => (
						<li key={winner.id}>
							<Button
								variant="secondary"
								disabled={busy}
								onClick={() => {
									const name = winner.tag ?? winner.id;
									setAsking({
										ask: withGift(t("giveaways.askReplace", { name })),
										yes: t("giveaways.drawAgain"),
										action: { id: row.id, kind: "reroll", winnerId: winner.id },
									});
								}}
							>
								{t("giveaways.replace", { name: winner.tag ?? winner.id })}
							</Button>
						</li>
					))}
				</ul>
			)}

			{draft !== null && row.status !== "ended" && (
				<Editor
					row={row}
					draft={draft}
					channels={channels}
					roles={roles}
					unavailable={unavailable}
					busy={busy}
					onChange={setDraft}
					onSave={(changes) => onAct({ id: row.id, kind: "edit", changes }, () => setDraft(null))}
					onClose={() => setDraft(null)}
				/>
			)}

			{asking !== null && (
				<div role="group" aria-label={asking.ask} className="flex flex-col gap-2">
					<p className="text-sm">{asking.ask}</p>
					<div className="flex flex-wrap gap-2">
						<Button
							variant="destructive"
							disabled={busy}
							onClick={() => {
								setAsking(null);
								onAct(asking.action);
							}}
						>
							{asking.yes}
						</Button>
						<Button variant="ghost" onClick={() => setAsking(null)}>
							{t("common.cancel")}
						</Button>
					</div>
				</div>
			)}

			{(draft === null || row.status === "ended") && asking === null && (
				<div className="flex flex-wrap gap-2">
					{row.status !== "ended" && (
						<Button variant="secondary" disabled={busy} onClick={() => setDraft(draftOf(row))}>
							<Pencil size={15} aria-hidden="true" />
							{t("giveaways.edit")}
						</Button>
					)}
					{waiting && (
						<Button variant="secondary" disabled={busy} onClick={() => onAct({ id: row.id, kind: "start" })}>
							<Play size={15} aria-hidden="true" />
							{t("giveaways.startNow")}
						</Button>
					)}
					{row.status === "running" && (
						<Button
							variant="secondary"
							disabled={busy}
							onClick={() =>
								setAsking({
									ask: t("giveaways.askEnd"),
									yes: t("giveaways.endAndDraw"),
									action: { id: row.id, kind: "end" },
								})
							}
						>
							<Square size={15} aria-hidden="true" />
							{t("giveaways.endNow")}
						</Button>
					)}
					{row.canReroll && (
						<Button
							variant="secondary"
							disabled={busy}
							onClick={() =>
								setAsking({
									ask: withGift(t("giveaways.askReroll")),
									yes: t("giveaways.drawAgain"),
									action: { id: row.id, kind: "reroll" },
								})
							}
						>
							<Dices size={15} aria-hidden="true" />
							{t("giveaways.reroll")}
						</Button>
					)}
					<Button variant="ghost" disabled={busy} onClick={onDelete}>
						<Trash2 size={16} aria-hidden="true" />
						<span className="sr-only">{t("giveaways.deleteFor", { prize: row.prize })}</span>
					</Button>
				</div>
			)}
			<Refusal error={error} />
		</li>
	);
}

function Facts({ row, waiting }: { row: Row; waiting: boolean }): React.JSX.Element {
	const { t } = useTranslation();
	const ended = row.status === "ended";
	const names = (people: Row["winners"]): string =>
		people.map((person) => person.tag ?? person.id).join(t("common.listSeparator"));
	const facts = [
		...(row.gift === null ? [] : [{ label: t("giveaways.handsOver"), value: row.gift.name }]),
		...(ended || row.status === "draft"
			? []
			: [{ label: t(waiting ? "giveaways.starts" : "giveaways.started"), value: dateAndTime(row.startAt) }]),
		...(row.status === "draft"
			? []
			: [{ label: t(ended ? "giveaways.drew" : "giveaways.draws"), value: dateAndTime(row.endAt) }]),
		...(row.requirements.length === 0
			? []
			: [
					{
						label: t("giveaways.whoCanEnter"),
						value: row.requirements
							.map(({ kind }) => t(REQUIREMENT_LOOK[kind].labelKey))
							.join(t("common.listSeparator")),
					},
				]),
		...(waiting ? [] : [{ label: t("giveaways.entries"), value: t("giveaways.entryCount", { count: row.entries }) }]),
		...(ended
			? [
					{
						label: t("giveaways.winners"),
						value: row.winners.length === 0 ? t("giveaways.nobodyWon") : names(row.winners),
					},
				]
			: []),
		...(row.waiting.length === 0 ? [] : [{ label: t("giveaways.toCollect"), value: names(row.waiting) }]),
	];

	return (
		<dl className="text-muted-foreground flex flex-wrap gap-x-6 gap-y-1 text-xs">
			{facts.map((fact) => (
				<div key={fact.label} className="flex gap-2">
					<dt>{fact.label}</dt>
					<dd className="text-foreground">{fact.value}</dd>
				</div>
			))}
		</dl>
	);
}

function Editor({
	row,
	draft,
	channels,
	roles,
	unavailable,
	busy,
	onChange,
	onSave,
	onClose,
}: {
	row: Row;
	draft: GiveawayDraft;
	channels: ChannelSummary[];
	roles: RoleSummary[];
	unavailable: readonly RequirementKind[];
	busy: boolean;
	onChange: (next: GiveawayDraft) => void;
	onSave: (changes: ReturnType<typeof changesOf>) => void;
	onClose: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const changes = changesOf(row, draft);
	const dirty = Object.keys(changes).length > 0;
	const blocked =
		problemText(editProblem(row, draft, new Date()), t) ??
		markupWarning(draft.prize) ??
		markupWarning(draft.description);

	return (
		<div role="group" aria-label={t("giveaways.editing", { prize: row.prize })} className="flex flex-col gap-3">
			<LeaveGuard when={dirty && !busy} />
			<GiveawayFields
				id={`giveaway-${row.id}`}
				value={draft}
				channels={channels}
				roles={roles}
				unavailable={unavailable}
				takesRequirements={row.takesRequirements}
				running={row.status === "running"}
				onChange={onChange}
			/>
			{blocked !== null && <Warning>{blocked}</Warning>}
			<div className="flex flex-wrap gap-2">
				<Button disabled={busy || blocked !== null || !dirty} onClick={() => onSave(changes)}>
					{t("common.save")}
				</Button>
				<Button variant="ghost" onClick={onClose}>
					{t("common.cancel")}
				</Button>
			</div>
		</div>
	);
}
