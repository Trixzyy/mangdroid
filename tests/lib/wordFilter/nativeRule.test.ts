import { AutoModerationRuleTriggerType, DiscordAPIError, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { NATIVE_LIMITS, nativeRuleName, nativeRuleShape, syncNativeRule } from "@lib/wordFilter/nativeRule.util";
import { WORD_FILTER_DEFAULTS, type WordFilterFields } from "@testify/shared";

const BOT = "200000000000000001";

function guildWith(rules: object[], held: bigint[] = [PermissionFlagsBits.ManageGuild]) {
	const create = jest.fn(() => Promise.resolve({}));
	return {
		create,
		guild: {
			members: { me: { id: BOT, permissions: new PermissionsBitField(held) } },
			autoModerationRules: {
				fetch: jest.fn(() => Promise.resolve(new Map(rules.map((rule, i) => [String(i), rule])))),
				create,
			},
		},
	};
}

function ours(overrides: object = {}) {
	return {
		creatorId: BOT,
		name: nativeRuleName(),
		triggerType: AutoModerationRuleTriggerType.Keyword,
		edit: jest.fn(() => Promise.resolve()),
		delete: jest.fn(() => Promise.resolve()),
		...overrides,
	};
}

const on: WordFilterFields = { ...WORD_FILTER_DEFAULTS, nativeSync: true };

describe("the word filter's AutoMod copy", () => {
	it("stays inside Discord's caps for one keyword rule, and only wildcards roots no innocent word holds", () => {
		const shape = nativeRuleShape({
			...on,
			allowWords: Array.from({ length: 150 }, (_, i) => `Word${String(i)}`),
			exemptRoleIds: Array.from({ length: 30 }, (_, i) => String(i)),
		});

		expect(shape.allowList.length).toBe(NATIVE_LIMITS.allowList);
		expect(shape.allowList).toContain("scunthorpe");
		expect(shape.exemptRoles.length).toBe(NATIVE_LIMITS.roles);
		expect(shape.keywordFilter).toContain("coon");
		expect(shape.keywordFilter).not.toContain("coon*");
		expect(shape.keywordFilter.every((word) => word.length <= 60)).toBe(true);
	});

	it("makes the rule once it is wanted, and edits the one it made rather than making another", async () => {
		const fresh = guildWith([ours({ creatorId: "someone else" })]);
		expect(await syncNativeRule(fresh.guild as never, on)).toBe("made");
		expect(fresh.create).toHaveBeenCalledWith(
			expect.objectContaining({ triggerType: AutoModerationRuleTriggerType.Keyword, enabled: true }),
		);

		const rule = ours();
		const kept = guildWith([rule]);
		expect(await syncNativeRule(kept.guild as never, on)).toBe("updated");
		expect(rule.edit).toHaveBeenCalled();
		expect(kept.create).not.toHaveBeenCalled();
	});

	it("takes its rule down when switched off or when the slur list is off, and touches nothing else", async () => {
		const rule = ours();
		const other = ours({ creatorId: "someone else", delete: jest.fn() });
		const { guild } = guildWith([other, rule]);

		expect(await syncNativeRule(guild as never, { ...on, slurs: false })).toBe("removed");
		expect(rule.delete).toHaveBeenCalled();
		expect(other.delete).not.toHaveBeenCalled();
		expect(await syncNativeRule(guildWith([]).guild as never, WORD_FILTER_DEFAULTS)).toBe("unchanged");
	});

	it("says what stopped it rather than failing: no Manage Server, or Discord refusing the rule", async () => {
		expect(await syncNativeRule(guildWith([], []).guild as never, on)).toBe("missingPermission");

		const refused = guildWith([]);
		refused.create.mockRejectedValueOnce(
			new DiscordAPIError({ code: 30035, message: "Maximum rules" }, 30035, 400, "POST", "/x", {}),
		);
		expect(await syncNativeRule(refused.guild as never, on)).toBe("refused");
	});
});
