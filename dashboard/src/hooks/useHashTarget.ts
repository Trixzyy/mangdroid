import { useEffect } from "react";
import { useLocation } from "react-router";
import { prefersReducedMotion } from "@/hooks/usePrefersReducedMotion";

/** `ready` turns true once what the address points at is on the page, for content that loads after it. */
export function useHashTarget(ready = true): void {
	const { hash, key } = useLocation();

	useEffect(() => {
		if (hash === "" || !ready) return;

		// The target needs `tabIndex={-1}`, or focus stays in the sidebar while the page scrolls.
		const target = document.getElementById(hash.slice(1));
		if (target === null) return;

		target.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
		target.focus({ preventScroll: true });
		// `key` changes on every navigation, including a repeat click of the current link.
	}, [hash, key, ready]);
}
