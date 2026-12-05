import { hostTheme } from "@config/instance";
import { resolvedTheme, withGuildTheme } from "@core/theme";
import { databaseConnected } from "@database/connection";
import { getServerTheme } from "@database/repositories/themeRepository";
import { themeOf } from "@testify/shared";

jest.mock("@database/connection", () => ({ databaseConnected: jest.fn() }));
jest.mock("@database/repositories/themeRepository", () => ({ getServerTheme: jest.fn() }));

const connected = jest.mocked(databaseConnected);
const read = jest.mocked(getServerTheme);
const serverTheme = themeOf(hostTheme(), { brand: "#123456" });

describe("withGuildTheme", () => {
	it("draws in the server's theme when the database answers", async () => {
		connected.mockReturnValue(true);
		read.mockResolvedValue(serverTheme);
		await expect(withGuildTheme("1", () => Promise.resolve(resolvedTheme()))).resolves.toEqual(serverTheme);
	});

	/** A theme read once waited ten seconds on a dropped connection and cost the reply its three-second window. */
	it("falls back to the host theme without asking a database that is not connected, is slow or fails", async () => {
		const rows: string[] = [];
		connected.mockReturnValue(false);
		if ((await withGuildTheme("1", () => Promise.resolve(resolvedTheme()))).brand !== hostTheme().brand)
			rows.push("offline");
		if (read.mock.calls.length > 0) rows.push("offline asked");

		connected.mockReturnValue(true);
		read.mockRejectedValueOnce(new Error("boom"));
		if ((await withGuildTheme("1", () => Promise.resolve(resolvedTheme()))).brand !== hostTheme().brand)
			rows.push("failing");

		jest.useFakeTimers();
		read.mockReturnValueOnce(new Promise(() => undefined));
		const slow = withGuildTheme("1", () => Promise.resolve(resolvedTheme()));
		await jest.advanceTimersByTimeAsync(1_000);
		if ((await slow).brand !== hostTheme().brand) rows.push("slow");
		jest.useRealTimers();

		expect(rows).toEqual([]);
	});

	it("uses the host theme outside a server", async () => {
		read.mockClear();
		await expect(withGuildTheme(null, () => Promise.resolve(resolvedTheme()))).resolves.toEqual(hostTheme());
		expect(read).not.toHaveBeenCalled();
	});
});
