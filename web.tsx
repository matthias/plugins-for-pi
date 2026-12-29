// The page part: the app, its tile on Home, its command, the tools' switches in Settings, the texts.

import { ButtonLink } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	CheckRow,
	command,
	navigate,
	PiSettings,
	pageHold,
	SearchIcon,
	useCommand,
	useLinkHref,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { PluginsApp, TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { type HomeTileProps, homePart, type PixelGlyph } from "@earendil-works/pi-roam/v1/web/home";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { useLayoutEffect } from "react";
import { DIRECTORY_PAGE, DirectoryView, directoryRoute, useOwner } from "./app.tsx";
import { DirectoryApp, DirectoryTools, TOOLS } from "./contract.ts";
import { messages } from "./messages.ts";
import { directoryPlugin } from "./plugin.ts";

const Open = { id: directoryPlugin.id("open"), title: messages.message("open"), icon: SearchIcon };

/** A magnifier. */
const GLYPH: PixelGlyph = {
	columns: 5,
	cells: [
		[1, 0, "blue"],
		[2, 0, "blue"],
		[0, 1, "blue"],
		[3, 1, "blue"],
		[0, 2, "blue"],
		[3, 2, "blue"],
		[1, 3, "blue"],
		[2, 3, "blue"],
		[4, 4, "coral"],
	],
};

function Tile({ onTile }: HomeTileProps) {
	const { t } = useMessages(messages);
	const owner = useOwner();
	const title = t("title");
	useLayoutEffect(() => onTile(owner ? { title, glyph: GLYPH, path: DIRECTORY_PAGE } : null), [onTile, owner, title]);
	return null;
}

function Commands() {
	useCommand(Open, useOwner() ? () => navigate(DIRECTORY_PAGE) : undefined);
	return null;
}

/** Right below "Plugins" in Pi's Settings, which only owners see. */
function SettingRow() {
	const { t } = useMessages(messages);
	const href = useLinkHref();
	return <ValueRow Icon={SearchIcon} href={href(DIRECTORY_PAGE)} label={t("find")} />;
}

/** The way here from Pi's own Plugins page, which has no place for others: a control in the bar while it is open. */
function OnPluginsPage() {
	const { t } = useMessages(messages);
	const href = useLinkHref();
	const route = useRoute();
	const owner = useOwner();
	if (!owner || route.kind !== "home" || route.app?.app !== PluginsApp) return null;
	return (
		<TitleBarItem id={directoryPlugin.id("find")}>
			<ButtonLink hierarchy="tertiary" href={href(DIRECTORY_PAGE)}>
				<SearchIcon />
				{t("find")}
			</ButtonLink>
		</TitleBarItem>
	);
}

export default defineFacet((_host, self) => {
	appView(self, {
		id: DirectoryApp,
		title: messages.message("title"),
		icon: SearchIcon,
		component: DirectoryView,
		route: directoryRoute,
	});
	homePart(self, { slot: "tile", part: directoryPlugin.id("tile"), component: Tile });
	command(self, Open);
	pageHold(self, Commands);
	pageHold(self, OnPluginsPage);
	self.contribute(PiSettings, [
		{ slot: "this-pi", part: directoryPlugin.id("find"), order: 10.5, component: SettingRow },
	]);
	switchesPage(self, DirectoryTools, {
		makeRow: CheckRow,
		title: messages.message("title"),
		icon: SearchIcon,
		switches: TOOLS,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: { search: { label: messages.message("toolSearch") }, read: { label: messages.message("toolRead") } },
	});
	self.contribute(Translations, messages.translations);
});
