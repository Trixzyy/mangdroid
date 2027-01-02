import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { BanAppealsPage } from "@/features/appeals/BanAppealsPage";
import { AuditLogPage } from "@/features/audit-log/AuditLogPage";
import { BansPage } from "@/features/bans/BansPage";
import { ChannelPage } from "@/features/channels/ChannelPage";
import { GiveawaysPage } from "@/features/giveaways/GiveawaysPage";
import { LotteryPage } from "@/features/lottery/LotteryPage";
import { MembersPage } from "@/features/members/MembersPage";
import { StickyPage } from "@/features/sticky/StickyPage";
import { TicketsPage } from "@/features/tickets/TicketsPage";
import { TreasurePage } from "@/features/treasure/TreasurePage";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

/** Every guild screen reports a failed read with a retry, and keeps a single `<h1>`. */

const GUILD = "900000000000000001";

const SCREENS: { name: string; path: string; endpoint: string; element: React.JSX.Element }[] = [
	{ name: "audit log", path: "audit-log", endpoint: "audit-log", element: <AuditLogPage /> },
	{ name: "treasure", path: "treasure", endpoint: "treasure", element: <TreasurePage /> },
	{ name: "tickets", path: "tickets", endpoint: "tickets", element: <TicketsPage /> },
	{ name: "lottery", path: "lottery", endpoint: "lottery", element: <LotteryPage /> },
	{ name: "giveaways", path: "giveaways", endpoint: "giveaways", element: <GiveawaysPage /> },
	{ name: "members", path: "members", endpoint: "members", element: <MembersPage /> },
];

describe("a guild screen whose read fails", () => {
	it.each(SCREENS)("offers a retry on $name rather than a skeleton", async ({ path, endpoint, element }) => {
		server.use(
			http.get(`/api/guilds/:guildId/${endpoint}`, () =>
				HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 }),
			),
		);

		renderWithProviders(element, { path: `/guilds/:guildId/${path}`, route: `/guilds/${GUILD}/${path}` });

		expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
	});

	it.each(SCREENS)("keeps one h1 on $name", async ({ path, endpoint, element }) => {
		server.use(
			http.get(`/api/guilds/:guildId/${endpoint}`, () =>
				HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 }),
			),
		);

		renderWithProviders(element, { path: `/guilds/:guildId/${path}`, route: `/guilds/${GUILD}/${path}` });

		await screen.findByRole("button", { name: /try again/i });

		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
	});
});

const HALF_TYPED: {
	name: string;
	path: string;
	at: string;
	element: React.JSX.Element;
	open: () => Promise<HTMLElement>;
}[] = [
	{
		name: "a sticky message",
		path: "sticky",
		at: "sticky",
		element: <StickyPage />,
		open: async () => (await screen.findAllByRole("textbox", { name: "Message" })).at(-1)!,
	},
	{
		name: "a post edited on its channel’s page",
		path: "channels/:channelId",
		at: "channels/400000000000000001",
		element: <ChannelPage />,
		open: async () => {
			const welcome = await screen.findByRole("region", { name: "Welcome messages" });
			await userEvent.click(await within(welcome).findByRole("button", { name: "Change the message" }));
			return within(welcome).getByRole("textbox");
		},
	},
	{
		name: "the reason for an unban",
		path: "bans",
		at: "bans",
		element: <BansPage />,
		open: async () => {
			await userEvent.click(await screen.findByRole("button", { name: "Unban spammer" }));
			return screen.getByRole("textbox", { name: /reason/i });
		},
	},
	{
		name: "the reason for refusing an appeal",
		path: "appeals",
		at: "appeals",
		element: <BanAppealsPage />,
		open: async () => (await screen.findAllByRole("textbox", { name: /reason/i }))[0]!,
	},
	{
		name: "the reason for a kick",
		path: "members",
		at: "members",
		element: <MembersPage />,
		open: async () => {
			await userEvent.click(await screen.findByRole("button", { name: "Actions for Kate" }));
			await userEvent.click(screen.getByRole("button", { name: "Kick" }));
			return screen.getByLabelText("Reason");
		},
	},
];

it.each(HALF_TYPED)(
	"keeps $name half typed when the screen cannot be read again",
	async ({ path, at, element, open }) => {
		const page = renderWithProviders(element, { path: `/guilds/:guildId/${path}`, route: `/guilds/${GUILD}/${at}` });
		const box = await open();
		await userEvent.clear(box);
		await userEvent.type(box, "Read the rules first");

		server.use(http.get("/api/guilds/:guildId/*", () => HttpResponse.error()));
		await act(async () => {
			await page.client.refetchQueries();
			// The page hears of a failed read a tick after the read itself settles.
			await new Promise((resolve) => setTimeout(resolve, 0));
		});

		expect(box).toHaveValue("Read the rules first");
		expect(box).toBeInTheDocument();
	},
);
