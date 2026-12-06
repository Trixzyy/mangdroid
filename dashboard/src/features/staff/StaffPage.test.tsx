import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { StaffPage } from "@/features/staff/StaffPage";
import { expectNoViolations } from "@/test/axe";
import { staffOverview } from "@/test/fixtures/moderation";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<StaffPage />, { route: `/guilds/${GUILD}/staff`, path: "/guilds/:guildId/staff" });
}

function capturePatch(): { body: unknown } {
	const captured: { body: unknown } = { body: undefined };
	server.use(
		http.patch("/api/guilds/:guildId/staff", async ({ request }) => {
			captured.body = await request.json();
			return HttpResponse.json(staffOverview);
		}),
	);
	return captured;
}

describe("the staff levels page", () => {
	it("shows who is staff, what each level can do, and a staff role that still holds Ban Members", async () => {
		const { container } = renderPage();

		expect(await screen.findByRole("switch", { name: /use staff levels/i })).toBeChecked();
		expect(screen.getByRole("combobox", { name: "Ban" })).toHaveValue("senior");
		expect(screen.getByText(/booster still hold discord’s own moderation permissions/i)).toBeInTheDocument();
		await expectNoViolations(container);
	});

	it("moves an action to another level", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		renderPage();

		await user.selectOptions(await screen.findByRole("combobox", { name: "Kick" }), "helper");

		await waitFor(() => {
			expect(captured.body).toEqual({ actions: { kick: "helper" } });
		});
	});

	it("gives a level a role", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		renderPage();

		const helpers = await screen.findByRole("group", { name: /^helper/i });
		await user.click(within(helpers).getByRole("checkbox", { name: /member/i }));

		await waitFor(() => {
			expect(captured.body).toEqual({ levels: { helper: ["300000000000000001"] } });
		});
	});
});
