import { LEVEL_LIMITS } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckList, Refusal, RowActions, savingStateOf, SearchField } from "@/components/form";
import { RoleSwatch } from "@/components/form/RoleSwatch";
import { Button } from "@/components/primitives";
import { TabPanel } from "@/features/levelling/components/TabPanel";
import { type TabProps } from "@/features/levelling/levelling.types";
import { rolesNamed, stillExists, withRoles } from "@/features/levelling/levelling.utils";
import { useUpdateCardRoles } from "@/features/levelling/useLevelling";

export function CardsTab({
	guildId,
	roles,
	roleIds,
}: Pick<TabProps, "guildId" | "roles"> & { roleIds: string[] }): React.JSX.Element {
	const { t } = useTranslation();
	const update = useUpdateCardRoles(guildId);
	const [search, setSearch] = useState("");

	const chosen = roleIds.filter((id) => stillExists(id, roles));
	const shown = rolesNamed(roles, search);
	const searching = search.trim() !== "";
	const offered = searching ? shown : roles.filter((role) => role.gradient !== undefined);
	const more = withRoles(chosen, offered);

	return (
		<TabPanel description={t("levelling.cardsBody")} saving={savingStateOf(update.isPending, update.isSuccess)}>
			<RowActions>
				<SearchField
					label={t("levelling.findRole")}
					placeholder={t("levelling.findRole")}
					value={search}
					onChange={setSearch}
					className="w-full md:max-w-md"
				/>
			</RowActions>

			<CheckList
				label={t("levelling.cardRoles")}
				hint={t("levelling.cardRolesHint")}
				// The whole choice is passed whatever the search shows, so ticking one role never drops a hidden one.
				items={shown.map((role) => ({ id: role.id, label: <RoleSwatch {...role} /> }))}
				value={chosen}
				max={LEVEL_LIMITS.maxCardRoles}
				onChange={(next) => {
					update.mutate(next);
				}}
			/>

			{(more.length > chosen.length || chosen.length > 0) && (
				<RowActions>
					{more.length > chosen.length && (
						<Button
							variant="secondary"
							onClick={() => {
								update.mutate(more);
							}}
						>
							{t(searching ? "levelling.addShown" : "levelling.addGradients", {
								count: more.length - chosen.length,
							})}
						</Button>
					)}
					{chosen.length > 0 && (
						<Button
							variant="ghost"
							onClick={() => {
								update.mutate([]);
							}}
						>
							{t("levelling.clearCardRoles")}
						</Button>
					)}
				</RowActions>
			)}

			<Refusal error={update.error} />
		</TabPanel>
	);
}
