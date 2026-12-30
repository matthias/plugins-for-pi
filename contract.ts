// What the plugin's parts share: the app, the shapes the directory answers in, the owner's object on the server
// (`Directory`), the object the agents' tools call (`AgentDirectory`), and the tools' switches.
import {
	arr,
	bool,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { directoryPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";

export const DirectoryApp = directoryPlugin.app("app");

const orNull = union([nul(), str()]);

/** A plugin as a list shows it. `audit`: -1 not checked, 0 nothing found, 1 a note, 2 and 3 look closer. */
export const Row = obj({
	id: str(),
	name: str(),
	title: str(),
	text: str(),
	author: str(),
	topic: str(),
	glyph: str(),
	hue: int(),
	stars: int(),
	updated: str(),
	licence: orNull,
	version: orNull,
	audit: int(),
	pic: orNull,
	install: orNull,
	brings: int(),
});
export type Row = Static<typeof Row>;

export const Topic = obj({ id: str(), name: str(), glyph: str(), hue: int(), plugins: int() });
export type Topic = Static<typeof Topic>;
export const ListRow = obj({ id: str(), title: str(), text: str(), plugins: int() });
export type ListRow = Static<typeof ListRow>;

export const Start = obj({
	plugins: int(),
	topics: arr(Topic),
	lists: arr(ListRow),
	featured: arr(Row),
	picks: arr(Row),
	map: str(),
});
export type Start = Static<typeof Start>;
export const Found = obj({ total: int(), weak: bool(), more: bool(), plugins: arr(Row) });
export type Found = Static<typeof Found>;
/** What the search field offers while somebody types. `ask` is the text for the field, `own` an author's real name. */
export const Offers = obj({
	authors: arr(obj({ ask: str(), name: str(), own: orNull, plugins: int() })),
	words: arr(str()),
	plugins: arr(obj({ id: str(), title: str(), text: str(), author: str(), glyph: str(), hue: int() })),
});
export type Offers = Static<typeof Offers>;
export const OneList = obj({ title: str(), text: str(), plugins: arr(Row) });

export const Finding = obj({ level: int(), text: str(), means: orNull, file: orNull });
/** Everything the directory knows about one plugin. */
export const Detail = obj({
	row: Row,
	picture: orNull,
	page: str(),
	source: str(),
	npm: orNull,
	issues: int(),
	requires: arr(str()),
	approved: bool(),
	confirmed: bool(),
	installs: union([nul(), int()]),
	/** Where its code is, at the commit the directory checked. */
	code: union([nul(), obj({ repo: str(), path: str(), commit: str() })]),
	/** Whether it installs only as a folder downloaded first. */
	folder: bool(),
	readme: arr(obj({ kind: oneOf("h", "p", "l"), text: str() })),
	checked: union([
		nul(),
		obj({ commit: str(), reach: arr(str()), hosts: arr(str()), packages: int(), findings: arr(Finding) }),
	]),
	similar: arr(Row),
});
export type Detail = Static<typeof Detail>;

/** Whether installs are counted: nobody asked yet, or the owner's answer. Only "yes" sends anything. */
export const Share = oneOf("unasked", "yes", "no");
export type Share = Static<typeof Share>;

export const Sort = oneOf("best", "active", "updated", "new", "stars");
export type Sort = Static<typeof Sort>;

const Id = str({ min: 3, max: 200 });
const Search = obj({
	q: str({ max: 300 }),
	topic: opt(str({ max: 40 })),
	sort: opt(Sort),
	page: opt(int({ min: 1, max: 99 })),
});

/** The directory for the Pi's owner: the Pi's server asks plugins-for-pi.directory, the page never does. */
export const Directory = directoryPlugin.remote("directory", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { share: Share },
	methods: {
		start: method(obj({}), Start),
		search: method(Search, Found),
		complete: method(obj({ q: str({ max: 300 }) }), Offers),
		list: method(obj({ id: str({ max: 100 }) }), OneList),
		plugin: method(obj({ id: Id }), Detail),
		/** Pictures as data addresses: the page may load none from elsewhere. One that can't be had is left out. */
		pictures: method(obj({ paths: arr(str({ max: 200 })) }), arr(obj({ path: str(), data: str() }))),
		/** Downloads a plugin's folder at the checked commit and answers where it is. Runs none of its code. */
		download: method(obj({ id: Id }), obj({ folder: str() })),
		/** Deletes a download that wasn't installed. */
		discard: method(obj({ id: Id }), obj({})),
		setShare: method(obj({ share: Share }), obj({})),
		/** Tells the directory of an install or a removal, if the owner said yes. */
		count: method(obj({ id: Id, did: oneOf("install", "remove"), version: orNull }), obj({ sent: bool() })),
	},
});

/** The directory for a session's agents: it only reads. */
export const AgentDirectory = directoryPlugin.remote("agent-directory", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: { search: method(Search, Found), plugin: method(obj({ id: Id }), Detail) },
});

/** The agents' tools, a switch each. */
export const TOOLS = ["search", "read"] as const;
export const DirectoryTools = directoryPlugin.thing("tools", toolSwitches(TOOLS, "Plugin Directory"));
