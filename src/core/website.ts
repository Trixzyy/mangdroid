/** The website's public address, for the screens that link to it without a client to ask. */

let address: string | null = null;

export function setWebsite(url: string | null): void {
	address = url === null ? null : url.replace(/\/+$/, "");
}

/** The full address of a page, or null when members have no website to open. */
export function websitePage(path: string): string | null {
	return address === null ? null : `${address}${path}`;
}
