import { type Context } from "hono";
import { type ApiBindings } from "@api/context";
import { fetchMfa } from "@api/discord";
import { ApiProblem, notFound, unauthorised } from "@api/errors";
import { requireOauth } from "@api/oauth";
import { usableToken } from "@api/routes/auth";
import { MINUTE_MS } from "@config/constants";
import { AnswerProblemsError, type Applicant, FormChangedError, ReviewRefusal } from "@lib/applications";
import { TimedCache } from "@lib/infra";

/** What the applications routes share: who is asking, and their refusals as the statuses the pages branch on. */

export function applicantOf(context: Context<ApiBindings>): Applicant {
	const session = context.get("session");
	if (session === undefined) throw unauthorised();
	return { id: session.userId, username: session.username, avatar: session.avatar };
}

/** Kept a few minutes, so moving through the form is not a request to Discord on every step. */
const mfaAnswers = new TimedCache<boolean | null>(5 * MINUTE_MS, 10_000);

export function clearMfaAnswers(): void {
	mfaAnswers.clear();
}

/** Asked only when a server's rules need it, with the reader's own sign-in, and never stored. */
export function mfaReader(context: Context<ApiBindings>): () => Promise<boolean | null> {
	return async () => {
		const session = context.get("session");
		if (session === undefined) return null;
		return mfaAnswers.get(session.userId, async () => fetchMfa(await usableToken(requireOauth(context), session)));
	};
}

/** Runs a handler and turns the lib's own refusals into answers the page can tell apart. */
export async function answering<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		if (error instanceof AnswerProblemsError) {
			throw new ApiProblem(
				400,
				"answers",
				error.message,
				error.problems.map((problem) => ({
					path: problem.questionId,
					message: problem.limit === undefined ? problem.code : `${problem.code}:${String(problem.limit)}`,
				})),
			);
		}
		if (error instanceof FormChangedError) throw new ApiProblem(409, "form_changed", error.message);
		if (error instanceof ReviewRefusal) {
			if (error.reason === "level") {
				throw new ApiProblem(403, "review_level", "Your staff level does not reach this part of the review.");
			}
			if (error.reason === "gone") throw notFound("application_not_found", "There is no such application.");
			throw notFound("not_reviewer", "You do not review applications in that server.");
		}
		throw error;
	}
}
