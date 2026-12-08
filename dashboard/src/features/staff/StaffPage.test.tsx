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

	it("saves a limit when it is left, and ignores one the server would refuse", async () => {
		const user = userEvent.setup();
		const captured = capturePatch();
		renderPage();

		const ban = await screen.findByRole("spinbutton", { name: "Ban" });
		await user.clear(ban);
		await user.type(ban, "-4");
		await user.tab();
		expect(captured.body).toBeUndefined();

		await user.clear(ban);
		await user.type(ban, "2");
		await user.tab();
		await waitFor(() => {
			expect(captured.body).toEqual({ limits: { ban: 2 } });
		});
	});

	it("lifts a suspension", async () => {
		const user = userEvent.setup();
		renderPage();

		const lifted: string[] = [];
		server.use(
			http.delete("/api/guilds/:guildId/staff/suspensions/:userId", ({ params }) => {
				lifted.push(String(params.userId));
				return HttpResponse.json({ ...staffOverview, suspended: [] });
			}),
		);

		expect(await screen.findByText("rook")).toBeInTheDocument();
		server.use(http.get("/api/guilds/:guildId/staff", () => HttpResponse.json({ ...staffOverview, suspended: [] })));
		await user.click(screen.getByRole("button", { name: "Lift" }));

		await waitFor(() => {
			expect(screen.queryByText("rook")).not.toBeInTheDocument();
		});
		expect(lifted).toEqual(["100000000000000004"]);
	});
});
