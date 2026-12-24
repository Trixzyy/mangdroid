import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { ReviewInboxPage } from "@/features/applications/ReviewInboxPage";
import { ReviewServersPage } from "@/features/applications/ReviewServersPage";
import { expectNoViolations } from "@/test/axe";
import { reviewableServers, reviewInbox } from "@/test/fixtures/applications";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";
const OTHER = "900000000000000099";

const two = [...reviewableServers, { id: OTHER, name: "Second home", iconUrl: null, waiting: 0 }];

function renderInbox(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<ReviewInboxPage />, {
		route: `/applications/${GUILD}`,
		path: "/applications/:guildId",
	});
}

describe("the applications to review", () => {
	it("lists the servers the reader reviews for, with what waits, when there is a choice", async () => {
		server.use(http.get("/api/applications", () => HttpResponse.json(two)));
		const { container } = renderWithProviders(<ReviewServersPage />, { route: "/applications", path: "/applications" });

		expect(await screen.findByRole("link", { name: /Testify HQ/ })).toHaveAttribute("href", `/applications/${GUILD}`);
		expect(screen.getByText("2 waiting")).toBeInTheDocument();
		await expectNoViolations(container);
	});

	it("skips the choice of server when there is only one", async () => {
		renderWithProviders(<ReviewServersPage />, { route: "/applications", path: "/applications" });

		await waitFor(() => {
			expect(screen.queryByRole("heading", { name: "Applications to review" })).toBeNull();
		});
		expect(screen.queryByRole("link", { name: /Testify HQ/ })).toBeNull();
	});

	it("shows the three figures that ask for something, and marks what still needs the reader's vote", async () => {
		const { container } = renderInbox();

		expect(await screen.findByRole("link", { name: /hopeful.*Needs your vote/ })).toHaveAttribute(
			"href",
			`/applications/${GUILD}/${"a".repeat(24)}`,
		);
		expect(screen.getByText("Need your vote")).toBeInTheDocument();
		expect(
			screen.getByText("5 applications so far: 2 accepted, 1 rejected. A decision takes about 30 hours."),
		).toBeInTheDocument();
		await expectNoViolations(container);
	});

	it("leads back to the list of servers only when there is more than one", async () => {
		const { unmount } = renderInbox();
		await screen.findByRole("link", { name: /hopeful/ });
		expect(screen.queryByRole("link", { name: "Your servers with applications" })).toBeNull();
		unmount();

		server.use(http.get("/api/applications", () => HttpResponse.json(two)));
		renderInbox();
		expect(await screen.findByRole("link", { name: "Your servers with applications" })).toBeInTheDocument();
	});

	/** Only managers may open the settings, so staff are never led to a page that refuses them. */
	it("offers no way to the form for somebody who does not manage the server", async () => {
		server.use(
			http.get("/api/auth/me", () =>
				HttpResponse.json({ user: { id: "1", username: "mod", avatarUrl: null }, guilds: [], isOwner: false }),
			),
		);
		renderInbox();

		await screen.findByRole("link", { name: /hopeful/ });
		expect(screen.queryByRole("link", { name: "Set up the form" })).toBeNull();
	});

	/** A reviewer who loses the level loses the list on the next refresh, not on the next visit. */
	it("takes the list away once a refresh is refused, and keeps it through a dropped connection", async () => {
		const { client } = renderInbox();
		await screen.findByRole("link", { name: /hopeful/ });

		server.use(http.get("/api/applications/:guildId", () => HttpResponse.json({}, { status: 500 })));
		await client.refetchQueries({ queryKey: ["review", GUILD] });
		expect(await screen.findByText(/could not refresh/)).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /hopeful/ })).toBeInTheDocument();

		server.use(
			http.get("/api/applications/:guildId", () =>
				HttpResponse.json({ error: { code: "not_reviewer", message: "No." } }, { status: 404 }),
			),
		);
		await client.refetchQueries({ queryKey: ["review", GUILD] });
		expect(await screen.findByText("You do not review applications here")).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: /hopeful/ })).toBeNull();
	});

	it("says when nobody is waiting rather than that a filter found nothing", async () => {
		server.use(
			http.get("/api/applications/:guildId", () =>
				HttpResponse.json({ ...reviewInbox, applications: { items: [], total: 0, page: 1, perPage: 25 } }),
			),
		);
		renderInbox();

		expect(await screen.findByText("Nobody is waiting")).toBeInTheDocument();
	});
});
