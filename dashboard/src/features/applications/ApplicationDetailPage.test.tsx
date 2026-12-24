import { type ApplicationDetail } from "@testify/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ApplicationDetailPage } from "@/features/applications/ApplicationDetailPage";
import { expectNoViolations } from "@/test/axe";
import { applicationDetail } from "@/test/fixtures/applications";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";
const ID = "a".repeat(24);
const AT = "/api/applications/:guildId/:applicationId";

const admin: ApplicationDetail["you"] = {
	level: "admin",
	manager: false,
	can: { view: true, vote: true, note: true, interview: true, decide: true },
};

const accepted: Partial<ApplicationDetail> = {
	status: "accepted",
	decision: {
		status: "accepted",
		byName: "head-mod",
		at: "2026-12-12T12:00:00.000Z",
		message: "",
		override: false,
		explanation: "",
	},
};

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<ApplicationDetailPage />, {
		route: `/applications/${GUILD}/${ID}`,
		path: "/applications/:guildId/:applicationId",
	});
}

function answers(patch: Partial<ApplicationDetail>): void {
	server.use(http.get(AT, () => HttpResponse.json({ ...applicationDetail, ...patch })));
}

/** Every step sent, in order, each answered with the application as `after` leaves it. */
function record(after: Partial<ApplicationDetail> = {}): [string, unknown][] {
	const sent: [string, unknown][] = [];
	const take = async ({ request }: { request: Request }): Promise<Response> => {
		sent.push([new URL(request.url).pathname.split("/").at(-1) ?? "", await request.json()]);
		return HttpResponse.json({ ...applicationDetail, ...after });
	};
	server.use(
		http.post(`${AT}/vote`, take),
		http.post(`${AT}/notes`, take),
		http.put(`${AT}/assessment`, take),
		http.post(`${AT}/decision`, take),
	);
	return sent;
}

const refresh = (client: ReturnType<typeof renderPage>["client"]): Promise<void> =>
	act(() => client.refetchQueries({ queryKey: ["review", GUILD] }));

const box = (): HTMLElement => screen.getByRole("textbox", { name: /^Your comment for staff/ });

describe("an application, for staff", () => {
	/** Staff see the right answers and the guidance an applicant never does. */
	it("shows the answers marked against the right ones, with the staff guidance and the hours covered", async () => {
		renderPage();

		expect(await screen.findByText("I want to help keep things calm.")).toBeInTheDocument();
		expect(screen.getByText(/Knowledge checks: 1 of 1 right/)).toBeInTheDocument();
		expect(screen.getByText("Deleting first is the only right answer.")).toBeInTheDocument();
		expect(screen.getByText("Covers 1 of the 7 hours you want covered")).toBeInTheDocument();
	});

	it("tells what happened in one list, a changed vote with what was said at the time", async () => {
		renderPage();

		const lines = within(await screen.findByRole("log", { name: "What happened" })).getAllByRole("listitem");
		expect(lines).toHaveLength(5);
		expect(lines[1]).toHaveTextContent(/Abstain.*changed since.*Not seen enough of them yet/);
		expect(lines[2]).toHaveTextContent(/Approve.*Calm in chat/);
		expect(lines[4]).toHaveTextContent(/night-mod.*settle in last week/);
	});

	/** A vote chosen for the reader is one they may send without meaning it. */
	it("chooses no vote for the reader, and sends a vote and its comment together", async () => {
		const sent = record({ myVote: "approve" });
		renderPage();

		const approve = await screen.findByRole("button", { name: "Approve" });
		expect(approve).toHaveAttribute("aria-pressed", "false");
		expect(screen.getByRole("button", { name: "Add comment" })).toBeDisabled();
		expect(screen.getByText(/cannot make the final decision/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();

		await userEvent.click(approve);
		await userEvent.type(box(), "Seems ready.");
		await userEvent.click(screen.getByRole("button", { name: "Vote" }));

		await waitFor(() => {
			expect(sent).toEqual([["vote", { vote: "approve", comment: "Seems ready." }]]);
		});
		await waitFor(() => {
			expect(box()).toHaveValue("");
		});
	});

	it("sends words alone as a note, and ratings before the vote that may settle it", async () => {
		const sent = record();
		renderPage();

		await screen.findByText("Your review");
		await userEvent.type(box(), "Ask about nights.");
		await userEvent.click(screen.getByRole("button", { name: "Add comment" }));
		await waitFor(() => {
			expect(sent).toEqual([["notes", { text: "Ask about nights." }]]);
		});

		await userEvent.click(screen.getByText(/Rate them on 8 points/));
		await userEvent.selectOptions(screen.getByLabelText("Communication"), "good");
		await userEvent.click(screen.getByRole("button", { name: "Reject" }));
		await userEvent.click(screen.getByRole("button", { name: "Vote" }));
		await waitFor(() => {
			expect(sent.slice(1)).toEqual([
				["assessment", { ratings: { communication: "good" }, comment: "" }],
				["vote", { vote: "reject", comment: "" }],
			]);
		});
	});

	/** The server refuses such a vote, so offering it was only a way to be told no. */
	it("offers an interview vote only where interviews are held", async () => {
		answers({ interviews: false });
		renderPage();

		await screen.findByRole("button", { name: "Approve" });
		expect(screen.queryByRole("button", { name: "Interview first" })).toBeNull();
	});

	it("keeps the words when the server refuses them", async () => {
		server.use(
			http.post(`${AT}/notes`, () =>
				HttpResponse.json({ error: { code: "refused", message: "Not right now." } }, { status: 400 }),
			),
		);
		renderPage();

		await screen.findByText("Your review");
		await userEvent.type(box(), "Do not lose me.");
		await userEvent.click(screen.getByRole("button", { name: "Add comment" }));

		expect(await screen.findByText("Not right now.")).toBeInTheDocument();
		expect(box()).toHaveValue("Do not lose me.");
	});

	it("asks before leaving with an unsent comment", async () => {
		renderPage();

		await screen.findByText("Your review");
		await userEvent.type(box(), "Half a thought");
		await userEvent.click(screen.getByRole("link", { name: "Next application" }));

		expect(await screen.findByRole("alertdialog", { name: "Leave without saving?" })).toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Keep editing" }));
		expect(box()).toHaveValue("Half a thought");
	});

	/** Deciding before the votes agree is an override, and the page asks why before it sends. */
	it("asks an admin to explain a decision the votes do not back", async () => {
		answers({ you: admin });
		const sent = record({ you: admin, ...accepted });
		renderPage();

		await userEvent.click(await screen.findByRole("button", { name: "Accept" }));
		expect(screen.getByText(/This goes against the votes/)).toBeInTheDocument();
		await userEvent.type(screen.getByLabelText(/Why, for staff/), "Interviewed well.");
		answers({ you: admin, ...accepted });
		await userEvent.click(screen.getByRole("button", { name: "Accept the application" }));

		await waitFor(() => {
			expect(sent).toEqual([
				["decision", { status: "accepted", message: "", override: true, explanation: "Interviewed well." }],
			]);
		});
		await waitFor(() => {
			expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
		});
		expect(screen.queryByText(/while you were here/)).toBeNull();
	});
});

describe("an application other people are reviewing too", () => {
	it("shows a colleague's comment as it arrives without touching a half-written one", async () => {
		const { client } = renderPage();
		await screen.findByText("Your review");
		await userEvent.type(box(), "I was thinking");
		await userEvent.click(screen.getByRole("button", { name: "Approve" }));

		answers({
			notes: [
				...applicationDetail.notes,
				{
					id: "note2",
					authorId: "100000000000000009",
					authorName: "day-mod",
					text: "I vouch for them.",
					at: "2026-12-12T08:00:00.000Z",
				},
			],
		});
		await refresh(client);

		const line = (await screen.findByText("I vouch for them.")).closest("li");
		expect(line).toHaveTextContent("New");
		expect(box()).toHaveValue("I was thinking");
		expect(screen.getByRole("button", { name: "Approve" })).toHaveAttribute("aria-pressed", "true");
	});

	it("asks again by itself while it is open", async () => {
		jest.useFakeTimers({ advanceTimers: true });
		try {
			let asked = 0;
			server.use(
				http.get(AT, () => {
					asked += 1;
					return HttpResponse.json(applicationDetail);
				}),
			);
			renderPage();
			await screen.findByText("Your review");
			expect(asked).toBe(1);

			act(() => {
				jest.advanceTimersByTime(5_100);
			});
			await waitFor(() => {
				expect(asked).toBe(2);
			});
		} finally {
			jest.useRealTimers();
		}
	});

	it("says somebody else decided first, takes the second decision away and keeps what was written", async () => {
		answers({ you: admin });
		const { client } = renderPage();
		const decision = within(await screen.findByRole("region", { name: "Decision" }));
		await userEvent.click(decision.getByRole("button", { name: "Reject" }));
		await userEvent.type(screen.getByLabelText(/^Why, for the applicant/), "Not this time.");
		await userEvent.type(box(), "Too young.");

		answers({ you: admin, ...accepted });
		await refresh(client);

		expect(await screen.findByText("head-mod decided this while you were here: Accepted.")).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Reject the application" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
		expect(screen.getByText("Not this time.")).toBeInTheDocument();
		expect(box()).toHaveValue("Too young.");
		expect(screen.getByRole("button", { name: "Add comment" })).toBeEnabled();
	});

	it("takes the page away from somebody whose level was taken", async () => {
		const { client } = renderPage();
		await screen.findByText("Your review");

		server.use(
			http.get(AT, () => HttpResponse.json({ error: { code: "not_reviewer", message: "No." } }, { status: 404 })),
		);
		await refresh(client);

		await waitFor(() => {
			expect(screen.queryByText("I want to help keep things calm.")).toBeNull();
		});
	});

	it("has no automatically detectable violations, for a reviewer or for an admin", async () => {
		const { container, unmount } = renderPage();
		await screen.findByText("I want to help keep things calm.");
		await expectNoViolations(container);
		unmount();

		answers({ you: admin, tally: { ...applicationDetail.tally, quorum: true, leaning: "accepted" } });
		const other = renderPage();
		await screen.findByRole("button", { name: "Accept the application" });
		await expectNoViolations(other.container);
	});
});
