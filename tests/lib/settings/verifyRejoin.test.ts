import { type GuildMember } from "discord.js";
import {
	forgetVerified,
	getVerifyConfig,
	isVerified,
	type StoredVerifyConfig,
} from "@database/repositories/verificationRepository";
import { forgetVerifiedLeaver, memberHoldsRole, regrantOnJoin, verifyStepFor } from "@lib/settings/verifyActions.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/verificationRepository", () => ({
	forgetVerified: jest.fn(),
	getVerifyConfig: jest.fn(),
	isVerified: jest.fn(() => Promise.resolve(true)),
}));

const GUILD = "900000000000000001";
const ROLE = "300000000000000001";
const MEMBER = "100000000000000001";

function record(overrides: Partial<StoredVerifyConfig> = {}): StoredVerifyConfig {
	return {
		guildId: GUILD,
		channelId: "400000000000000001",
		roleId: ROLE,
		messageId: null,
		verifiedCount: 1,
		createdAt: new Date(),
		updatedAt: new Date(),
		...overrides,
	};
}

function joiner(roleExists = true): { member: GuildMember; add: jest.Mock } {
	const add = jest.fn(() => Promise.resolve());
	const role = { id: ROLE, name: "Verified", position: 1, managed: false, permissions: { any: () => false } };
	const member = {
		id: MEMBER,
		roles: { add },
		guild: {
			id: GUILD,
			roles: { cache: new Map(roleExists ? [[ROLE, role]] : []) },
			members: { me: { roles: { highest: { position: 10 } } } },
		},
	} as unknown as GuildMember;
	return { member, add };
}

describe("what a member pressing Verify gets", () => {
	/** A rejoining member without the role was told they were already verified, because the record outlived them. */
	it("goes by the role, never by the record alone", () => {
		expect(verifyStepFor(false, true, "again")).toBe("verify");
		expect(verifyStepFor(true, false, "again")).toBe("verified");
		expect(verifyStepFor(false, true, "regrant")).toBe("regrant");
		expect(verifyStepFor(false, false, "regrant")).toBe("verify");
	});

	it("reads the role from either shape Discord sends a member in", () => {
		expect(memberHoldsRole({ roles: [ROLE] } as never, ROLE)).toBe(true);
		expect(memberHoldsRole({ roles: { cache: new Map([[ROLE, {}]]) } } as never, ROLE)).toBe(true);
		expect(memberHoldsRole({ roles: [] } as never, ROLE)).toBe(false);
		expect(memberHoldsRole(null, ROLE)).toBe(false);
	});
});

describe("a verified member returning", () => {
	beforeEach(() => {
		jest.mocked(getVerifyConfig).mockReset();
	});

	it("is given the role back when the server chose that", async () => {
		jest.mocked(getVerifyConfig).mockResolvedValue(record({ rejoin: "regrant" }));
		const { member, add } = joiner();

		await regrantOnJoin(createMockClient(), member);

		expect(add).toHaveBeenCalledWith(ROLE, expect.any(String));
	});

	it("is given nothing when the server makes them verify again, or they never verified", async () => {
		const { member, add } = joiner();
		jest.mocked(getVerifyConfig).mockResolvedValueOnce(record());
		await regrantOnJoin(createMockClient(), member);
		jest.mocked(getVerifyConfig).mockResolvedValueOnce(record({ rejoin: "regrant" }));
		jest.mocked(isVerified).mockResolvedValueOnce(false);
		await regrantOnJoin(createMockClient(), member);

		expect(add).not.toHaveBeenCalled();
	});

	/** A deleted role cannot be given, and the host is told why rather than the join failing. */
	it("warns the host instead of failing when the role was deleted", async () => {
		jest.mocked(getVerifyConfig).mockResolvedValue(record({ rejoin: "regrant" }));
		const { member, add } = joiner(false);
		const warn = jest.fn();

		await regrantOnJoin(createMockClient({ logger: { warn } } as never), member);

		expect(add).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/not in this server/));
	});
});

describe("a verified member leaving", () => {
	beforeEach(() => {
		jest.mocked(forgetVerified).mockReset();
	});

	it("is forgotten when the server makes returning members verify again", async () => {
		jest.mocked(getVerifyConfig).mockResolvedValue(record());
		await forgetVerifiedLeaver(GUILD, MEMBER);
		expect(forgetVerified).toHaveBeenCalledWith(GUILD, MEMBER);
	});

	/** Re-granting on return needs to know who verified, so that choice keeps the record. */
	it("is remembered when the server gives the role back", async () => {
		jest.mocked(getVerifyConfig).mockResolvedValueOnce(record({ rejoin: "regrant" }));
		await forgetVerifiedLeaver(GUILD, MEMBER);
		jest.mocked(getVerifyConfig).mockResolvedValueOnce(null);
		await forgetVerifiedLeaver(GUILD, MEMBER);
		expect(forgetVerified).not.toHaveBeenCalled();
	});
});
