/** What somebody with no account here yet reads under a screen of zeros; the first thing that pays opens one. */
export function startHint(dailyOnPanel = false): string {
	const daily = dailyOnPanel ? "Claim your daily below" : "Claim your `/daily`";
	return `New here? ${daily} or try \`/work\` to earn your first mesos. \`/quests first-steps\` shows what comes next.`;
}
