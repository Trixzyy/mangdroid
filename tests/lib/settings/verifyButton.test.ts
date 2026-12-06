import verifyButton from "@buttons/verify";
import { strings } from "@config/strings";
import { checkOpenControl } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { getVerifyConfig, isVerified, issueCode } from "@database/repositories/verificationRepository";

jest.mock("@core/checks", () => ({ ...jest.requireActual<object>("@core/checks"), checkOpenControl: jest.fn() }));
jest.mock("@database/repositories/verificationRepository", () => ({
	getVerifyConfig: jest.fn(),
	isVerified: jest.fn(),
	issueCode: jest.fn(() => Promise.resolve("ABC234")),
	getPendingCode: jest.fn(),
	markVerified: jest.fn(),
}));

const ROLE = "300000000000000001";
const USER = "100000000000000001";

function pressed(roles: string[]) {
	const add = jest.fn(() => Promise.resolve());
	const role = { id: ROLE, name: "Verified", position: 1, managed: false, permissions: { any: () => false } };
	const interaction = {
		guild: {
			id: "900000000000000001",
			roles: { cache: new Map([[ROLE, role]]) },
			members: {
				me: { roles: { highest: { position: 10 } } },
				fetch: jest.fn(() => Promise.resolve({ roles: { add } })),
			},
		},
		user: { id: USER },
		member: { roles },
		locale: "en-GB",
		isButton: () => true,
		showModal: jest.fn(() => Promise.resolve()),
		reply: jest.fn(() => Promise.resolve()),
	};
	return { interaction, add };
}

const press = (interaction: unknown) =>
	verifyButton.run(interaction as never, { client: {} as never, action: "start", args: [] });

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(checkOpenControl).mockResolvedValue(null);
	jest.mocked(isVerified).mockResolvedValue(true);
});

describe("pressing Verify", () => {
	/** The record survived the member leaving, so a rejoining member without the role was turned away. */
	it("offers a code to somebody the record remembers but who lacks the role", async () => {
		jest.mocked(getVerifyConfig).mockResolvedValue({ roleId: ROLE, verifiedIds: [USER] } as never);
		const { interaction } = pressed([]);

		await press(interaction);

		expect(issueCode).toHaveBeenCalled();
		expect(interaction.showModal).toHaveBeenCalled();
	});

	it("turns away only somebody who holds the role", async () => {
		jest.mocked(getVerifyConfig).mockResolvedValue({ roleId: ROLE, verifiedIds: [] } as never);
		const { interaction } = pressed([ROLE]);

		await expect(press(interaction)).rejects.toThrow(new UserFacingError(strings.verification.alreadyVerified));
	});

	it("gives the role straight back when the server chose that", async () => {
		jest.mocked(getVerifyConfig).mockResolvedValue({ roleId: ROLE, verifiedIds: [USER], rejoin: "regrant" } as never);
		const { interaction, add } = pressed([]);

		await press(interaction);

		expect(add).toHaveBeenCalledWith(ROLE, expect.any(String));
		expect(interaction.showModal).not.toHaveBeenCalled();
	});
});
