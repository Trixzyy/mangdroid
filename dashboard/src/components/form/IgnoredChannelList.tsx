import { type IgnoredChannels } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { CheckList } from "@/components/form/CheckList";

/** Channels and whole categories to leave out, a category's own channels locked while it is ticked. */
export function IgnoredChannelList({
	label,
	ignored: { channelIds, channels, hidden },
	max,
	locked = false,
	onChange,
}: {
	label: string;
	ignored: IgnoredChannels;
	max: number;
	locked?: boolean;
	onChange: (channelIds: string[]) => void;
}): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<>
			<CheckList
				label={label}
				hint={t("common.ignoredHint")}
				items={channels.map((channel) => {
					const covered =
						channel.parentId !== null && channelIds.includes(channel.parentId) && !channelIds.includes(channel.id);
					const name = channel.category ? t("common.ignoredCategory", { name: channel.name }) : `#${channel.name}`;
					return {
						id: channel.id,
						// Under the name rather than beside it, where a phone leaves the name one letter wide.
						label: covered ? (
							<>
								<span className="block">{name}</span>
								<span className="text-muted-foreground block text-xs">{t("common.ignoredCovered")}</span>
							</>
						) : (
							name
						),
						blocked: locked || covered,
					};
				})}
				value={channelIds}
				max={max - hidden}
				onChange={onChange}
			/>

			{hidden > 0 && <p className="text-muted-foreground text-xs">{t("common.ignoredHidden", { total: hidden })}</p>}
		</>
	);
}
