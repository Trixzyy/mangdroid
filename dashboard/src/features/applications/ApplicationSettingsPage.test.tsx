import { screen, waitFor } from "@testing-library/react";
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
		expect([tabFrom("questions"), tabFrom("nonsense"), tabFrom(null)]).toEqual(["questions", "general", "general"]);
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
		for (const tab of ["general", "questions", "eligibility", "review"]) {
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
