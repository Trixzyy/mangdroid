import { inboxCount } from "@testify/shared";
import { CountBadge } from "@/app/layout/CountBadge";
import { useInbox } from "@/features/inbox/useInbox";

export function InboxBadge({ guildId, expanded }: { guildId: string; expanded: boolean }): React.JSX.Element {
	const inbox = useInbox(guildId);
	return <CountBadge count={inbox.data === undefined ? 0 : inboxCount(inbox.data)} expanded={expanded} />;
}
