import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { CasesPage } from "@/features/cases/CasesPage";
import { expectNoViolations } from "@/test/axe";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<CasesPage />, { route: `/guilds/${GUILD}/cases`, path: "/guilds/:guildId/cases" });
}

describe("the cases page", () => {
	/** A warning from before cases is listed rather than dropped, and says it has no number. */
	it("shows a warning from before cases, unnumbered", async () => {
		renderPage();

		expect(await screen.findByText("Earlier warning")).toBeInTheDocument();
	});

	/** A moderator could not tell a member who never got the message from one who ignored it. */
	it("says why the member was not told, and says nothing for a case from before that was kept", async () => {
		renderPage();

		expect(await screen.findByText(/not told: their DMs are closed to the bot/)).toBeInTheDocument();
		expect(screen.getAllByText(/told by DM|not told/)).toHaveLength(1);
	});

	it("warns when the bot cannot post in the log channel", async () => {
		server.use(
			http.get("/api/guilds/:guildId/cases/settings", () =>
				HttpResponse.json({ logChannelId: "400000000000000001", canSend: false, outside: true, canReadAudit: true }),
			),
		);
		renderPage();

		expect(await screen.findByText(/recorded but not posted/i)).toBeInTheDocument();
	});

	/** A ban made in Discord's own menu must not read as one given through the bot. */
	it("marks a case done in Discord itself", async () => {
		renderPage();

		expect(await screen.findByText("Done in Discord")).toBeInTheDocument();
		expect(screen.getAllByText("Done in Discord")).toHaveLength(1);
	});

	it("turns outside cases off, sending only the switch", async () => {
		let sent: unknown = null;
		server.use(
			http.put("/api/guilds/:guildId/cases/settings", async ({ request }) => {
				sent = await request.json();
				return HttpResponse.json({
					logChannelId: "400000000000000001",
					canSend: true,
					outside: false,
					canReadAudit: true,
				});
			}),
		);
		renderPage();

		await userEvent.click(await screen.findByRole("switch", { name: /Record moderation done in Discord/ }));

		await waitFor(() => {
			expect(sent).toEqual({ outside: false });
		});
	});

	/** Without the audit log the switch says on while nothing can be recorded, so the page says why. */
	it("says the bot needs View Audit Log while the switch is on", async () => {
		server.use(
			http.get("/api/guilds/:guildId/cases/settings", () =>
				HttpResponse.json({ logChannelId: null, canSend: false, outside: true, canReadAudit: false }),
			),
		);
		renderPage();

		expect(await screen.findByText(/needs the View Audit Log permission/)).toBeInTheDocument();
	});

	it("has no automatically detectable accessibility violations", async () => {
		const { container } = renderPage();
		await screen.findByText("Case 2");

		await expectNoViolations(container);
	});
});
