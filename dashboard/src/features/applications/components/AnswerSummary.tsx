import {
	type Answers,
	type ApplicantQuestion,
	type ApplicationQuestion,
	answerable,
	CHOICE_TYPES,
	type CoverHours,
} from "@testify/shared";
import { Check, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AvailabilityView } from "@/features/applications/components/AvailabilityView";

function isStaffQuestion(question: ApplicantQuestion | ApplicationQuestion): question is ApplicationQuestion {
	return "correct" in question;
}

/** Every answer under the question it answers, as written; staff also see the right answers and their guidance. */
export function AnswerSummary({
	questions,
	answers,
	timezone,
	readerZone,
	imageUrl,
	cover = null,
}: {
	questions: readonly (ApplicantQuestion | ApplicationQuestion)[];
	answers: Answers;
	timezone: string;
	readerZone: string;
	imageUrl: (imageId: string) => string;
	/** The hours the team wants covered, for staff alone. */
	cover?: CoverHours | null;
}): React.JSX.Element {
	const { t } = useTranslation();
	const shown = questions.filter(answerable);

	return (
		<ol className="flex flex-col gap-6">
			{shown.map((question, index) => {
				const given = answers[question.id];
				const staff = isStaffQuestion(question) ? question : null;
				return (
					<li key={question.id} className="flex flex-col gap-2">
						<h3 className="text-sm font-semibold wrap-anywhere">
							{t("applications.questionShort", { number: index + 1, title: question.title })}
						</h3>
						{question.imageId !== null && (
							<img
								src={imageUrl(question.imageId)}
								alt={t("applications.scenarioPicture")}
								className="border-border rounded-field max-h-64 w-fit max-w-full border object-contain"
								loading="lazy"
							/>
						)}
						{CHOICE_TYPES.includes(question.type) ? (
							<ul className="flex flex-col gap-1 text-sm">
								{question.options
									.filter(
										(option) =>
											(given?.choices ?? []).includes(option.id) || (staff?.correct.includes(option.id) ?? false),
									)
									.map((option) => {
										const picked = (given?.choices ?? []).includes(option.id);
										const right = staff?.correct.includes(option.id) ?? false;
										return (
											<li key={option.id} className="flex items-start gap-2">
												{staff !== null && staff.type === "knowledge" ? (
													right ? (
														<Check size={15} aria-hidden="true" className="text-success mt-0.5 shrink-0" />
													) : (
														<X size={15} aria-hidden="true" className="text-destructive-text mt-0.5 shrink-0" />
													)
												) : null}
												<span className="wrap-anywhere">
													{option.label}
													{staff !== null && staff.type === "knowledge" && (
														<span className="text-muted-foreground">
															{" "}
															{picked && right
																? t("applications.pickedRight")
																: picked
																	? t("applications.pickedWrong")
																	: t("applications.missedRight")}
														</span>
													)}
												</span>
											</li>
										);
									})}
								{(given?.choices ?? []).length === 0 && (
									<li className="text-muted-foreground">{t("applications.notAnswered")}</li>
								)}
							</ul>
						) : question.type === "checkbox" ? (
							<p className="text-sm">
								{given?.checked === true ? t("applications.confirmed") : t("applications.notAnswered")}
							</p>
						) : question.type === "availability" ? (
							given?.availability === undefined ? (
								<p className="text-muted-foreground text-sm">{t("applications.notAnswered")}</p>
							) : (
								<AvailabilityView week={given.availability} from={timezone} to={readerZone} cover={cover} />
							)
						) : (given?.text ?? "") === "" ? (
							<p className="text-muted-foreground text-sm">{t("applications.notAnswered")}</p>
						) : (
							<p className="bg-muted rounded-field px-3 py-2 text-sm whitespace-pre-line wrap-anywhere">
								{given?.text}
							</p>
						)}
						{staff !== null && (staff.rubric !== "" || staff.expected !== "") && (
							<details className="text-sm">
								<summary className="text-muted-foreground cursor-pointer">{t("applications.guidance")}</summary>
								{staff.rubric !== "" && <p className="mt-2 whitespace-pre-line wrap-anywhere">{staff.rubric}</p>}
								{staff.expected !== "" && (
									<p className="mt-2 whitespace-pre-line wrap-anywhere">
										<span className="font-medium">{t("applications.expected")}: </span>
										{staff.expected}
									</p>
								)}
							</details>
						)}
					</li>
				);
			})}
		</ol>
	);
}
