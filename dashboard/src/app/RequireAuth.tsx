import { lazy, Suspense, useRef } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { Skeleton } from "@/components/primitives";
import { useMe } from "@/features/auth/useMe";
import { ApiError } from "@/lib/api";

const BlockedPage = lazy(async () => ({ default: (await import("@/features/account/BlockedPage")).BlockedPage }));

/** Not access control: the API refuses too. */
export function RequireAuth(): React.JSX.Element {
	const location = useLocation();
	const me = useMe();
	const wasSignedIn = useRef(false);
	if (me.data) wasSignedIn.current = true;

	if (me.isPending) {
		return (
			<div className="mx-auto flex max-w-5xl flex-col gap-4 p-6">
				<Skeleton className="h-8 w-48" />
				<Skeleton className="h-64 w-full" />
			</div>
		);
	}

	// With the dashboard off the bot has no account routes at all, which the sign-in page explains.
	if (me.isLoadingError && !(me.error instanceof ApiError && me.error.status === 404)) {
		return (
			<main className="mx-auto w-full max-w-3xl p-4 sm:p-6">
				<ErrorState error={me.error} onRetry={() => void me.refetch()} />
			</main>
		);
	}

	if (me.data === null || me.data === undefined) {
		const returnTo = `${location.pathname}${location.search}`;
		const why = wasSignedIn.current ? "&error=ended" : "";
		return <Navigate to={`/sign-in?returnTo=${encodeURIComponent(returnTo)}${why}`} replace />;
	}

	// The API refuses a blocked account everything else, so every signed-in address shows it this one page.
	if (me.data.blacklist) {
		return (
			<Suspense fallback={<Skeleton className="h-64 w-full" />}>
				<BlockedPage user={me.data.user} notice={me.data.blacklist} />
			</Suspense>
		);
	}

	return <Outlet />;
}
