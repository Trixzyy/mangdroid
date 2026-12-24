import { screen, waitFor, within } from "@testing-library/react";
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

		await screen.findByDisplayValue("Why do you want to join the moderation team?");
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

	it("has no automatically detectable violations on any tab", async () => {
		for (const tab of ["applications", "general", "questions", "eligibility", "review"]) {
			const { container, client, unmount } = renderPage(tab);
			await screen.findByRole("heading", { name: "Moderator applications", level: 1 });
			await waitFor(() => {
				expect(client.isFetching()).toBe(0);
			});

			await expectNoViolations(container);
			unmount();
		}
	});
});
