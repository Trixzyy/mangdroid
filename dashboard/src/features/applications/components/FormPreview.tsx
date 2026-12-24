import { type ApplicationQuestion, type DraftBody, forApplicant } from "@testify/shared";
import { Eye } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/primitives";
import { FormSteps } from "@/features/applications/components/FormSteps";
import { managerImageUrl } from "@/features/applications/useApplications";
import { readerTimeZone } from "@/lib/datetime";

const blank = (): DraftBody => ({ answers: {}, timezone: readerTimeZone(), ageConfirmed: false });

/** The form as it is being edited, drawn by the very component an applicant fills in; nothing here is ever sent. */
export function FormPreview({
	guildId,
	questions,
	minAge,
}: {
	guildId: string;
	questions: readonly ApplicationQuestion[];
	minAge: number | null;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [draft, setDraft] = useState(blank);
	const [run, setRun] = useState(0);
	const [finished, setFinished] = useState(false);
	const shown = useMemo(() => forApplicant(questions), [questions]);

	return (
		<div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
			<Card padding="compact">
				<p className="flex items-center gap-2 text-sm font-medium">
					<Eye size={15} aria-hidden="true" className="shrink-0" />
					{t("applications.previewBody")}
				</p>
			</Card>
			{finished && (
				<p role="status" className="text-success text-sm">
					{t("applications.previewSent")}
				</p>
			)}
			<FormSteps
				key={run}
				questions={shown}
				minAge={minAge}
				draft={draft}
				onDraft={(next) => {
					setFinished(false);
					setDraft(next);
				}}
				status={<span className="text-muted-foreground text-xs">{t("applications.previewStatus")}</span>}
				sending={false}
				imageUrl={(imageId) => managerImageUrl(guildId, imageId)}
				onSend={() => {
					setDraft(blank());
					setRun((times) => times + 1);
					setFinished(true);
				}}
			/>
		</div>
	);
}
