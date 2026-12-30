import { type Gift, type GiftChoice } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { GiftPicker, RowActions, SettingRows } from "@/components/form";
import { Button } from "@/components/primitives";
import { giftReady, giftText } from "@/lib/gifts";

export function GiftCard({
	choices,
	busy,
	onGive,
}: {
	choices: GiftChoice[];
	busy: boolean;
	onGive: (gift: Gift, done: () => void) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [gift, setGift] = useState<Gift | null>(null);
	const [given, setGiven] = useState<string | null>(null);

	return (
		<SettingRows title={t("gifts.title")} description={t("gifts.body")}>
			<GiftPicker
				id="member"
				choices={choices}
				value={gift}
				onChange={(next) => {
					setGift(next);
					setGiven(null);
				}}
			/>
			<RowActions>
				<Button
					variant="secondary"
					disabled={!giftReady(gift, choices) || busy}
					onClick={() => {
						if (gift === null) return;
						const name = giftText(gift, choices, t);
						onGive(gift, () => {
							setGift(null);
							setGiven(name);
						});
					}}
				>
					{t("gifts.give")}
				</Button>
				<p role="status" className="text-muted-foreground text-sm">
					{given !== null && t("gifts.given", { name: given })}
				</p>
			</RowActions>
		</SettingRows>
	);
}
