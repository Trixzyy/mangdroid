import { APPLICATION_LIMITS, type ApplicationDetail, isOverride } from "@testify/shared";
import { RefreshCw } from "lucide-react";
import { type SubmitEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { LeaveGuard } from "@/app/LeaveGuard";
import { Field, FIELD, Warning } from "@/components/form";
import { Button, Card, CARD_HEADING, SELECTED } from "@/components/primitives";
import { STATUS_LABEL } from "@/features/applications/applications.utils";
import { type ReviewStep } from "@/features/applications/useApplications";
import { cn } from "@/lib/cn";
import { dateAndTime } from "@/lib/datetime";
import { personName } from "@/lib/people";
import { sanitiseInput } from "@/lib/sanitise";

const DECISIONS = [
	{ value: "accepted", label: "applications.accept" },
	{ value: "rejected", label: "applications.reject" },
] as const;

type Decided = (typeof DECISIONS)[number]["value"];

/** Where the votes stand and what may be done about it: an interview, the decision, or trying the role again. */
export function DecisionCard({
	detail,
	open,
	busy,
	send,
}: {
	detail: ApplicationDetail;
	open: boolean;
	busy: boolean;
	send: (steps: readonly ReviewStep[]) => Promise<boolean>;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [picked, setPicked] = useState<Decided | null>(null);
	const [message, setMessage] = useState("");
	const [explanation, setExplanation] = useState("");
	const [invitation, setInvitation] = useState("");
	const { tally, decision, you } = detail;

	const status = picked ?? tally.leaning;
	const override = status !== null && isOverride(status, tally);
	const cleanedMessage = sanitiseInput(message).trim();
	const cleanedExplanation = sanitiseInput(explanation).trim();
	const cleanedInvitation = sanitiseInput(invitation).trim();
	const ready =
		status !== null && (status === "accepted" || cleanedMessage !== "") && (!override || cleanedExplanation !== "");
	const mayAsk = open && detail.status !== "interview" && you.can.interview;
	const mayDecide = open && you.can.decide;
	const unsent =
		(mayDecide && (cleanedMessage !== "" || cleanedExplanation !== "")) || (mayAsk && cleanedInvitation !== "");

	return (
		<section aria-labelledby="app-decision">
			<LeaveGuard when={unsent} />
			<Card className="flex flex-col gap-4">
				<h2 id="app-decision" className={CARD_HEADING}>
					{t("applications.decision")}
				</h2>

				<p className="text-sm">
					{t("applications.tally", {
						approve: tally.approve,
						reject: tally.reject,
						interview: tally.interview,
						abstain: tally.abstain,
					})}{" "}
					{open &&
						(tally.quorum
							? tally.leaning === null
								? t("applications.leaningNone")
								: t("applications.leaning", { status: t(STATUS_LABEL[tally.leaning]) })
							: t("applications.quorumMissing", { count: detail.voting.minReviewers - tally.reviewers }))}
				</p>

				{decision !== null && (
					<p className="text-sm font-medium">
						{decision.byName === null
							? t("applications.decidedBySystem", {
									status: t(STATUS_LABEL[decision.status]),
									when: dateAndTime(decision.at),
								})
							: t("applications.decidedBy", {
									status: t(STATUS_LABEL[decision.status]),
									name: personName(decision.byName, t),
									when: dateAndTime(decision.at),
								})}
					</p>
				)}

				{detail.status === "interview" && you.can.interview && (
					<div>
						<Button
							variant="secondary"
							disabled={busy}
							onClick={() => {
								void send([{ kind: "endInterview" }]);
							}}
						>
							{t("applications.endInterview")}
						</Button>
					</div>
				)}

				{mayAsk && (
					<details>
						<summary className="text-muted-foreground cursor-pointer py-1 text-sm">
							{t("applications.requestInterview")}
						</summary>
						<form
							className="mt-3 flex flex-col gap-3"
							onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
								event.preventDefault();
								void send([{ kind: "interview", message: cleanedInvitation }]).then((sent) => {
									if (sent) setInvitation("");
								});
							}}
						>
							<Field
								label={t("applications.interviewMessage")}
								hint={t("applications.interviewMessageHint")}
								htmlFor="app-interview"
							>
								<textarea
									id="app-interview"
									rows={2}
									value={invitation}
									maxLength={APPLICATION_LIMITS.messageMax}
									onChange={(event) => {
										setInvitation(event.target.value);
									}}
									className={cn(FIELD, "resize-y")}
								/>
							</Field>
							<div>
								<Button type="submit" variant="secondary" disabled={busy}>
									{t("applications.sendInterview")}
								</Button>
							</div>
						</form>
					</details>
				)}

				{mayDecide && (
					<form
						className="flex flex-col gap-3"
						onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
							event.preventDefault();
							if (status === null) return;
							void send([
								{
									kind: "decision",
									body: { status, message: cleanedMessage, override, explanation: override ? cleanedExplanation : "" },
								},
							]).then((sent) => {
								if (!sent) return;
								setMessage("");
								setExplanation("");
							});
						}}
					>
						<div role="group" aria-label={t("applications.decision")} className="grid grid-cols-2 gap-2">
							{DECISIONS.map(({ value, label }) => (
								<button
									key={value}
									type="button"
									aria-pressed={status === value}
									onClick={() => {
										setPicked(value);
									}}
									className={cn(
										"border-border rounded-field min-h-11 border px-3 py-2 text-sm font-medium transition-colors duration-150",
										status === value ? SELECTED : "hover:bg-muted/60",
									)}
								>
									{t(label)}
								</button>
							))}
						</div>
						{status !== null && (
							<>
								<Field
									label={status === "accepted" ? t("applications.messageOptional") : t("applications.rejectReason")}
									hint={status === "accepted" ? t("applications.messageHint") : t("applications.rejectHint")}
									htmlFor="app-decision-message"
								>
									<textarea
										id="app-decision-message"
										rows={3}
										value={message}
										maxLength={APPLICATION_LIMITS.messageMax}
										onChange={(event) => {
											setMessage(event.target.value);
										}}
										className={cn(FIELD, "resize-y")}
									/>
								</Field>
								{override && (
									<>
										<Warning>{t("applications.overrideWarning")}</Warning>
										<Field
											label={t("applications.explanation")}
											hint={t("applications.explanationHint")}
											htmlFor="app-explanation"
										>
											<textarea
												id="app-explanation"
												rows={2}
												value={explanation}
												maxLength={APPLICATION_LIMITS.messageMax}
												onChange={(event) => {
													setExplanation(event.target.value);
												}}
												className={cn(FIELD, "resize-y")}
											/>
										</Field>
									</>
								)}
								<div>
									<Button
										type="submit"
										variant={status === "rejected" ? "destructive" : "primary"}
										disabled={busy || !ready}
									>
										{status === "accepted" ? t("applications.confirmAccept") : t("applications.confirmReject")}
									</Button>
								</div>
							</>
						)}
					</form>
				)}

				{open && !you.can.decide && <p className="text-muted-foreground text-sm">{t("applications.decideLevel")}</p>}

				{/* Somebody else decided while this was being written, so it can still be copied rather than lost. */}
				{!open && you.can.decide && cleanedMessage !== "" && (
					<div className="flex flex-col gap-1 text-sm">
						<p className="text-muted-foreground text-xs">{t("applications.unsentMessage")}</p>
						<blockquote className="border-border border-l-2 pl-3 whitespace-pre-line wrap-anywhere">
							{cleanedMessage}
						</blockquote>
					</div>
				)}

				{detail.role.state === "given" && <p className="text-sm">{t("applications.roleGiven")}</p>}
				{detail.role.state === "failed" && (
					<div className="flex flex-col gap-2">
						<Warning>{t("applications.roleFailed")}</Warning>
						{you.can.decide && (
							<div>
								<Button
									variant="secondary"
									disabled={busy}
									onClick={() => {
										void send([{ kind: "role" }]);
									}}
								>
									<RefreshCw size={15} aria-hidden="true" />
									{t("applications.retryRole")}
								</Button>
							</div>
						)}
					</div>
				)}
			</Card>
		</section>
	);
}
