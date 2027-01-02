import { type LiveEconomy } from "@testify/shared";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { LiveEconomyPage } from "@/features/live-economy/LiveEconomyPage";
import { expectNoViolations } from "@/test/axe";
import { liveEconomyOver } from "@/test/fixtures/economy";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function answer(over: Partial<LiveEconomy>): void {
	server.use(
		http.get(`/api/guilds/${GUILD}/live-economy`, () => HttpResponse.json({ ...liveEconomyOver("week"), ...over })),
	);
}

const renderPage = (): ReturnType<typeof renderWithProviders> =>
	renderWithProviders(<LiveEconomyPage />, {
		route: `/guilds/${GUILD}/live-economy`,
		path: "/guilds/:guildId/live-economy",
	});

const section = async (name: string) => within(await screen.findByRole("region", { name }));

describe("the live economy page", () => {
	it("leads with what is in wallets and banks now, and says when the economy started again", async () => {
		renderPage();

		expect(await screen.findByText(/144,815 mesos are in the wallets and banks of 7 members/)).toBeVisible();
		expect(screen.getByText(/started again on 20 Dec 2026/)).toBeVisible();
	});

	it("lists everybody with their money and job, and nobody's name once they have left", async () => {
		renderPage();

		const people = await section("Everyone’s money");
		const row = people.getByRole("rowheader", { name: /Saffron/ }).closest("tr");
		expect(row).toHaveTextContent("Wallet: 2,4002,40041,30068,700Programmer");
		expect(people.queryByText("Fennel")).toBeNull();
		expect(people.getByText("Left the server")).toBeVisible();
	});

	it("counts members without a job beside the jobs", async () => {
		renderPage();

		const kinds = await section("What members have");
		expect(kinds.getByText("None").closest("li")).toHaveTextContent("2");
		expect(kinds.getByText("Delivery Driver").closest("li")).toHaveTextContent("1");
	});

	it("asks for the period picked, and says a step nobody counted is not counted rather than zero", async () => {
		renderPage();

		const growth = await section("How it is growing");
		expect(growth.getAllByText(/: not counted/)).toHaveLength(1);
		expect(growth.getAllByRole("listitem")).toHaveLength(28);
		await userEvent.click(growth.getByRole("button", { name: "24 hours" }));
		expect(await growth.findAllByRole("listitem")).not.toHaveLength(0);
		await screen.findByText(/^Now: 144,815$/);
		expect((await section("How it is growing")).getAllByRole("listitem")).toHaveLength(24);
	});

	it("says which sources new mesos came from, for the latest day first and added up when asked", async () => {
		renderPage();

		const sources = await section("Where the money comes from");
		const row = (name: string): HTMLElement | null => sources.getByText(name).closest("li");
		expect(sources.getByText("27 Dec 2026")).toBeVisible();
		expect(row("Heists won")).toHaveTextContent("Heists won20%9,320");
		await userEvent.click(sources.getByRole("button", { name: "30 days" }));
		expect(row("Heists won")).toHaveTextContent("Heists won20%54,080");
		expect(sources.getByText(/^20 Dec 2026 also counts what was paid earlier that day/)).toBeVisible();
	});

	it("keeps the sources to itself where they could be one person's", async () => {
		answer({ now: { ...liveEconomyOver("week").now, accounts: 3 } });
		renderPage();

		const sources = await section("Where the money comes from");
		expect(sources.getByText(/once at least five members have an account/)).toBeVisible();
		expect(sources.queryByText("Heists won")).toBeNull();
	});

	it("explains a missing line in a small server, and an economy with no finished day", async () => {
		answer({ growth: [], daily: [], now: { ...liveEconomyOver("week").now, accounts: 3 } });
		renderPage();

		expect(await screen.findByText(/The line is kept once at least five members/)).toBeVisible();
		expect(screen.getByText("No day has finished yet.")).toBeVisible();
	});

	it("explains itself before anybody has an account", async () => {
		answer({ now: { ...liveEconomyOver("week").now, accounts: 0 }, people: [] });
		renderPage();

		expect(await screen.findByRole("heading", { name: "Nobody has an account yet" })).toBeVisible();
		expect(screen.queryByRole("region", { name: "Everyone’s money" })).toBeNull();
	});

	it("has no automatically detectable accessibility violations", async () => {
		const { container } = renderPage();
		await section("Since it started");

		await expectNoViolations(container);
	});
});
