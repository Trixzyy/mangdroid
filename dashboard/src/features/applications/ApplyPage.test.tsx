import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ApplyPage } from "@/features/applications/ApplyPage";
import { expectNoViolations } from "@/test/axe";
import { applyForm } from "@/test/fixtures/applications";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<ApplyPage />, { route: `/apply/${GUILD}`, path: "/apply/:guildId" });
}

describe("the apply page", () => {
	/** A required answer left out is named beside its question before anything is sent. */
	it("checks each answer on the way, then sends the answers, the zone and the age statement", async () => {
		const sent: unknown[] = [];
		server.use(
			http.put("/api/apply/:guildId/draft", () => HttpResponse.json({ ...applyForm, current: null })),
			http.post("/api/apply/:guildId/submit", async ({ request }) => {
				sent.push(await request.json());
				return HttpResponse.json({});
			}),
		);
		renderPage();

		await userEvent.click(await screen.findByRole("button", { name: /Next/ }));
		expect(await screen.findAllByText("Answer this question.")).not.toHaveLength(0);

		await userEvent.type(screen.getByLabelText(/Why do you want to join/), "I want to help keep things calm.");
		await userEvent.click(screen.getByRole("radio", { name: "Delete it at once and tell senior staff" }));
		await userEvent.click(screen.getByRole("checkbox", { name: /read the server’s rules/ }));
		await userEvent.click(screen.getByRole("button", { name: /Next/ }));

		await screen.findByText(/Read your answers through/);
		await userEvent.click(screen.getByRole("checkbox", { name: "I am 16 or older." }));
		await userEvent.click(screen.getByRole("button", { name: /Send application/ }));

		await waitFor(() => {
			expect(sent).toHaveLength(1);
		});
		expect(sent[0]).toMatchObject({
			answers: {
				why: { text: "I want to help keep things calm." },
				doxx: { choices: ["delete"] },
				rules: { checked: true },
			},
			ageConfirmed: true,
			version: applyForm.version,
		});
	});

	/** Somebody who does not meet a rule sees which one, and no form to fill in. */
	it("shows the rules not met instead of the form", async () => {
		server.use(
			http.get("/api/apply/:guildId", () =>
				HttpResponse.json({
					...applyForm,
					eligibility: { eligible: false, checks: [{ kind: "level", state: "fail", need: 10, have: 3 }] },
				}),
			),
		);
		renderPage();

		expect(await screen.findByText(/You cannot apply yet/)).toBeInTheDocument();
		expect(screen.getByText(/Level 10 or higher/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Next/ })).toBeNull();
	});

	it("has no automatically detectable violations", async () => {
		const { container } = renderPage();
		await screen.findByRole("button", { name: /Next/ });

		await expectNoViolations(container);
	});
});
