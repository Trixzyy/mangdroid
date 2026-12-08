import { DEFAULT_THEME } from "@testify/shared";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { ThemeSection } from "@/features/settings/ThemeSection";
import { expectNoViolations } from "@/test/axe";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function serve(): { patches: unknown[] } {
	const patches: unknown[] = [];
	server.use(
		http.get("/api/guilds/:guildId/theme", () => HttpResponse.json({ ...DEFAULT_THEME, brand: "#123456" })),
		http.patch("/api/guilds/:guildId/theme", async ({ request }) => {
			const body = (await request.json()) as Record<string, string>;
			patches.push(body);
			return HttpResponse.json({ ...DEFAULT_THEME, ...body });
		}),
	);
	return { patches };
}

describe("the server theme section", () => {
	/** The labels were keys no dictionary had, so the page showed `settings.themeBrand`. */
	it("names every colour, says where it is used and shows its code", async () => {
		serve();
		renderWithProviders(<ThemeSection guildId={GUILD} />);

		const brand = await screen.findByLabelText(/^brand/i);
		expect(brand).toHaveAccessibleDescription(/embed stripes/i);
		expect(screen.getByText("#123456")).toBeInTheDocument();
		expect(screen.queryByText(/settings\.theme/)).not.toBeInTheDocument();
	});

	it("previews an embed and a rank card in the chosen colours as they change", async () => {
		const { patches } = serve();
		renderWithProviders(<ThemeSection guildId={GUILD} />);

		const stripe = (await screen.findByTestId("theme-embed")).firstElementChild as HTMLElement;
		expect(stripe).toHaveStyle({ backgroundColor: "#123456" });

		fireEvent.change(screen.getByLabelText(/^progress track/i), { target: { value: "#abcdef" } });

		await waitFor(() => {
			expect(patches).toEqual([{ track: "#abcdef" }]);
		});
		const track = screen.getByTestId("theme-rank").querySelector("[aria-hidden].h-2");
		expect(track).toHaveStyle({ backgroundColor: "#abcdef" });
	});

	it("passes axe", async () => {
		serve();
		const { container } = renderWithProviders(<ThemeSection guildId={GUILD} />);
		await screen.findByLabelText(/^brand/i);

		await expectNoViolations(container);
	});
});
