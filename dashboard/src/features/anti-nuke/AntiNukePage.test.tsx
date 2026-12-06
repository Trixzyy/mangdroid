import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { AntiNukePage } from "@/features/anti-nuke/AntiNukePage";
import { expectNoViolations } from "@/test/axe";
import { antiNukeOverview } from "@/test/fixtures/moderation";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";
const FRIEND = "100000000000000003";

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<AntiNukePage />, {
		route: `/guilds/${GUILD}/anti-nuke`,
		path: "/guilds/:guildId/anti-nuke",
	});
}

function capturePatch(): { body: unknown } {
	const captured: { body: unknown } = { body: undefined };
	server.use(
		http.patch("/api/guilds/:guildId/anti-nuke", async ({ request }) => {
			captured.body = await request.json();
			return HttpResponse.json(antiNukeOverview);
		}),
	);
	return captured;
}

describe("the anti-nuke page", () => {
	it("shows it watching at Balanced, what Balanced means and who is trusted", async () => {
		const { container } = renderPage();

		expect(await screen.findByRole("switch", { name: /watch for attacks/i })).toBeChecked();
		expect(screen.getByRole("combobox", { name: /^strictness/i })).toHaveValue("balanced");
		expect(screen.getByText(/bans and kicks 5, channel and role deletions 3, webhooks made 3/i)).toBeInTheDocument();
		expect(screen.getByText(FRIEND)).toBeInTheDocument();
		await expectNoViolations(container);
	});

	it("names what the bot is missing", async () => {
		server.use(
			http.get("/api/guilds/:guildId/anti-nuke", () =>
				HttpResponse.json({ ...antiNukeOverview, botMissing: ["ViewAuditLog"] }),
			),
		);
		renderPage();

		expect(await screen.findByText(/the bot needs view audit log/i)).toBeInTheDocument();
	});

	it("changes the strictness", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		renderPage();

		await user.selectOptions(await screen.findByRole("combobox", { name: /^strictness/i }), "strict");

		await waitFor(() => {
			expect(captured.body).toEqual({ tier: "strict" });
		});
	});

	it("trusts somebody by mention, refuses gibberish, and takes them off again", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		renderPage();

		const field = await screen.findByRole("textbox", { name: /trusted people/i });
		await user.type(field, "not an id");
		expect(screen.getByRole("button", { name: "Trust" })).toBeDisabled();

		await user.clear(field);
		await user.type(field, "<@100000000000000004>");
		await user.click(screen.getByRole("button", { name: "Trust" }));
		await waitFor(() => {
			expect(captured.body).toEqual({ trustedUserIds: [FRIEND, "100000000000000004"] });
		});

		const row = screen.getByText(FRIEND).closest("li");
		await user.click(within(row as HTMLElement).getByRole("button", { name: "Remove" }));
		await waitFor(() => {
			expect(captured.body).toEqual({ trustedUserIds: [] });
		});
	});
});
