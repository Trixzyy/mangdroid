import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ApplicationSettingsPage, tabFrom } from "@/features/applications/ApplicationSettingsPage";
import { expectNoViolations } from "@/test/axe";
import { applicationSettings } from "@/test/fixtures/applications";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function renderPage(tab = "general"): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<ApplicationSettingsPage />, {
		route: `/guilds/${GUILD}/applications?tab=${tab}`,
		path: "/guilds/:guildId/applications",
	});
}

describe("the applications settings page", () => {
	it("reads the tab from the address and falls back to the first", () => {
		expect([tabFrom("questions"), tabFrom("nonsense"), tabFrom(null)]).toEqual([
			"questions",
			"applications",
			"applications",
		]);
	});

	/** Reviewing is the everyday job, and setting the form up is done once. */
	it("opens on the applications waiting, and explains itself to somebody who may only set the form up", async () => {
		const { unmount } = renderPage("");
		expect(await screen.findByRole("link", { name: /hopeful/ })).toBeInTheDocument();
		unmount();

		server.use(
			http.get("/api/applications/:guildId", () =>
				HttpResponse.json({ error: { code: "not_reviewer", message: "No." } }, { status: 404 }),
			),
		);
		renderPage("");
		expect(await screen.findByText("You do not review applications here")).toBeInTheDocument();
		expect(screen.getByRole("tab", { name: "The form" })).toBeInTheDocument();
	});

	it("saves the hours that need cover, and clears them as none", async () => {
		let saved = applicationSettings;
		const sent: unknown[] = [];
		server.use(
			http.patch("/api/guilds/:guildId/applications", async ({ request }) => {
				const patch = (await request.json()) as Partial<typeof applicationSettings>;
				sent.push(patch);
				saved = { ...saved, ...patch };
				return HttpResponse.json(saved);
			}),
			http.get("/api/guilds/:guildId/applications", () => HttpResponse.json(saved)),
		);
		renderPage("review");

		const cover = within(await screen.findByRole("region", { name: "Hours that need cover" }));
		expect(cover.getByRole("button", { name: "Save" })).toBeDisabled();
		await userEvent.click(cover.getByRole("button", { name: /Monday, Evening/ }));
		await userEvent.click(cover.getByRole("button", { name: "Save" }));
		await waitFor(() => {
			expect(sent).toHaveLength(1);
		});
		expect(sent[0]).toMatchObject({ cover: { week: { mon: [{ start: "17:00", end: "22:00" }], tue: [] } } });

		await userEvent.click(await cover.findByRole("button", { name: "Clear" }));
		await userEvent.click(cover.getByRole("button", { name: "Save" }));
		await waitFor(() => {
			expect(sent[1]).toEqual({ cover: null });
		});
	});

	it("turns applications off with the switch", async () => {
		const sent: unknown[] = [];
		server.use(
			http.patch("/api/guilds/:guildId/applications", async ({ request }) => {
				sent.push(await request.json());
				return HttpResponse.json({ ...applicationSettings, enabled: false });
			}),
		);
		renderPage();

		await userEvent.click(await screen.findByRole("switch", { name: /Take applications/ }));

		await waitFor(() => {
			expect(sent).toEqual([{ enabled: false }]);
		});
	});

	/** The questions are a draft until Save, and a broken one is named before it can be saved. */
	it("holds question edits until Save and sends the whole list", async () => {
		const sent: unknown[] = [];
		server.use(
			http.put("/api/guilds/:guildId/applications/questions", async ({ request }) => {
				sent.push(await request.json());
				return HttpResponse.json({ version: 4 });
			}),
		);
		renderPage("questions");

		await userEvent.click(await screen.findByRole("button", { name: /Question 4/ }));
		await userEvent.click(screen.getByRole("button", { name: "Remove question 4" }));
		await userEvent.click(screen.getByRole("button", { name: /Save questions/ }));

		await waitFor(() => {
			expect(sent).toHaveLength(1);
		});
		expect((sent[0] as { questions: { id: string }[] }).questions.map((question) => question.id)).toEqual([
			"why",
			"doxx",
			"available",
		]);
	});

	const FIRST = "Why do you want to join the moderation team?";
	const titles = (): string[] =>
		screen
			.getAllByRole("heading", { level: 3 })
			.map((heading) => heading.textContent)
			.filter((text) => /Question \d/.test(text));

	it("moves a question with the arrow keys, keeps hold of it and says where it went", async () => {
		renderPage("questions");
		const handle = await screen.findByRole("button", { name: "Move question 1" });
		handle.focus();
		await userEvent.keyboard("{ArrowUp}");
		expect(titles()[0]).toContain(FIRST);

		await userEvent.keyboard("{ArrowDown}");
		expect(titles()[1]).toContain(FIRST);
		expect(screen.getByRole("button", { name: "Move question 2" })).toHaveFocus();
		expect(screen.getByText("Now question 2 of 4.")).toBeInTheDocument();

		await userEvent.keyboard("{ArrowDown}");
		expect(titles()[2]).toContain(FIRST);
	});

	it("drops a dragged question where the line is, and leaves it alone after Escape", async () => {
		HTMLElement.prototype.setPointerCapture = jest.fn();
		renderPage("questions");
		const handle = await screen.findByRole("button", { name: "Move question 1" });
		const rows = [...(handle.closest("ol")?.children ?? [])];
		rows.forEach((row, index) => {
			row.getBoundingClientRect = () => new DOMRect(0, index * 100, 300, 90);
		});

		fireEvent.pointerDown(handle, { button: 0, clientY: 40 });
		fireEvent.pointerMove(handle, { clientY: 290 });
		fireEvent.keyDown(document, { key: "Escape" });
		fireEvent.pointerUp(handle);
		expect(titles()[0]).toContain(FIRST);

		fireEvent.pointerDown(handle, { button: 0, clientY: 40 });
		fireEvent.pointerMove(handle, { clientY: 290 });
		fireEvent.pointerUp(handle);
		expect(titles()[2]).toContain(FIRST);
	});

	it("starts an empty form from a ready-made set that saves as it is", async () => {
		const sent: { questions: { id: string; correct: string[]; type: string }[] }[] = [];
		server.use(
			http.get("/api/guilds/:guildId/applications", () => HttpResponse.json({ ...applicationSettings, questions: [] })),
			http.put("/api/guilds/:guildId/applications/questions", async ({ request }) => {
				sent.push((await request.json()) as (typeof sent)[number]);
				return HttpResponse.json({ version: 4 });
			}),
		);
		renderPage("questions");

		await userEvent.click(await screen.findByRole("button", { name: "Start with a ready-made set" }));
		expect(screen.queryByText("Needs fixing")).not.toBeInTheDocument();
		expect(screen.queryByText(/This is a long form/)).not.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: /Save questions/ }));

		await waitFor(() => {
			expect(sent).toHaveLength(1);
		});
		const questions = sent[0]?.questions ?? [];
		expect(questions).toHaveLength(8);
		expect(new Set(questions.map(({ id }) => id)).size).toBe(8);
		expect(questions.flatMap(({ correct }) => correct)).toEqual(["b"]);
	});

	it("previews the unsaved form without sending a thing", async () => {
		const sent: string[] = [];
		const note = ({ request }: { request: Request }): void => {
			if (request.method !== "GET") sent.push(request.url);
		};
		server.events.on("request:start", note);
		renderPage("questions");
		await userEvent.click(await screen.findByRole("button", { name: /Question 1/ }));
		const title = screen.getByDisplayValue(FIRST);
		await userEvent.clear(title);
		await userEvent.type(title, "Why us?");

		await userEvent.click(screen.getByRole("button", { name: "Preview" }));
		expect(await screen.findByText(/unsaved changes included/)).toBeInTheDocument();
		expect(await screen.findByText(/Why us\?/)).toBeInTheDocument();
		expect(sent).toEqual([]);
		server.events.removeListener("request:start", note);
	});

	it("warns about a form too long for a phone", async () => {
		const [first] = applicationSettings.questions;
		server.use(
			http.get("/api/guilds/:guildId/applications", () =>
				HttpResponse.json({
					...applicationSettings,
					questions: Array.from({ length: 13 }, (_, index) => ({ ...first, id: `q${String(index)}` })),
				}),
			),
		);
		renderPage("questions");
		expect(await screen.findByText(/This is a long form/)).toBeInTheDocument();
	});

	it("walks a new server through setting up, and stays to say how to tell members", async () => {
		let saved = { ...applicationSettings, enabled: false, reviewChannelId: null as string | null, waiting: 0 };
		server.use(
			http.get("/api/guilds/:guildId/applications", () => HttpResponse.json(saved)),
			http.patch("/api/guilds/:guildId/applications", async ({ request }) => {
				saved = { ...saved, ...((await request.json()) as Partial<typeof saved>) };
				return HttpResponse.json(saved);
			}),
		);
		renderPage("");
		const start = await screen.findByRole("button", { name: "Start taking applications" });
		expect(start).toBeDisabled();
		expect(screen.queryByRole("link", { name: /hopeful/ })).not.toBeInTheDocument();

		const picker = screen.getByRole<HTMLSelectElement>("combobox", { name: /channel/i });
		const option = [...picker.options].find(({ value, disabled }) => value !== "" && !disabled);
		await userEvent.selectOptions(picker, option?.value ?? "");
		await waitFor(() => {
			expect(start).toBeEnabled();
		});
		await userEvent.click(start);

		expect(await screen.findByRole("link", { name: /hopeful/ })).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "Write and post the message" })).toBeInTheDocument();
	});

	it("does not offer to turn on a form with no questions", async () => {
		server.use(
			http.get("/api/guilds/:guildId/applications", () =>
				HttpResponse.json({ ...applicationSettings, enabled: false, questions: [] }),
			),
		);
		renderPage();
		expect(await screen.findByRole("switch", { name: /Take applications/ })).toBeDisabled();
		expect(screen.getByText(/Write the form first/)).toBeInTheDocument();
	});

	it("has no automatically detectable violations on any tab", async () => {
		for (const tab of ["applications", "general", "questions", "eligibility", "review"]) {
			const { container, client, unmount } = renderPage(tab);
			await screen.findByRole("heading", { name: "Moderator applications", level: 1 });
			await waitFor(() => {
				expect(client.isFetching()).toBe(0);
			});

			await expectNoViolations(container);
			if (tab === "questions") {
				await userEvent.click(screen.getByRole("button", { name: /Question 1/ }));
				await expectNoViolations(container);
				await userEvent.click(screen.getByRole("button", { name: "Preview" }));
				await expectNoViolations(container);
			}
			unmount();
		}
	});
});
