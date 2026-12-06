import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { AntiNukePage } from "@/features/anti-nuke/AntiNukePage";
import { expectNoViolations } from "@/test/axe";
import { antiNukeHealth, antiNukeOverview } from "@/test/fixtures/moderation";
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

	/** An undo makes channels and lifts bans, so it is shown in full before the press that does it. */
	it("lists recent attacks and undoes one only after showing what it would and would not do", async () => {
		const user = userEvent.setup();
		let undone = false;
		server.use(
			http.post("/api/guilds/:guildId/anti-nuke/incidents/:incidentId/undo", () => {
				undone = true;
				return HttpResponse.json({ accepted: true }, { status: 202 });
			}),
		);
		const { container } = renderPage();

		expect(await screen.findByText("By rogue")).toBeInTheDocument();
		expect(screen.getByText(/Bans: 5/)).toBeInTheDocument();
		expect(screen.getByText("Contained")).toBeInTheDocument();

		await user.click(screen.getByRole("button", { name: "Undo…" }));
		expect(await screen.findByText("Unban members: 5")).toBeInTheDocument();
		expect(screen.getByText("Make these channels again: general")).toBeInTheDocument();
		expect(screen.getByText(/gone for good/)).toBeInTheDocument();
		expect(undone).toBe(false);
		await expectNoViolations(container);

		await user.click(screen.getByRole("button", { name: "Undo now" }));
		expect(await screen.findByText(/posted where the alert went/)).toBeInTheDocument();
		expect(undone).toBe(true);
	});

	it("switches automatic undo", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		renderPage();

		await user.click(await screen.findByRole("switch", { name: /undo automatically/i }));
		await waitFor(() => {
			expect(captured.body).toEqual({ autoUndo: true });
		});
	});

	it("shows a raised alarm and stands it down", async () => {
		const user = userEvent.setup();
		let ended = false;
		server.use(
			http.get("/api/guilds/:guildId/anti-nuke", () =>
				HttpResponse.json({ ...antiNukeOverview, alarmUntil: ended ? null : "2026-12-06T13:00:00.000Z" }),
			),
			http.post("/api/guilds/:guildId/anti-nuke/alarm/end", () => {
				ended = true;
				return HttpResponse.json(antiNukeOverview);
			}),
		);
		renderPage();

		expect(await screen.findByText(/server-wide alarm raised until/i)).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Stand the alarm down" }));
		await waitFor(() => {
			expect(screen.queryByText(/server-wide alarm raised until/i)).not.toBeInTheDocument();
		});
		expect(ended).toBe(true);
	});

	it("shows the health check in words, naming roles and the commands staff cannot see", async () => {
		const user = userEvent.setup();
		let asked = 0;
		server.use(
			http.get("/api/guilds/:guildId/anti-nuke/health", () => {
				asked += 1;
				return HttpResponse.json(antiNukeHealth);
			}),
		);
		renderPage();

		expect(await screen.findByText(/something here stops anti-nuke working/i)).toBeInTheDocument();
		expect(screen.getByText(/these roles sit at or above the bot’s.*admin/i)).toBeInTheDocument();
		expect(screen.getByText(/booster cannot see \/ban, \/kick/i)).toBeInTheDocument();
		expect(screen.getAllByText("Needs fixing:")).toHaveLength(1);

		await user.click(screen.getByRole("button", { name: "Check again" }));
		await waitFor(() => {
			expect(asked).toBe(2);
		});
	});

	it("says when the health check could not be read", async () => {
		server.use(http.get("/api/guilds/:guildId/anti-nuke/health", () => HttpResponse.json({}, { status: 500 })));
		renderPage();

		expect(await screen.findByText("The health check could not be read.")).toBeInTheDocument();
	});
});
