import { type Answers, type ApplicantQuestion, EMPTY_WEEK, type OwnApplication } from "@testify/shared";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ApplyPage } from "@/features/applications/ApplyPage";
import { expectNoViolations } from "@/test/axe";
import { applyForm, savedDraft } from "@/test/fixtures/applications";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<ApplyPage />, { route: `/apply/${GUILD}`, path: "/apply/:guildId" });
}

describe("the apply page", () => {
	/** A required answer left out is named beside its question before anything is sent. */
	it("checks each answer on the way, then sends the answers, the zone and the age statement", async () => {
		const sent: unknown[] = [];
		server.use(
			http.put("/api/apply/:guildId/draft", () => HttpResponse.json({ ...applyForm, current: null })),
			http.post("/api/apply/:guildId/submit", async ({ request }) => {
				sent.push(await request.json());
				return HttpResponse.json({});
			}),
		);
		renderPage();

		await userEvent.click(await screen.findByRole("button", { name: /Next/ }));
		expect(await screen.findAllByText("Answer this question.")).not.toHaveLength(0);

		await userEvent.type(screen.getByLabelText(/Why do you want to join/), "I want to help keep things calm.");
		await userEvent.click(screen.getByRole("radio", { name: "Delete it at once and tell senior staff" }));
		await userEvent.click(screen.getByRole("checkbox", { name: /read the server’s rules/ }));
		await userEvent.click(screen.getByRole("button", { name: /Next/ }));

		await screen.findByText(/Read your answers through/);
		await userEvent.click(screen.getByRole("checkbox", { name: "I am 16 or older." }));
		await userEvent.click(screen.getByRole("button", { name: /Send application/ }));

		await waitFor(() => {
			expect(sent).toHaveLength(1);
		});
		expect(sent[0]).toMatchObject({
			answers: {
				why: { text: "I want to help keep things calm." },
				doxx: { choices: ["delete"] },
				rules: { checked: true },
			},
			ageConfirmed: true,
			version: applyForm.version,
		});
	});

	it("says up front how long the form is and that the draft is kept", async () => {
		renderPage();

		expect(await screen.findByText(/^4 questions, about 5 minutes\./)).toHaveTextContent("kept for 14 days");
	});

	/** A refused answer three steps back was named nowhere on the page the reader was on. */
	it("takes the reader to the answer the server refused", async () => {
		const draft = savedDraft({
			answers: { why: { text: "I want to help out." }, doxx: { choices: ["delete"] }, rules: { checked: true } },
			ageConfirmed: true,
		});
		server.use(
			http.get("/api/apply/:guildId", () => HttpResponse.json({ ...applyForm, current: draft })),
			http.post("/api/apply/:guildId/submit", () =>
				HttpResponse.json(
					{
						error: {
							code: "answers",
							message: "Some answers need another look.",
							issues: [{ path: "why", message: "too_short:40" }],
						},
					},
					{ status: 400 },
				),
			),
		);
		renderPage();

		await userEvent.click(await screen.findByRole("button", { name: /Next/ }));
		await userEvent.click(await screen.findByRole("button", { name: /Send application/ }));

		expect(await screen.findByText("Write at least 40 characters.")).toBeInTheDocument();
		expect(screen.getByLabelText(/Why do you want to join/)).toHaveFocus();
	});

	describe("the week somebody is around", () => {
		const cell = (name: RegExp): HTMLElement => screen.getByRole("button", { name });

		it("takes a tap for each part of a day and says what it adds up to", async () => {
			const saved: Answers[] = [];
			server.use(
				http.put("/api/apply/:guildId/draft", async ({ request }) => {
					saved.push(((await request.json()) as { answers: Answers }).answers);
					return HttpResponse.json(savedDraft());
				}),
			);
			renderPage();

			await userEvent.click(await screen.findByRole("button", { name: "Weekday evenings" }));
			await userEvent.click(cell(/^Friday, Late night/));

			expect(cell(/^Monday, Evening/)).toHaveAttribute("aria-pressed", "true");
			expect(screen.getByText("About 29 hours a week, mostly evenings")).toBeInTheDocument();
			const evening = [{ start: "17:00", end: "22:00" }];
			await waitFor(
				() => {
					expect(saved.at(-1)).toEqual({
						available: {
							availability: {
								...EMPTY_WEEK,
								mon: evening,
								tue: evening,
								wed: evening,
								thu: evening,
								fri: [{ start: "17:00", end: "02:00" }],
							},
						},
					});
				},
				{ timeout: 4_000 },
			);
		});

		it("is one stop for the keyboard, with the arrows moving between days and parts", async () => {
			renderPage();
			await screen.findByRole("button", { name: /^Monday, Morning/ });

			cell(/^Monday, Morning/).focus();
			await userEvent.keyboard("{ArrowDown}{ArrowRight} ");

			expect(cell(/^Tuesday, Afternoon/)).toHaveFocus();
			expect(cell(/^Tuesday, Afternoon/)).toHaveAttribute("aria-pressed", "true");
			expect(
				screen
					.getAllByRole("button")
					.filter(
						(button) =>
							/, (Morning|Afternoon|Evening|Late night),/.test(button.getAttribute("aria-label") ?? "") &&
							button.tabIndex === 0,
					),
			).toHaveLength(1);
		});

		it("opens on exact times when the week holds some the grid cannot say", async () => {
			const draft = savedDraft({
				answers: { available: { availability: { ...EMPTY_WEEK, mon: [{ start: "18:30", end: "20:15" }] } } },
			});
			server.use(http.get("/api/apply/:guildId", () => HttpResponse.json({ ...applyForm, current: draft })));
			renderPage();

			expect(await screen.findByLabelText("Monday, time 1 starts")).toHaveValue("18:30");
			await userEvent.click(screen.getByRole("button", { name: "Use the simple grid" }));
			expect(cell(/^Monday, Evening/)).toHaveAttribute("aria-pressed", "mixed");
		});

		it("guesses the time zone and lets it be changed", async () => {
			renderPage();

			await userEvent.click(await screen.findByRole("button", { name: "Change" }));
			await userEvent.selectOptions(screen.getByLabelText(/Time zone/), "Asia/Tokyo");
			expect(screen.getByText(/Times are in Tokyo time/)).toBeInTheDocument();
		});
	});

	/** Somebody who does not meet a rule sees which one, and no form to fill in. */
	it("shows the rules not met instead of the form", async () => {
		server.use(
			http.get("/api/apply/:guildId", () =>
				HttpResponse.json({
					...applyForm,
					eligibility: { eligible: false, checks: [{ kind: "level", state: "fail", need: 10, have: 3 }] },
				}),
			),
		);
		renderPage();

		expect(await screen.findByText(/You cannot apply yet/)).toBeInTheDocument();
		expect(screen.getByText(/Level 10 or higher/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Next/ })).toBeNull();
	});

	describe("saving as it is typed", () => {
		const stored = savedDraft({ timezone: "UTC" });
		const info = { ...applyForm.questions[3], id: "part2", type: "info", title: "Part two" } as ApplicantQuestion;
		const twoSteps = [...applyForm.questions, info, { ...applyForm.questions[0], id: "more", title: "Anything else?" }];

		/** The first save creates the draft's id, which used to rebuild the form: typing, focus and the step were lost. */
		it("keeps the step, the focus and what was typed when the first save lands", async () => {
			const release: (() => void)[] = [];
			server.use(
				http.get("/api/apply/:guildId", () => HttpResponse.json({ ...applyForm, questions: twoSteps })),
				http.put("/api/apply/:guildId/draft", async ({ request }) => {
					const body = (await request.json()) as { answers: Answers };
					await new Promise<void>((resolve) => release.push(resolve));
					return HttpResponse.json({ ...stored, answers: body.answers });
				}),
			);
			renderPage();

			await userEvent.type(await screen.findByLabelText(/Why do you want to join/), "I want to help out.");
			await userEvent.click(screen.getByRole("radio", { name: "Delete it at once and tell senior staff" }));
			await userEvent.click(screen.getByRole("checkbox", { name: /read the server’s rules/ }));
			await userEvent.click(screen.getByRole("button", { name: /Next/ }));
			const more = await screen.findByLabelText(/Anything else/);
			await userEvent.type(more, "Before");
			await waitFor(
				() => {
					expect(release).toHaveLength(1);
				},
				{ timeout: 4_000 },
			);
			await userEvent.type(more, " and during");
			release[0]?.();
			await waitFor(
				() => {
					expect(release).toHaveLength(2);
				},
				{ timeout: 4_000 },
			);
			release[1]?.();
			await screen.findByText("Saved");

			expect(screen.getByLabelText(/Anything else/)).toHaveValue("Before and during");
			expect(screen.getByLabelText(/Anything else/)).toHaveFocus();
		});

		/** A refused save said nothing at all, so an applicant went on typing into a draft that no longer saved. */
		it("says why a draft was not saved, and saves it when asked again", async () => {
			let refuse = true;
			server.use(
				http.put("/api/apply/:guildId/draft", () =>
					refuse
						? HttpResponse.json(
								{ error: { code: "rate_limited", message: "You are doing that too quickly." } },
								{ status: 429 },
							)
						: HttpResponse.json(stored),
				),
			);
			renderPage();

			await userEvent.type(await screen.findByLabelText(/Why do you want to join/), "Hello");
			expect(
				await screen.findByText(/not saved.*You are doing that too quickly\./i, {}, { timeout: 4_000 }),
			).toBeInTheDocument();

			refuse = false;
			await userEvent.click(screen.getByRole("button", { name: "Try again" }));
			expect(await screen.findByText("Saved")).toBeInTheDocument();
			expect(screen.queryByText(/not saved/i)).toBeNull();
		});

		/** Clearing a time box used to fail the whole save, with nothing on the page to say which answer it was. */
		it("goes on saving with a time cleared, and names the question on the way out", async () => {
			const saved: Answers[] = [];
			server.use(
				http.put("/api/apply/:guildId/draft", async ({ request }) => {
					const body = (await request.json()) as { answers: Answers };
					saved.push(body.answers);
					return HttpResponse.json(stored);
				}),
			);
			renderPage();

			await userEvent.click(await screen.findByRole("button", { name: "Set exact times" }));
			await userEvent.click(screen.getByRole("button", { name: "Add a time on Monday" }));
			await userEvent.clear(screen.getByLabelText("Monday, time 1 ends"));
			await waitFor(
				() => {
					expect(saved.at(-1)).toMatchObject({ available: { availability: { mon: [] } } });
				},
				{ timeout: 4_000 },
			);

			await userEvent.click(screen.getByRole("button", { name: /Next/ }));
			expect(screen.getByText("Fill in both ends of each time, or remove it.")).toBeInTheDocument();
		});

		/** The state used to be blank until the first save, so nobody could tell whether anything was being kept. */
		it("says where the draft stands from the first moment", async () => {
			renderPage();

			expect(await screen.findByText("Saves as you go")).toBeInTheDocument();
			await userEvent.type(screen.getByLabelText(/Why do you want to join/), "Hello");
			expect(screen.getByText("Saving…")).toBeInTheDocument();
			expect(await screen.findByText("Saved", {}, { timeout: 4_000 })).toBeInTheDocument();
		});

		/** The pause before a save lost whatever was typed just before somebody left. */
		it("saves the last words when the page is left inside the pause", async () => {
			const saved: Answers[] = [];
			server.use(
				http.put("/api/apply/:guildId/draft", async ({ request }) => {
					saved.push(((await request.json()) as { answers: Answers }).answers);
					return HttpResponse.json(stored);
				}),
			);
			const { unmount } = renderPage();

			await userEvent.type(await screen.findByLabelText(/Why do you want to join/), "Bye");
			unmount();

			await waitFor(() => {
				expect(saved).toEqual([{ why: { text: "Bye" } }]);
			});
		});

		it("starts afresh once the draft is deleted", async () => {
			let kept: OwnApplication | null = { ...stored, answers: { why: { text: "Old words" } } };
			server.use(
				http.get("/api/apply/:guildId", () => HttpResponse.json({ ...applyForm, current: kept })),
				http.post("/api/apply/:guildId/withdraw", () => {
					kept = null;
					return new HttpResponse(null, { status: 204 });
				}),
			);
			renderPage();

			expect(await screen.findByLabelText(/Why do you want to join/)).toHaveValue("Old words");
			await userEvent.click(screen.getByRole("button", { name: "Delete draft" }));
			await userEvent.click(screen.getByRole("button", { name: "Yes, delete it" }));
			await waitFor(() => {
				expect(screen.getByLabelText(/Why do you want to join/)).toHaveValue("");
			});
		});
	});

	it("has no automatically detectable violations", async () => {
		const { container } = renderPage();
		await screen.findByRole("button", { name: /Next/ });

		await expectNoViolations(container);
	});
});
