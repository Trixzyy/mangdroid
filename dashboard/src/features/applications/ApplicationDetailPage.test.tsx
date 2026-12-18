import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ApplicationDetailPage } from "@/features/applications/ApplicationDetailPage";
import { expectNoViolations } from "@/test/axe";
import { applicationDetail } from "@/test/fixtures/applications";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";
const ID = "a".repeat(24);

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<ApplicationDetailPage />, {
		route: `/applications/${GUILD}/${ID}`,
		path: "/applications/:guildId/:applicationId",
	});
}

describe("an application, for staff", () => {
	/** Staff see the right answers and the guidance an applicant never does. */
	it("shows the answers marked against the right ones, with the staff guidance", async () => {
		renderPage();

		expect(await screen.findByText("I want to help keep things calm.")).toBeInTheDocument();
		expect(screen.getByText(/Knowledge checks: 1 of 1 right/)).toBeInTheDocument();
		expect(screen.getByText("Deleting first is the only right answer.")).toBeInTheDocument();
		expect(screen.getByText("Calm in chat.")).toBeInTheDocument();
	});

	/** A moderator votes, but by default only an admin makes the final decision. */
	it("lets a moderator vote and says the decision is not theirs", async () => {
		const sent: unknown[] = [];
		server.use(
			http.post("/api/applications/:guildId/:applicationId/vote", async ({ request }) => {
				sent.push(await request.json());
				return HttpResponse.json({ ...applicationDetail, myVote: "approve" });
			}),
		);
		renderPage();

		expect(await screen.findByText(/cannot make the final decision/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Accept the application/ })).toBeNull();
		await userEvent.click(screen.getByRole("button", { name: "Approve" }));
		await userEvent.type(screen.getByLabelText("Comment for staff", { selector: "#app-vote-comment" }), "Seems ready.");
		await userEvent.click(screen.getByRole("button", { name: "Vote" }));

		await waitFor(() => {
			expect(sent).toEqual([{ vote: "approve", comment: "Seems ready." }]);
		});
	});

	/** Deciding before the votes agree is an override, and the page asks why before it sends. */
	it("asks an admin to explain a decision the votes do not back", async () => {
		const sent: unknown[] = [];
		server.use(
			http.get("/api/applications/:guildId/:applicationId", () =>
				HttpResponse.json({
					...applicationDetail,
					you: {
						level: "admin",
						manager: false,
						can: { view: true, vote: true, note: true, interview: true, decide: true },
					},
				}),
			),
			http.post("/api/applications/:guildId/:applicationId/decision", async ({ request }) => {
				sent.push(await request.json());
				return HttpResponse.json(applicationDetail);
			}),
		);
		renderPage();

		await screen.findByText(/This goes against the votes/);
		await userEvent.type(screen.getByLabelText(/Why, for staff/), "Interviewed well.");
		await userEvent.click(screen.getByRole("button", { name: /Accept the application/ }));

		await waitFor(() => {
			expect(sent).toEqual([{ status: "accepted", message: "", override: true, explanation: "Interviewed well." }]);
		});
	});

	it("has no automatically detectable violations", async () => {
		const { container } = renderPage();
		await screen.findByText("I want to help keep things calm.");

		await expectNoViolations(container);
	});
});
