import { type MoneyCount, type MoneyDaySummary, type MoneyReport } from "@testify/shared";
import { type BoundFunctions, type queries, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { trendOf, trendPath } from "@/features/money/money.utils";
import { MoneyPage } from "@/features/money/MoneyPage";
import { expectNoViolations } from "@/test/axe";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";
const RealDateTimeFormat = Intl.DateTimeFormat;

// A reader in New York, for whom a UTC midnight is still the day before.
beforeAll(() => {
	jest
		.spyOn(Intl, "DateTimeFormat")
		.mockImplementation(
			(locale, options) => new RealDateTimeFormat(locale, { timeZone: "America/New_York", ...options }),
		);
});
afterAll(() => {
	jest.restoreAllMocks();
});

const NONE = { liquid: 0, held: 0, property: 0 };

function counted(
	day: string,
	since: string | null,
	over: Partial<NonNullable<MoneyCount["comparison"]>> = {},
): MoneyCount {
	return {
		day,
		figures: { liquid: 12_500, held: 300, property: 9000 },
		comparison: since === null ? null : { since, unreconciled: NONE, undelivered: 0, ...over },
	};
}

function dayOf(count: MoneyCount): MoneyDaySummary {
	return {
		day: count.day,
		count,
		flows: {
			liquid: [
				{ source: "shift", kind: "created", amount: 4000 },
				{ source: "heist-stake", kind: "held", amount: -1500 },
			],
			held: [{ source: "heist-stake", kind: "held", amount: 1500 }],
			property: [],
		},
	};
}

const missing = (day: string): MoneyDaySummary => ({ day, count: null, flows: null });

function answer(daily: MoneyDaySummary[], over: Partial<MoneyReport> = {}): void {
	const counts = daily.flatMap(({ count }) => (count === null ? [] : [count]));
	const report: MoneyReport = {
		days: 30,
		openedOn: null,
		countedSince: counts[0]?.day ?? null,
		latest: counts.at(-1) ?? null,
		daily,
		...over,
	};
	server.use(http.get(`/api/guilds/${GUILD}/money`, () => HttpResponse.json(report)));
}

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<MoneyPage />, { route: `/guilds/${GUILD}/money`, path: "/guilds/:guildId/money" });
}

const section = async (name: string): Promise<BoundFunctions<typeof queries>> =>
	within(await screen.findByRole("region", { name }));
const HOLDS = "What the economy holds";
const BOOKS = "Do the books match?";
const FLOWS = "Where money comes from and goes";
const HISTORY = "Day by day";

describe("the Money page", () => {
	it("shows wallets, held money and property apart, with their total and the UTC day they were counted", async () => {
		answer([dayOf(counted("2026-12-28", null))]);
		renderPage();

		const holds = await section(HOLDS);
		for (const [name, figure] of [
			["Wallets and banks", "12,500"],
			["Held by the bot", "300"],
			["Houses and businesses", "9,000"],
		] as const) {
			expect(holds.getByRole("heading", { name }).parentElement).toHaveTextContent(figure);
		}
		expect(
			screen.getByText(/holds 21,800 mesos in all, counted at the end of 28 Dec 2026 \(UTC\)/),
		).toBeInTheDocument();
	});

	it("calls the first count a starting point, and never a match or a zero", async () => {
		answer([dayOf(counted("2026-12-28", null))]);
		renderPage();

		const books = await section(BOOKS);
		expect(books.getByText(/28 Dec 2026 is the first count, so there is nothing to compare it with yet/)).toBeVisible();
		expect(books.queryByText("Unreconciled")).toBeNull();
		expect(books.queryByText("0")).toBeNull();
		expect((await section(HISTORY)).getAllByText("Starting point")).not.toHaveLength(0);
	});

	it("says so when everything matches", async () => {
		answer([dayOf(counted("2026-12-27", null)), dayOf(counted("2026-12-28", "2026-12-27"))]);
		renderPage();

		expect((await section(BOOKS)).getByText(/Every change between 27 Dec 2026 and 28 Dec 2026/)).toBeVisible();
	});

	it("shows what is unreconciled and undelivered with its sign, whichever way it goes", async () => {
		const over = { unreconciled: { liquid: 5000, held: -20, property: 0 }, undelivered: -1500 };
		answer([dayOf(counted("2026-12-26", null)), dayOf(counted("2026-12-28", "2026-12-26", over))]);
		renderPage();

		const books = await section(BOOKS);
		expect(books.getByText("Something does not match between 26 Dec 2026 and 28 Dec 2026.")).toBeVisible();
		expect(books.getByText("+5,000")).toBeVisible();
		expect(books.getByText("-20")).toBeVisible();
		expect(books.getByText("-1,500")).toBeVisible();
		const row = (await section(HISTORY)).getByRole("rowheader", { name: /28 Dec 2026/ }).closest("tr");
		expect(row).toHaveTextContent("Wallets and banks: +5,000");
		expect(row).toHaveTextContent("Undelivered: -1,500");
	});

	it("points at an earlier day that did not match when the newest does", async () => {
		const off = { unreconciled: NONE, undelivered: 80 };
		answer([dayOf(counted("2026-12-27", "2026-12-26", off)), dayOf(counted("2026-12-28", "2026-12-27"))]);
		renderPage();

		expect((await section(BOOKS)).getByText(/Another day in this period did not match/)).toBeVisible();
	});

	it("splits a day's sources by the way the money went, and by the kind of money", async () => {
		answer([dayOf(counted("2026-12-27", null)), dayOf(counted("2026-12-28", "2026-12-27"))]);
		renderPage();

		const flows = await section(FLOWS);
		const under = (name: string): HTMLElement | null | undefined =>
			flows.getByRole("heading", { name }).parentElement?.parentElement;
		expect(flows.getByLabelText("Day (UTC)")).toHaveDisplayValue("28 Dec 2026");
		expect(under("Came in")).toHaveTextContent("Shifts at workNew money+4,000");
		expect(under("Went out")).toHaveTextContent("Heist stakesTo or from the bot-1,500");
		expect(flows.getByText("Change: +2,500")).toBeVisible();

		await userEvent.selectOptions(flows.getByLabelText("Day (UTC)"), "The whole period, added up");
		expect(under("Came in")).toHaveTextContent("+8,000");

		await userEvent.click(flows.getByRole("button", { name: "Held by the bot" }));
		expect(under("Came in")).toHaveTextContent("Heist stakesTo or from the bot+3,000");
		expect(flows.getByText("Nothing went out.")).toBeVisible();
	});

	it("shows a missing day as not counted, and its sources as not recorded", async () => {
		answer([dayOf(counted("2026-12-26", null)), missing("2026-12-27"), dayOf(counted("2026-12-28", "2026-12-26"))]);
		renderPage();

		const row = (await section(HISTORY)).getByRole("rowheader", { name: /27 Dec 2026/ }).closest("tr");
		expect(row).toHaveTextContent("Not counted");
		expect(within(row as HTMLElement).queryByRole("cell", { name: "0" })).toBeNull();
		const flows = await section(FLOWS);
		await userEvent.selectOptions(flows.getByLabelText("Day (UTC)"), "27 Dec 2026");
		expect(flows.getByText(/Nothing was recorded for this day/)).toBeVisible();
	});

	it("adds up recorded days only, and says so whenever the period has a day without a record", async () => {
		const recorded = [dayOf(counted("2026-12-26", null)), dayOf(counted("2026-12-28", "2026-12-26"))];
		answer([...recorded.slice(0, 1), missing("2026-12-27"), ...recorded.slice(1)]);
		const { unmount } = renderPage();

		const partial = await section(FLOWS);
		expect(partial.queryByText(/recorded days only/)).toBeNull();
		await userEvent.selectOptions(partial.getByLabelText("Day (UTC)"), "The whole period, added up");
		expect(partial.getByText("Change: +5,000")).toBeVisible();
		expect(partial.getByText("This adds up recorded days only. 1 day in this period is missing.")).toBeVisible();
		unmount();

		answer(recorded);
		renderPage();
		const whole = await section(FLOWS);
		await userEvent.selectOptions(whole.getByLabelText("Day (UTC)"), "The whole period, added up");
		expect(whole.getByText("Change: +5,000")).toBeVisible();
		expect(whole.queryByText(/recorded days only/)).toBeNull();
	});

	it("says when a reset started the economy again, and only then", async () => {
		answer([dayOf(counted("2026-12-28", null))], { openedOn: "2026-12-28" });
		const { unmount } = renderPage();
		expect(await screen.findByText(/started again on 28 Dec 2026/)).toBeVisible();
		unmount();

		answer([dayOf(counted("2026-12-28", null))]);
		renderPage();
		await section(HOLDS);
		expect(screen.queryByText(/started again/)).toBeNull();
	});

	it("explains itself before the first count", async () => {
		answer([]);
		renderPage();

		expect(await screen.findByRole("heading", { name: "Nothing has been counted yet" })).toBeVisible();
		expect(screen.queryByRole("region", { name: HOLDS })).toBeNull();
	});

	it("lists ten days first and every day when asked, newest first, for the period chosen", async () => {
		renderPage();

		const rows = async (): Promise<HTMLElement[]> => (await section(HISTORY)).getAllByRole("rowheader");
		expect(await rows()).toHaveLength(10);
		expect((await rows())[0]).toHaveTextContent("28 Dec 2026");
		await userEvent.click(screen.getByRole("button", { name: "Show every day" }));
		expect(await rows()).toHaveLength(30);

		await userEvent.click(screen.getByRole("button", { name: "Last 7 days" }));
		expect(await rows()).toHaveLength(7);
	});

	it("has no automatically detectable accessibility violations", async () => {
		const { container } = renderPage();
		await section(HISTORY);

		await expectNoViolations(container);
	});
});

describe("the trend line", () => {
	it("breaks at a day nobody counted rather than drawing it as nothing", () => {
		const points = trendOf(
			[dayOf(counted("2026-12-26", null)), missing("2026-12-27"), dayOf(counted("2026-12-28", "2026-12-26"))],
			"liquid",
		);

		expect(points.map(({ value }) => value)).toEqual([12_500, null, 12_500]);
		expect(trendPath(points)).toBe("M16.67 50.00 M83.33 50.00");
	});
});
