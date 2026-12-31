import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { WordFilterPage } from "@/features/word-filter/WordFilterPage";
import { expectNoViolations } from "@/test/axe";
import { wordFilterSettings } from "@/test/fixtures/moderation";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<WordFilterPage />, {
		route: `/guilds/${GUILD}/word-filter`,
		path: "/guilds/:guildId/word-filter",
	});
}

function capturePatch(): { body: unknown } {
	const captured: { body: unknown } = { body: undefined };
	server.use(
		http.patch("/api/guilds/:guildId/word-filter", async ({ request }) => {
			captured.body = await request.json();
			return HttpResponse.json(wordFilterSettings);
		}),
	);
	return captured;
}

describe("the word filter page", () => {
	it("starts with slurs on, says so, and offers the AutoMod copy switched off", async () => {
		const { container } = renderPage();

		expect(await screen.findByRole("switch", { name: /^filter slurs/i })).toBeChecked();
		expect(screen.getByText("On for: Slurs.")).toBeInTheDocument();
		expect(screen.getByRole("switch", { name: /copy slurs to discord’s automod/i })).not.toBeChecked();
		await expectNoViolations(container);
	});

	/** An empty list switched on would read as protection that checks nothing. */
	it("will not turn on your own words with none added", async () => {
		renderPage();

		expect(await screen.findByRole("switch", { name: /^filter your own words/i })).toBeDisabled();
		expect(screen.getByText("Add some words before turning this list on.")).toBeInTheDocument();
	});

	it("saves a typed word list once the box is left, split by line and comma", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		renderPage();

		const box = await screen.findByLabelText(/your blocked words/i);
		await user.type(box, "spoiler, leak{Enter}rumour");
		expect(captured.body).toBeUndefined();
		await user.tab();

		await waitFor(() => {
			expect(captured.body).toEqual({ customWords: ["spoiler", "leak", "rumour"] });
		});
	});

	it("changes what happens once for everything it catches", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		renderPage();

		const actions = await screen.findByRole("group", { name: /what happens to a message/i });
		await user.click(within(actions).getByRole("checkbox", { name: "Give a warning" }));

		await waitFor(() => {
			expect(captured.body).toMatchObject({
				slursActions: ["delete", "alert"],
				profanityActions: ["delete", "alert"],
				customActions: ["delete", "alert"],
			});
		});
	});

	/** A server that chose different rules for a list has to see them, not one set that hides them. */
	it("shows lists that differ apart, and changes one alone", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		server.use(
			http.get("/api/guilds/:guildId/word-filter", () => HttpResponse.json({ ...wordFilterSettings, profanity: true })),
		);
		const { container } = renderPage();

		const actions = await screen.findByRole("group", { name: /what happens to swearing/i });
		await expectNoViolations(container);
		await user.click(within(actions).getByRole("checkbox", { name: "Give a warning" }));
		await waitFor(() => {
			expect(captured.body).toEqual({ profanityActions: ["delete", "warn"] });
		});
	});

	it("sets lists that agree apart without saving anything", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		renderPage();

		await user.click(await screen.findByRole("button", { name: "Set each list apart" }));

		expect(screen.getByRole("group", { name: /what happens to slurs/i })).toBeInTheDocument();
		expect(captured.body).toBeUndefined();
	});

	it("handles lists that differ alike when asked", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		server.use(
			http.get("/api/guilds/:guildId/word-filter", () => HttpResponse.json({ ...wordFilterSettings, profanity: true })),
		);
		renderPage();

		await user.click(await screen.findByRole("button", { name: "Handle them alike" }));

		await waitFor(() => {
			expect(captured.body).toMatchObject({ profanityActions: ["delete", "warn", "alert"], profanityNames: true });
		});
	});
});
