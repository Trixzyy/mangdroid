import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { OwnerPage } from "@/features/owner/OwnerPage";
import { runtimeInfo } from "@/test/fixtures/owner";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

function runtimeWith(overrides: Partial<typeof runtimeInfo>): void {
	server.use(http.get("/api/analytics/runtime", () => HttpResponse.json({ ...runtimeInfo, ...overrides })));
}

describe("the runtime tab's hosting checks", () => {
	it("shows where sign-in comes back to and where the cards' fonts come from, with no warning when both are right", async () => {
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=runtime" });

		expect(await screen.findByText("https://dash.example.com")).toBeInTheDocument();
		expect(screen.getByText("This host’s fonts")).toBeInTheDocument();
		expect(screen.getByText("The bot’s own fonts")).toBeInTheDocument();
		expect(screen.queryByText(/sign-in fails/)).not.toBeInTheDocument();
	});

	/** The address Discord sends a sign-in back to, when only the bot's own machine can open it. */
	it("says what to change when the address only this machine opens", async () => {
		runtimeWith({
			dashboardAddress: { configured: "http://localhost:3000", problems: ["local"], elsewhere: [] },
		});
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=runtime" });

		expect(await screen.findByText(/Only this machine opens this address/)).toBeInTheDocument();
	});

	/** A domain pointed at the bot without DASHBOARD_BASE_URL changed shows up as refused visits there. */
	it("lists the addresses the site refused, how often, and what to change", async () => {
		runtimeWith({
			dashboardAddress: {
				configured: "https://testify.bliphost.app",
				problems: [],
				elsewhere: [{ host: "bot.example.org", count: 12, lastAt: "2026-07-31T12:00:00.000Z" }],
			},
		});
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=runtime" });

		const refused = await screen.findByRole("region", { name: "Asked for at other addresses" });
		expect(within(refused).getByText("bot.example.org")).toBeInTheDocument();
		expect(within(refused).getByText(/12 requests/)).toBeInTheDocument();
		expect(within(refused).getByText(/\/api\/auth\/callback/)).toBeInTheDocument();
	});

	it.each([
		{ emoji: "missing", cjk: "bundled" },
		{ emoji: "system", cjk: "missing" },
	] as const)("warns that cards draw boxes when a kind of character has no font at all (%o)", async (cardFonts) => {
		runtimeWith({ cardFonts });
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=runtime" });

		expect(await screen.findByText("Missing")).toBeInTheDocument();
		expect(screen.getByText(/npm run fonts:fallback/)).toBeInTheDocument();
	});

	it("says nothing about backups on a hosted database", async () => {
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=runtime" });

		expect(await screen.findByText("https://dash.example.com")).toBeInTheDocument();
		expect(screen.queryByText("Last backup")).not.toBeInTheDocument();
	});

	const good = {
		state: "good",
		lastGoodAt: new Date().toISOString(),
		tested: true,
		copiedAway: true,
		problem: null,
	} as const;

	it.each([
		[{ ...good, state: "never", lastGoodAt: null }, /nothing backs it up/],
		[{ ...good, state: "late" }, /more than a day and a half/],
		[{ ...good, state: "failed", problem: "the disk is full" }, /did not finish: the disk is full/],
		[{ ...good, copiedAway: false }, /only kept on the bot’s own machine/],
	] as const)("warns when backups need the owner (%o)", async (backups, warning) => {
		runtimeWith({ backups });
		renderWithProviders(<OwnerPage />, { path: "/owner", route: "/owner?tab=runtime" });

		expect(await screen.findByText(warning)).toBeInTheDocument();
	});
});
