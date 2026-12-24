import { linkScheme, withSafeLinks } from "@lib/tickets/transcriptLinks.util";

describe("withSafeLinks", () => {
	it.each([
		["javascript:alert(1)"],
		["JaVaScRiPt:alert(1)"],
		["java\tscript:alert(1)"],
		["\u0001 javascript:alert(1)"],
		["&#106;avascript:alert(1)"],
		["javascript&#x3a;alert(1)"],
		["data:text/html,hi"],
		["vbscript:msgbox(1)"],
	])("points %j nowhere", (url) => {
		expect(withSafeLinks(`<a href="${url}">x</a><img src="${url}"/>`)).toBe('<a href="#">x</a><img src="#"/>');
	});

	it.each([["https://discord.com/a?b=1&amp;c=2"], ["http://example.com"], ["mailto:a@b.c"], ["#m-1"], ["/relative"]])(
		"leaves %j alone",
		(url) => {
			const html = `<a href="${url}">x</a>`;
			expect(withSafeLinks(html)).toBe(html);
		},
	);

	/** A literal `&#106;` typed by somebody is escaped to `&amp;#106;`, which a browser never reads as a letter. */
	it("reads an escaped ampersand as the text it is", () => {
		const html = '<a href="&amp;#106;avascript:x">x</a>';
		expect(withSafeLinks(html)).toBe(html);
	});
});

describe("linkScheme", () => {
	it("is null for a relative address", () => {
		expect(linkScheme("/tickets")).toBeNull();
		expect(linkScheme("#top")).toBeNull();
	});
});
