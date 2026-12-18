import { screen } from "@testing-library/react";
import { ReviewInboxPage } from "@/features/applications/ReviewInboxPage";
import { ReviewServersPage } from "@/features/applications/ReviewServersPage";
import { expectNoViolations } from "@/test/axe";
import { renderWithProviders } from "@/test/renderWithProviders";

const GUILD = "900000000000000001";

describe("the applications to review", () => {
	it("lists the servers the reader reviews for, with what waits", async () => {
		const { container } = renderWithProviders(<ReviewServersPage />, { path: "/applications" });

		expect(await screen.findByRole("link", { name: /Testify HQ/ })).toHaveAttribute("href", `/applications/${GUILD}`);
		expect(screen.getByText("2 waiting")).toBeInTheDocument();
		await expectNoViolations(container);
	});

	/** A reviewer who is not a manager gets no link to the settings, which only managers may open. */
	it("shows the inbox's figures and applications, and no settings link for a moderator", async () => {
		const { container } = renderWithProviders(<ReviewInboxPage />, {
			route: `/applications/${GUILD}`,
			path: "/applications/:guildId",
		});

		expect(await screen.findByRole("link", { name: /hopeful/ })).toHaveAttribute(
			"href",
			`/applications/${GUILD}/${"a".repeat(24)}`,
		);
		expect(screen.getByText("Your staff level here: Moderator.")).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: "Settings" })).toBeNull();
		await expectNoViolations(container);
	});
});
