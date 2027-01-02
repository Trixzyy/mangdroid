import { type BoundFunctions, fireEvent, type queries, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { GiveawaysPage } from "@/features/giveaways/GiveawaysPage";
import { toLocalInput } from "@/features/scheduled-messages/scheduledMessages.utils";
import { expectNoViolations } from "@/test/axe";
import { giveawayList } from "@/test/fixtures/entertainment";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function renderPage() {
	return renderWithProviders(<GiveawaysPage />, {
		path: "/guilds/:guildId/giveaways",
		route: `/guilds/${GUILD}/giveaways`,
	});
}

/** Records what the page sends to one endpoint. */
function recordBodies(method: "post" | "put", path: string): unknown[] {
	const sent: unknown[] = [];
	server.use(
		http[method](`/api/guilds/:guildId/giveaways${path}`, async ({ request }) => {
			sent.push(await request.json());
			return HttpResponse.json(giveawayList);
		}),
	);
	return sent;
}

type Row = BoundFunctions<typeof queries>;

async function rowOf(prize: string): Promise<Row> {
	const row = (await screen.findByRole("heading", { name: prize })).closest("li");
	return within(row as HTMLElement);
}

describe("the giveaways page", () => {
	it("offers each giveaway only what can still be done to it", async () => {
		renderPage();
		const running = await rowOf("A copy of the game");
		const scheduled = await rowOf("Nitro");
		const ended = await rowOf("Server boost");

		expect(running.getByText("214 people")).toBeInTheDocument();
		expect(running.getByRole("button", { name: /end now/i })).toBeInTheDocument();
		expect(running.queryByRole("button", { name: /draw all again/i })).toBeNull();
		expect(scheduled.getByRole("button", { name: /start now/i })).toBeInTheDocument();
		expect(scheduled.queryByRole("button", { name: /end now/i })).toBeNull();
		expect(ended.getByRole("button", { name: /draw all again/i })).toBeInTheDocument();
		expect(ended.queryByRole("button", { name: /^edit/i })).toBeNull();
	});

	/** Sending every field back would undo a change somebody else made while the form was open. */
	it("saves only what was changed on a running giveaway, then closes the form", async () => {
		const user = userEvent.setup();
		const sent = recordBodies("put", "/:giveawayId");
		renderPage();
		const running = await rowOf("A copy of the game");

		await user.click(running.getByRole("button", { name: "Edit" }));
		fireEvent.change(running.getByLabelText("Winners"), { target: { value: "5" } });
		await user.click(running.getByRole("button", { name: "Save" }));

		await waitFor(() => expect(running.queryByLabelText("Winners")).toBeNull());
		expect(sent).toEqual([{ winnerCount: 5 }]);
	});

	it("names the prize after what the bot hands over, and leaves words somebody typed alone", async () => {
		const user = userEvent.setup();
		const sent = recordBodies("post", "");
		renderPage();
		await user.click(await screen.findByRole("button", { name: "Testify" }));

		await user.selectOptions(screen.getByLabelText("What to give"), "Big Spender");
		expect(screen.getByLabelText("Prize")).toHaveValue("Big Spender");
		await user.selectOptions(screen.getByLabelText("What to give"), "Kitsune");
		expect(screen.getByLabelText("Prize")).toHaveValue("Kitsune");
		await user.type(screen.getByLabelText("Prize"), " the fox");
		await user.selectOptions(screen.getByLabelText("What to give"), "Phoenix");
		expect(screen.getByLabelText("Prize")).toHaveValue("Kitsune the fox");

		await user.selectOptions(screen.getByLabelText("Channel"), "400000000000000001");
		await user.click(screen.getByRole("button", { name: "Start it" }));
		await waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]).toMatchObject({ prize: "Kitsune the fox", gift: { kind: "pet", id: "phoenix", amount: 1 } });
	});

	it("says the bot could hand over a prize typed by name, until it is the one doing so", async () => {
		const user = userEvent.setup();
		renderPage();
		const hint = /can hand over Kitsune itself/;

		await user.type(await screen.findByLabelText("Prize"), "kitsun");
		expect(screen.queryByText(hint)).toBeNull();
		await user.type(screen.getByLabelText("Prize"), "e");
		expect(screen.getByText(hint)).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Testify" }));
		expect(screen.queryByText(hint)).toBeNull();
	});

	it("offers nothing to hand over to somebody who may not give it out", async () => {
		server.use(http.get("/api/guilds/:guildId/giveaways", () => HttpResponse.json({ ...giveawayList, gifts: null })));
		renderPage();

		expect(await screen.findByLabelText("Prize")).toBeInTheDocument();
		expect(screen.queryByText("Who hands it over")).toBeNull();
	});

	it("schedules one for the time picked", async () => {
		const user = userEvent.setup();
		const sent = recordBodies("post", "");
		const startsAt = toLocalInput(new Date(Date.now() + 86_400_000));
		renderPage();

		await user.type(await screen.findByLabelText("Prize"), "Mug");
		await user.selectOptions(screen.getByRole("combobox", { name: "Channel" }), "400000000000000001");
		await user.click(screen.getByRole("button", { name: "Later" }));
		expect(screen.getByRole("button", { name: "Schedule it" })).toBeDisabled();
		fireEvent.change(screen.getByLabelText("Starts at"), { target: { value: startsAt } });
		await user.click(screen.getByRole("button", { name: "Schedule it" }));

		await waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]).toMatchObject({ prize: "Mug", startAt: new Date(startsAt).toISOString() });
	});

	it("asks before replacing a winner, and replaces only the one named", async () => {
		const user = userEvent.setup();
		const sent = recordBodies("post", "/:giveawayId/reroll");
		renderPage();
		const ended = await rowOf("Server boost");

		await user.click(ended.getByRole("button", { name: "Replace winner#0001" }));
		expect(sent).toEqual([]);
		await user.click(ended.getByRole("button", { name: "Draw again" }));

		await waitFor(() => expect(sent).toEqual([{ winnerId: "100000000000000002" }]));
	});

	it("explains a refusal from the API on the giveaway it was about", async () => {
		const user = userEvent.setup();
		server.use(
			http.post("/api/guilds/:guildId/giveaways/:giveawayId/end", () =>
				HttpResponse.json({ error: { code: "bad_request", message: "That giveaway already ended." } }, { status: 400 }),
			),
		);

		renderPage();
		const running = await rowOf("A copy of the game");
		await user.click(running.getByRole("button", { name: /end now/i }));
		await user.click(running.getByRole("button", { name: "End and draw" }));

		expect(await running.findByText("That giveaway already ended.")).toBeInTheDocument();
		expect(screen.getAllByText("That giveaway already ended.")).toHaveLength(1);
	});

	it("asks for what was added, and shows it on the post", async () => {
		const user = userEvent.setup();
		const sent = recordBodies("post", "");
		renderPage();
		await user.type(await screen.findByLabelText("Prize"), "Mug");
		await user.selectOptions(screen.getByRole("combobox", { name: "Channel" }), "400000000000000001");
		const add = screen.getByRole("combobox", { name: "Add a requirement" });

		await user.selectOptions(add, "Messages");
		fireEvent.change(screen.getByRole("spinbutton", { name: "Messages" }), { target: { value: "100" } });
		await user.selectOptions(add, "Clean record");
		expect(screen.queryByRole("group", { name: "How many they need" })).toBeNull();
		await user.selectOptions(add, "A question");
		expect(screen.getByRole("button", { name: "Start it" })).toBeDisabled();
		await user.type(screen.getByLabelText("Question"), "Code word?");
		await user.type(screen.getByLabelText(/Right answers/), "mango{Enter}mangos");
		await user.click(screen.getByRole("button", { name: "Any one" }));

		expect(screen.getByText("100 messages sent here in the last 7 days")).toBeInTheDocument();
		expect(screen.getByText("To enter, you need one of these")).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "Start it" }));
		await waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]).toMatchObject({
			anyRequirement: true,
			requirements: [
				{ kind: "messages", count: 100, days: 7 },
				{ kind: "cleanRecord", count: 30 },
				{ kind: "question", question: "Code word?", answers: ["mango", "mangos"] },
			],
		});
	});

	it("names the roles asked for, and takes a requirement off again", async () => {
		const user = userEvent.setup();
		renderPage();
		const add = await screen.findByRole("combobox", { name: "Add a requirement" });
		await user.selectOptions(add, "Role");
		const needs = within(screen.getByRole("listitem", { name: "Role" }));
		const [first] = await needs.findAllByRole("checkbox");
		await user.click(first!);

		expect(screen.getByText(/^The @.+ role$/)).toBeInTheDocument();
		await user.click(needs.getByRole("button", { name: "Remove Role" }));
		expect(screen.queryByText("To enter, you need")).toBeNull();
	});

	it("does not offer what is off here, nor any on one people entered with a reaction", async () => {
		const user = userEvent.setup();
		const [running, ...rest] = giveawayList.giveaways;
		server.use(
			http.get("/api/guilds/:guildId/giveaways", () =>
				HttpResponse.json({
					...giveawayList,
					unavailable: ["streak"],
					giveaways: [{ ...running, takesRequirements: false }, ...rest],
				}),
			),
		);
		renderPage();

		expect(await screen.findByRole("option", { name: "Daily streak (off in this server)" })).toBeDisabled();
		const row = await rowOf("A copy of the game");
		await user.click(row.getByRole("button", { name: "Edit" }));
		expect(row.queryByRole("combobox", { name: "Add a requirement" })).toBeNull();
	});

	it("offers to start one that is not posted yet, without a date it does not have", async () => {
		const [running] = giveawayList.giveaways;
		const waiting = { ...running, status: "draft", messageId: null, requirements: [{ kind: "booster" }] };
		server.use(
			http.get("/api/guilds/:guildId/giveaways", () => HttpResponse.json({ ...giveawayList, giveaways: [waiting] })),
		);
		renderPage();
		const row = await rowOf("A copy of the game");

		expect(row.getByText("Not posted yet")).toBeInTheDocument();
		expect(row.getByText("Server booster")).toBeInTheDocument();
		expect(row.queryByText("Draws")).toBeNull();
		expect(row.getByRole("button", { name: "Start now" })).toBeInTheDocument();
	});

	it("says so when the list cannot be loaded", async () => {
		server.use(
			http.get("/api/guilds/:guildId/giveaways", () =>
				HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 }),
			),
		);

		renderPage();

		expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
	});

	it("has no automatically detectable accessibility violations", async () => {
		const { container } = renderPage();
		const add = await screen.findByRole("combobox", { name: "Add a requirement" });
		for (const kind of ["Role", "Active days", "Level", "A question"]) await userEvent.selectOptions(add, kind);
		await userEvent.click((await rowOf("A copy of the game")).getByRole("button", { name: "Edit" }));
		await userEvent.click((await rowOf("Nitro")).getByRole("button", { name: "Edit" }));

		await expectNoViolations(container);
	});
});
