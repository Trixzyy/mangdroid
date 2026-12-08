import { refundRetiredCasino } from "@database/repositories/retiredCasinoRepository";
import { refundCasino } from "@jobs/casinoRefunds.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/retiredCasinoRepository", () => ({ refundRetiredCasino: jest.fn() }));

describe("refundCasino", () => {
	it("says what it handed back, and says nothing when nothing was held", async () => {
		const client = createMockClient();
		const info = jest.spyOn(client.logger, "info").mockImplementation(() => undefined);
		jest.mocked(refundRetiredCasino).mockResolvedValueOnce({ hands: 1, rounds: 2, coins: 600 });
		await refundCasino(client);
		expect(info).toHaveBeenCalledWith({ hands: 1, rounds: 2, coins: 600 }, expect.stringContaining("[CASINO]"));

		info.mockClear();
		jest.mocked(refundRetiredCasino).mockResolvedValueOnce({ hands: 0, rounds: 0, coins: 0 });
		await refundCasino(client);
		expect(info).not.toHaveBeenCalled();
	});
});
