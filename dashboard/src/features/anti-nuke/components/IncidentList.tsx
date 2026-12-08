import { ANTI_NUKE_LIMITS, type AntiNukeIncident, planIsEmpty } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Refusal } from "@/components/form";
import { Badge, Button, Card, Skeleton } from "@/components/primitives";
import { incidentCounts, incidentStatus, lostItems, planItems, undoable } from "@/features/anti-nuke/antiNuke.utils";
import { useUndoIncident, useUndoPreview } from "@/features/anti-nuke/useAntiNuke";
import { dateAndTime } from "@/lib/datetime";

function UndoPreview({ guildId, incident }: { guildId: string; incident: AntiNukeIncident }): React.JSX.Element {
	const { t } = useTranslation();
	const preview = useUndoPreview(guildId, incident.id, true);
	const undo = useUndoIncident(guildId);

	if (preview.isError) return <Refusal error={preview.error} />;
	if (preview.isPending) return <Skeleton className="h-24 w-full" />;
	if (undo.isSuccess) return <p className="text-sm">{t("antiNuke.undoStarted")}</p>;

	const plan = preview.data.plan;
	const doing = planItems(plan, t);
	const lost = lostItems(plan, t);
	return (
		<div className="flex flex-col gap-3 text-sm">
			<div>
				<h3 className="font-medium">{t("antiNuke.planTitle")}</h3>
				{doing.length === 0 ? (
					<p className="text-muted-foreground">{t("antiNuke.planNothing")}</p>
				) : (
					<ul className="list-disc pl-5">
						{doing.map((line) => (
							<li key={line}>{line}</li>
						))}
					</ul>
				)}
			</div>
			{lost.length > 0 && (
				<div>
					<h3 className="font-medium">{t("antiNuke.lostTitle")}</h3>
					<ul className="list-disc pl-5 text-muted-foreground">
						{lost.map((line) => (
							<li key={line}>{line}</li>
						))}
					</ul>
				</div>
			)}
			{preview.data.undoable && !planIsEmpty(plan) && (
				<div>
					<Button
						variant="destructive"
						disabled={undo.isPending}
						onClick={() => {
							undo.mutate(incident.id);
						}}
					>
						{t("antiNuke.undoNow")}
					</Button>
				</div>
			)}
			<Refusal error={undo.error} />
		</div>
	);
}

export function IncidentList({
	guildId,
	incidents,
	mayUndo,
}: {
	guildId: string;
	incidents: AntiNukeIncident[];
	mayUndo: boolean;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [opened, setOpened] = useState<string | null>(null);

	return (
		<Card>
			<div className="flex flex-col gap-4">
				<div>
					<h2 className="text-base font-semibold">{t("antiNuke.incidents")}</h2>
					<p className="text-sm text-muted-foreground">
						{t("antiNuke.incidentsBody", { days: ANTI_NUKE_LIMITS.incidentDays })}
					</p>
				</div>
				{incidents.length === 0 ? (
					<p className="text-sm text-muted-foreground">{t("antiNuke.incidentsEmpty")}</p>
				) : (
					<ul className="flex flex-col divide-y divide-border">
						{incidents.map((incident) => (
							<li key={incident.id} className="flex min-w-0 flex-col gap-2 py-3">
								<div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
									<div className="min-w-0">
										<p className="font-medium wrap-anywhere">{t("antiNuke.byWhom", { name: incident.executorName })}</p>
										<p className="text-sm text-muted-foreground">
											{dateAndTime(incident.at)} · {incidentCounts(incident, t).join(t("common.listSeparator"))}
										</p>
									</div>
									<div className="flex items-center gap-2">
										<Badge tone={incident.status === "undone" ? "success" : "warning"}>
											{incidentStatus(incident, t)}
										</Badge>
										{mayUndo && undoable(incident) && opened !== incident.id && (
											<Button
												variant="secondary"
												onClick={() => {
													setOpened(incident.id);
												}}
											>
												{t("antiNuke.undo")}
											</Button>
										)}
									</div>
								</div>
								{opened === incident.id && <UndoPreview guildId={guildId} incident={incident} />}
							</li>
						))}
					</ul>
				)}
			</div>
		</Card>
	);
}
