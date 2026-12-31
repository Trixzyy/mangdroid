import { screen, waitFor, within } from "@testing-library/react";
import { DOC_PAGES } from "@/features/docs/docs.pages";
import { DocsPage } from "@/features/docs/DocsPage";
import { expectNoViolations } from "@/test/axe";
import { renderWithProviders } from "@/test/renderWithProviders";

function open(route: string): ReturnType<typeof renderWithProviders> {
	const path = route.startsWith("/docs/guides/")
		? "/docs/guides/:articleId"
		: route === "/docs"
			? "/docs"
			: "/docs/:slug";
	return renderWithProviders(<DocsPage />, { path, route });
}

describe("the docs", () => {
	it("lists every page on the index, each linking to its own address", async () => {
		open("/docs");

		const main = await screen.findByRole("heading", { level: 1, name: "Docs" });
		const links = (main.closest("div")?.parentElement ?? document.body).querySelectorAll("a[href^='/docs/']");
		expect(new Set([...links].map((link) => link.getAttribute("href")))).toEqual(
			new Set(DOC_PAGES.map((page) => `/docs/${page.slug}`)),
		);
	});

	/** The page is the README's own words, so it cannot describe a bot that is no longer there. */
	it("shows a page read from the repository, with where it was read from", async () => {
		open("/docs/requirements");

		expect(await screen.findByRole("heading", { level: 1, name: "Requirements" })).toBeInTheDocument();
		expect(await screen.findByRole("heading", { level: 3, name: /operating systems/i })).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "README.md" })).toHaveAttribute("href", "/source-code/README.md");
	});

	/** Without its own title, one file's text ran straight on from the last with nothing to say where it began. */
	it("keeps each file's title on a page made of several", async () => {
		open("/docs/codebase");

		for (const title of ["Project structure", "How a command runs, end to end", "Naming conventions"]) {
			expect(await screen.findByRole("heading", { level: 2, name: title })).toBeInTheDocument();
		}
	});

	/** A link from Discord names a heading, and the page's text arrives after the page does. */
	it("jumps to the heading in the address once the page has loaded", async () => {
		open("/docs/economy-together#bounties");

		const heading = await screen.findByRole("heading", { level: 2, name: "Bounties" });
		await waitFor(() => expect(heading).toHaveFocus());
	});

	/** Discord messages already posted link to where a topic used to be. */
	it("takes an old link to a topic that moved to its new page", async () => {
		open("/docs/economy-earning#bank-and-robbing");

		const heading = await screen.findByRole("heading", { level: 2, name: "Bank and robbing" });
		await waitFor(() => expect(heading).toHaveFocus());
	});

	it("lists the economy as a section of its own", async () => {
		open("/docs");

		const section = await screen.findByRole("region", { name: "The economy" });
		expect(within(section).getAllByRole("link")).toHaveLength(8);
	});

	it("offers a folded list of what is on the page for a phone", async () => {
		open("/docs/economy-earning");

		const folded = (await screen.findAllByText("On this page")).find((label) => label.tagName === "SUMMARY");
		const list = within(folded?.parentElement ?? document.body);
		expect(list.getByRole("link", { name: "Jobs", hidden: true })).toHaveAttribute("href", "#jobs");
	});

	it("lists every environment variable, and marks the ones the bot needs", async () => {
		open("/docs/configuration");

		const token = await screen.findByText("DISCORD_TOKEN");
		expect(token.parentElement).toHaveTextContent(/required/i);
		expect(screen.getByText("SITE_GITHUB_TOKEN").parentElement).not.toHaveTextContent(/required/i);
	});

	it("shows the help articles signed out, and opens one", async () => {
		open("/docs/guides/levelling");

		expect(await screen.findByRole("heading", { name: "Article levelling" })).toBeInTheDocument();
		expect(screen.getByRole("link", { name: /all guides/i })).toHaveAttribute("href", "/docs/guides");
	});

	/** The page had no level-one heading at all, so a screen reader's heading list began at the nav's groups. */
	it("says so for a page that does not exist, as the page's heading", async () => {
		open("/docs/nothing-here");

		expect(await screen.findByRole("heading", { level: 1, name: /there is no such page/i })).toBeInTheDocument();
	});

	it("passes axe", async () => {
		const { container } = open("/docs/docker");

		await screen.findByRole("heading", { level: 1, name: "Docker" });
		await screen.findAllByRole("heading", { level: 2 });
		await expectNoViolations(container);
	});
});
