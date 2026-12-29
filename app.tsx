// The app: search with topics and orders, featured plugins and lists to start from, one plugin in full. The search
// runs on the Pi's server; pictures arrive as data, since a Pi page loads nothing from elsewhere.
import { Button, ButtonLink, Chip, Heading, Search, SegmentedControl, Text } from "@earendil-works/elanor-react";
import { ControlPlugins, type SourceRow } from "@earendil-works/pi-roam/v1/control";
import {
	type AppProps,
	ArrowBackIcon,
	CheckIcon,
	ErrorLine,
	homePath,
	NotAvailable,
	OpenInNewIcon,
	type PlainAccess,
	type RouteShape,
	useAction,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
	useNarrowViewport,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { PluginsApp, TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import styles from "./app.module.css";
import { type Detail, Directory, DirectoryApp, type Row, type Sort, type Start } from "./contract.ts";
import { InstallSheet, RemoveSheet } from "./install.tsx";
import { messages } from "./messages.ts";
import { directoryPlugin } from "./plugin.ts";
import { type Ask, kept, type Opened, type Shown, setJob, useJob } from "./sheet.ts";

export const DIRECTORY_PAGE = homePath([], DirectoryApp);
export type Dir = PlainAccess<typeof Directory>;
export type Control = PlainAccess<typeof ControlPlugins>;
const DEFAULTS = { kind: "default" } as const;
const SORTS = [
	["best", "sortBest"],
	["new", "sortNew"],
	["updated", "sortUpdated"],
	["stars", "sortStars"],
] as const;

export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** The address names the plugin on screen (`author/name`), or the topic (`~topic/id`) or the map, so the browser's Back works. */
const TOPIC = "~topic/";
const MAP = "~map/all";
export const MAP_PAGE = homePath(MAP.split("/"), DirectoryApp);
export const directoryRoute: RouteShape<string> = {
	parse: ([author, name, ...inner]) =>
		author === undefined
			? { value: "", inner: [] }
			: name === undefined
				? undefined
				: { value: `${author}/${name}`, inner },
	format: (id) => (id === "" ? [] : id.split("/")),
};

export function DirectoryView({ focus, route }: AppProps<string>) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null) return null;
	if (me?.kind === "person" && !me.owner) return <NotAvailable />;
	return (
		<>
			<ToPlugins />
			<Shell route={route} />
		</>
	);
}

/** The way back to Pi's own Plugins page, at the start of the bar on every screen of the app. */
function ToPlugins() {
	const { t } = useMessages(messages);
	const href = useLinkHref();
	return (
		<TitleBarItem id={directoryPlugin.id("to-plugins")}>
			<ButtonLink
				aria-label={t("toPlugins")}
				hierarchy="tertiary"
				href={href(homePath([], PluginsApp))}
				iconStart={<ArrowBackIcon />}
			>
				{t("plugins")}
			</ButtonLink>
		</TitleBarItem>
	);
}

function Shell({ route }: { readonly route: ViewRoute<string> }) {
	const { t } = useMessages(messages);
	const owner = useOwner();
	const directory = useHeld(Directory, owner ? {} : undefined, ["share"]);
	const control = useHeld(ControlPlugins, owner ? {} : undefined, ["plugins", "sources"]);
	if (directory.kind === "failed") return <ErrorLine text={directory.error} />;
	if (control.kind === "failed") return <ErrorLine text={control.error} />;
	if (directory.kind !== "ready" || control.kind !== "ready")
		return <Text className={styles.wait}>{t("loading")}</Text>;
	return (
		<Browse
			control={control.held.plain}
			dir={directory.held.plain}
			more={control.held.data.plugins.moreAfter !== null && control.held.data.plugins.moreAfter !== undefined}
			names={control.held.data.plugins.rows.map((r) => r.manifest?.name ?? "")}
			route={route}
			share={directory.held.data.share}
			sources={control.held.data.sources.rows}
		/>
	);
}

const START: Ask = { q: "", topic: "", sort: "best", list: "" };
/** The search in the middle of Pi's bar with the map beside it: the same on Pi's Plugins page and in the app. */
export function BarSearch(props: {
	readonly value: string;
	readonly onChange: (words: string) => void;
	readonly onSubmit: () => void;
	readonly onMap?: () => void;
	readonly focus?: boolean;
}) {
	const { t } = useMessages(messages);
	const href = useLinkHref();
	return (
		<TitleBarItem id={directoryPlugin.id("find")}>
			<form
				className={styles.barSearch}
				onSubmit={(e) => {
					e.preventDefault();
					props.onSubmit();
				}}
			>
				<Search
					aria-label={t("find")}
					autoFocus={props.focus === true}
					maxLength={300}
					onChange={(e) => props.onChange(e.currentTarget.value)}
					placeholder={t("barHint")}
					value={props.value}
				/>
				<ButtonLink hierarchy="secondary" href={href(MAP_PAGE)} onClick={props.onMap}>
					{t("map")}
				</ButtonLink>
			</form>
		</TitleBarItem>
	);
}

/** Has the app open with a search, asked for on another page. */
export function askFor(q: string): void {
	kept.ask = { ...START, q };
	kept.found = undefined;
	kept.scroll = 0;
}

function Browse(props: {
	readonly dir: Dir;
	readonly control: Control;
	readonly names: readonly string[];
	readonly sources: readonly SourceRow[];
	readonly more: boolean;
	readonly share: "unasked" | "yes" | "no";
	readonly route: ViewRoute<string>;
}) {
	const { dir, control, sources, share, route } = props;
	const topic = route.value.startsWith(TOPIC) ? route.value.slice(TOPIC.length) : "";
	const onMap = route.value === MAP;
	const id = topic === "" && !onMap ? route.value : "";
	const { t } = useMessages(messages);
	const load = useAction(dir);
	const next = useAction(dir);
	const save = useAction(dir);
	const window = useAction(control);
	const [start, setStart] = useState<Start | undefined>(kept.start);
	const [ask, setAsk] = useState<Ask>(kept.ask ?? START);
	const [typed, setTyped] = useState(kept.ask?.q ?? "");
	const [found, setFound] = useState<Shown | undefined>(kept.found);
	const [last, setOpen] = useState<Opened | undefined>(kept.open);
	const open = last?.row.id === id ? last : undefined;
	const job = useJob();
	const pictures = usePictures(dir);
	const [four, setFour] = useState(kept.four);
	const [tops, setTops] = useState(kept.tops ?? []);
	const topics = useAction(dir);
	const narrow = useNarrowViewport();
	const root = useRef<HTMLDivElement>(null);
	const asked = useRef(0);

	// Pi hands its plugins out a window at a time; what is installed is only known once all are here.
	const moreNow = useRef(() => {});
	useLayoutEffect(() => {
		moreNow.current = () => void window.run((ctx) => control.more(ctx));
	});
	const known = props.names.length;
	// biome-ignore lint/correctness/useExhaustiveDependencies: the next window once the last one arrived (`known`).
	useEffect(() => {
		if (props.more) moreNow.current();
	}, [props.more, known]);
	const installed = useMemo(() => new Set(props.names), [props.names]);

	const run = useRef<(a: Ask) => void>(() => {});
	useLayoutEffect(() => {
		run.current = (a) => {
			const mine = ++asked.current;
			void load.overlap(async (ctx) => {
				if (start === undefined) void dir.start({}, ctx).then(setStart, () => {});
				const got =
					a.list !== ""
						? await dir.list({ id: a.list }, ctx).then((l) => ({
								total: l.plugins.length,
								weak: false,
								more: false,
								plugins: l.plugins,
								page: 1,
								title: l.title,
								about: l.text,
							}))
						: {
								...(await dir.search(
									{ q: a.q, sort: a.sort, ...(a.topic === "" ? {} : { topic: a.topic }) },
									ctx,
								)),
								page: 1,
							};
				if (mine === asked.current) setFound(got);
			});
		};
	});
	useEffect(() => run.current(ask), [ask]);
	// a topic comes from the address; a plugin on screen leaves what lies under it alone
	useEffect(() => {
		if (id !== "" || onMap) return;
		if (topic !== "") setTyped("");
		setAsk((a) => (a.list === topic ? a : topic === "" ? { ...a, list: "" } : { ...START, list: topic }));
	}, [id, onMap, topic]);
	const leaveTopic = useRef(() => {});
	useLayoutEffect(() => {
		leaveTopic.current = () => {
			if (topic !== "") route.replace("");
		};
	});
	// the search follows the typing, a moment behind it
	useEffect(() => {
		const q = typed.trim();
		const timer = setTimeout(() => {
			if (q !== "") leaveTopic.current();
			setAsk((a) => (a.q === q ? a : { ...a, q, list: "" }));
		}, 250);
		return () => clearTimeout(timer);
	}, [typed]);

	// Pi draws the page anew when a plugin comes or goes: remember where the person was
	useEffect(() => {
		kept.ask = ask;
		kept.found = found;
		kept.start = start;
		kept.open = last;
	}, [ask, found, last, start]);
	const shown = found?.plugins;
	const { want } = pictures;
	useEffect(() => want([...(shown ?? []), ...(start?.featured ?? [])].map((r) => r.pic)), [shown, start, want]);

	// two topics to look into, others on the next visit
	const lookInto = useRef((_s: Start) => {});
	useLayoutEffect(() => {
		lookInto.current = (from) =>
			void topics.overlap(async (ctx) => {
				const two = mixed(from.lists).slice(0, 2);
				const got = await Promise.all(
					two.map(async (l) => ({
						id: l.id,
						title: l.title,
						plugins: (await dir.list({ id: l.id }, ctx)).plugins,
					})),
				);
				kept.tops = got;
				setTops(got);
			});
	});
	useEffect(() => {
		if (start !== undefined && kept.tops === undefined) lookInto.current(start);
	}, [start]);
	useEffect(() => want(tops.flatMap((x) => x.plugins.slice(0, 4).map((p) => p.pic))), [tops, want]);

	const show = (row: Row) => {
		const pane = scroller(root.current);
		if (id === "") kept.scroll = pane?.scrollTop ?? 0;
		kept.fromMap = false;
		setOpen({ row });
		route.go(row.id);
	};
	const back = () => route.go(kept.fromMap && !onMap ? MAP : ask.list === "" ? "" : TOPIC + ask.list);
	useLayoutEffect(() => {
		scroller(root.current)?.scrollTo(0, id === "" ? kept.scroll : 0);
	}, [id]);
	const read = useRef((_id: string) => {});
	useLayoutEffect(() => {
		read.current = (one) =>
			void load.overlap(async (ctx) => {
				const detail = await dir.plugin({ id: one }, ctx);
				setOpen((o) =>
					o === undefined || o.row.id === one || o.detail !== undefined ? { row: detail.row, detail } : o,
				);
				want([detail.picture, ...detail.similar.map((s) => s.pic)]);
			});
	});
	const missing = id !== "" && open?.detail === undefined;
	useEffect(() => {
		if (missing) read.current(id);
	}, [id, missing]);

	const act = (row: Row, detail?: Detail) => {
		if (installed.has(row.name))
			return (
				<Chip.Root semantic="positive" variant="soft">
					<Chip.Icon>
						<CheckIcon />
					</Chip.Icon>
					<Chip.Label>{t("installed")}</Chip.Label>
				</Chip.Root>
			);
		return (
			<Button
				aria-label={t("installTitle", row.title)}
				hierarchy={detail === undefined ? "secondary" : "primary"}
				onClick={(e) => {
					e.stopPropagation();
					setJob({ kind: "install", row, step: "new" });
				}}
			>
				{t("install")}
			</Button>
		);
	};
	const card = (row: Row) => (
		<PluginRow act={act(row)} key={row.id} onOpen={() => show(row)} picture={pictures.of(row.pic)} row={row} />
	);
	const fresh = ask.q === "" && ask.topic === "" && ask.list === "" && ask.sort === "best";
	const shuffle = () => {
		if (start === undefined) return;
		for (const p of four ?? start.featured.slice(0, 4)) kept.seen.add(p.id);
		const every = [...start.featured, ...start.picks];
		let rest = every.filter((p) => !kept.seen.has(p.id));
		if (rest.length < 4) {
			// all were shown: from the beginning, without the four on screen
			kept.seen = new Set((four ?? []).map((p) => p.id));
			rest = every.filter((p) => !kept.seen.has(p.id));
		}
		const next = mixed(rest).slice(0, 4);
		kept.four = next;
		setFour(next);
		want(next.map((p) => p.pic));
	};
	const shots = (rows: readonly Row[]) => (
		<div className={styles.cards}>
			{rows.map((row) => (
				<button className={styles.card} key={row.id} onClick={() => show(row)} type="button">
					<span className={styles.shot}>
						{pictures.of(row.pic) ? (
							<img alt="" src={pictures.of(row.pic)} />
						) : (
							<Glyph hue={row.hue} path={row.glyph} />
						)}
					</span>
					<b>{row.title}</b>
					<span className={styles.quiet}>{row.text}</span>
				</button>
			))}
		</div>
	);
	const keepPlace = () => {
		if (route.value === "") kept.scroll = scroller(root.current)?.scrollTop ?? 0;
	};
	// a search begun beside a plugin, a topic or the map shows its results
	const toResults = () => {
		kept.scroll = 0;
		if (route.value !== "") route.go("");
	};
	const bar = narrow ? null : (
		<BarSearch
			focus={route.value === ""}
			onChange={(words) => {
				setTyped(words);
				toResults();
			}}
			onMap={keepPlace}
			onSubmit={toResults}
			value={typed}
		/>
	);
	const source = job && sources.find((s) => (s.plugins as readonly string[]).includes(job.row.name));

	if (onMap)
		return (
			<>
				{bar}
				<div className={styles.map} data-plugin-directory="" ref={root}>
					<div>
						<Button density="compact" hierarchy="tertiary" iconStart={<ArrowBackIcon />} onClick={back}>
							{t("back")}
						</Button>
					</div>
					<ErrorLine text={load.error} />
					{start === undefined ? (
						load.error === undefined ? (
							<Text className={styles.quiet}>{t("loading")}</Text>
						) : null
					) : (
						<SpaceMap
							address={start.map}
							onOpen={(one) => {
								kept.fromMap = true;
								route.go(one);
							}}
							title={t("mapTitle")}
						/>
					)}
				</div>
			</>
		);
	return (
		<>
			{bar}
			<div className={styles.app} data-plugin-directory="" ref={root}>
				{id !== "" && open === undefined ? (
					<>
						<div>
							<Button density="compact" hierarchy="tertiary" iconStart={<ArrowBackIcon />} onClick={back}>
								{t("back")}
							</Button>
						</div>
						<ErrorLine text={load.error} />
						{load.error === undefined ? <Text className={styles.quiet}>{t("loading")}</Text> : null}
					</>
				) : open !== undefined ? (
					<One
						act={act}
						back={back}
						detail={open.detail}
						error={load.error}
						installed={installed.has(open.row.name)}
						onRemove={
							sources.some((s) => (s.plugins as readonly string[]).includes(open.row.name))
								? () => setJob({ kind: "remove", row: open.row, step: "new" })
								: undefined
						}
						picture={open.detail && pictures.of(open.detail.picture)}
						row={open.row}
						similar={open.detail?.similar.map(card)}
					/>
				) : (
					<>
						<div className={styles.head}>
							{narrow ? (
								<div className={styles.find}>
									<Search
										aria-label={t("searchHint")}
										autoFocus
										className={styles.field}
										maxLength={300}
										onChange={(e) => setTyped(e.currentTarget.value)}
										placeholder={t("searchHint")}
										value={typed}
									/>
									<Button
										hierarchy="secondary"
										onClick={() => {
											keepPlace();
											route.go(MAP);
										}}
									>
										{t("map")}
									</Button>
								</div>
							) : null}
							<div className={styles.topics}>
								<Topic
									on={ask.topic === "" && ask.list === ""}
									onClick={() => {
										leaveTopic.current();
										setAsk((a) => ({ ...a, topic: "", list: "" }));
									}}
								>
									{t("all")}
								</Topic>
								{start?.topics.map((x) => (
									<Topic
										key={x.id}
										on={ask.topic === x.id}
										onClick={() => {
											leaveTopic.current();
											setAsk((a) => ({ ...a, topic: a.topic === x.id ? "" : x.id, list: "" }));
										}}
									>
										<Glyph hue={x.hue} path={x.glyph} plain />
										{x.name}
									</Topic>
								))}
							</div>
						</div>
						<ErrorLine text={load.error} />
						{fresh && start !== undefined && start.featured.length > 0 ? (
							<section>
								<div className={styles.beside}>
									<Heading level={2} size={5}>
										{t("featured")}
									</Heading>
									{start.featured.length + start.picks.length > 4 ? (
										<Button
											density="compact"
											hierarchy="tertiary"
											iconStart={<ShuffleIcon />}
											onClick={shuffle}
										>
											{t("shuffle")}
										</Button>
									) : null}
								</div>
								{shots(four ?? start.featured.slice(0, 4))}
							</section>
						) : null}
						{fresh
							? tops.map((x) => (
									<section key={x.id}>
										<div className={styles.bar}>
											<Heading level={2} size={5}>
												{x.title}
											</Heading>
											<Button density="compact" hierarchy="tertiary" onClick={() => route.go(TOPIC + x.id)}>
												{t("wholeTopic")}
											</Button>
										</div>
										{shots(x.plugins.slice(0, 4))}
									</section>
								))
							: null}
						{ask.list !== "" && start !== undefined && start.lists.length > 0 ? (
							<section>
								<Heading level={2} size={5}>
									{t("lists")}
								</Heading>
								<div className={styles.topics}>
									{start.lists.map((l) => (
										<Topic
											key={l.id}
											on={ask.list === l.id}
											onClick={() => route.go(ask.list === l.id ? "" : TOPIC + l.id)}
										>
											{l.title} <span className={styles.quiet}>{l.plugins}</span>
										</Topic>
									))}
								</div>
							</section>
						) : null}
						<section aria-busy={load.pending}>
							<div className={styles.bar}>
								<div>
									<Heading level={2} size={5}>
										{found?.title ?? (found ? t("found", found.total) : t("plugins"))}
									</Heading>
									{found?.about ? <Text className={styles.quiet}>{found.about}</Text> : null}
								</div>
								{ask.list === "" ? (
									<SegmentedControl.Root
										aria-label={t("sortLabel")}
										density="compact"
										onValueChange={(v) => v[0] !== undefined && setAsk((a) => ({ ...a, sort: v[0] as Sort }))}
										value={[ask.sort]}
									>
										{SORTS.map(([id, word]) => (
											<SegmentedControl.Item key={id} value={id}>
												{t(word)}
											</SegmentedControl.Item>
										))}
									</SegmentedControl.Root>
								) : null}
							</div>
							{found === undefined && load.error === undefined ? (
								<Text className={styles.quiet}>{t("loading")}</Text>
							) : null}
							{found?.weak && found.plugins.length > 0 ? (
								<Text className={styles.quiet}>{t("weak")}</Text>
							) : null}
							{found?.plugins.length === 0 ? <Text className={styles.quiet}>{t("none")}</Text> : null}
							<ul className={styles.rows}>{found?.plugins.map(card)}</ul>
							{found?.more ? (
								<Button
									onClick={() =>
										void next.run(async (ctx) => {
											const mine = asked.current;
											const got = await dir.search(
												{
													q: ask.q,
													sort: ask.sort,
													page: found.page + 1,
													...(ask.topic === "" ? {} : { topic: ask.topic }),
												},
												ctx,
											);
											if (mine === asked.current)
												setFound({
													...got,
													page: found.page + 1,
													plugins: [
														...found.plugins,
														...got.plugins.filter((p) => !found.plugins.some((o) => o.id === p.id)),
													],
												});
										})
									}
									pending={next.pending}
								>
									{t("more")}
								</Button>
							) : null}
							<ErrorLine text={next.error} />
						</section>
						<footer className={styles.foot}>
							<Text className={styles.quiet}>{t("independent")}</Text>
							<div className={styles.foot2}>
								<Text className={styles.quiet}>{t(share === "yes" ? "countOn" : "countOff")}</Text>
								<Button
									density="compact"
									hierarchy="tertiary"
									onClick={() =>
										void save.run((ctx) => dir.setShare({ share: share === "yes" ? "no" : "yes" }, ctx))
									}
									pending={save.pending}
								>
									{t(share === "yes" ? "countTurnOff" : "countTurnOn")}
								</Button>
							</div>
							<ErrorLine text={save.error} />
						</footer>
					</>
				)}
				{job?.kind === "install" ? (
					<InstallSheet
						control={control}
						dir={dir}
						installed={installed.has(job.row.name)}
						job={job}
						key={job.row.id}
						share={share}
					/>
				) : null}
				{job?.kind === "remove" ? (
					<RemoveSheet
						control={control}
						dir={dir}
						installed={installed.has(job.row.name)}
						job={job}
						source={source}
					/>
				) : null}
			</div>
		</>
	);
}

/** The site's map in a frame: the page of another origin, which only says what was chosen on it. */
function SpaceMap(props: { readonly address: string; readonly title: string; readonly onOpen: (id: string) => void }) {
	const { address, title, onOpen } = props;
	const frame = useRef<HTMLIFrameElement>(null);
	const [src] = useState(() => address + (kept.map ? `#${kept.map}` : ""));
	const { t } = useMessages(messages);
	const [blocked, setBlocked] = useState(false);
	const open = useRef(onOpen);
	useLayoutEffect(() => {
		open.current = onOpen;
	});
	// a page that was open before the plugin came keeps its old rules for frames until it is loaded again
	useLayoutEffect(() => {
		const origin = new URL(address).origin;
		const refused = (e: SecurityPolicyViolationEvent) => {
			if (e.effectiveDirective === "frame-src" && e.blockedURI.startsWith(origin)) setBlocked(true);
		};
		document.addEventListener("securitypolicyviolation", refused);
		return () => document.removeEventListener("securitypolicyviolation", refused);
	}, [address]);
	useEffect(() => {
		const origin = new URL(address).origin;
		const hear = (e: MessageEvent) => {
			if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
			const said = e.data as { readonly at?: unknown; readonly open?: unknown } | null;
			if (typeof said?.at === "string") kept.map = said.at.slice(0, 200);
			if (typeof said?.open === "string" && /^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(said.open))
				open.current(said.open);
		};
		globalThis.addEventListener("message", hear);
		return () => globalThis.removeEventListener("message", hear);
	}, [address]);
	if (blocked)
		return (
			<div className={styles.reload}>
				<Text>{t("mapReload")}</Text>
				<Button hierarchy="primary" onClick={() => globalThis.location.reload()}>
					{t("reload")}
				</Button>
			</div>
		);
	return (
		<iframe
			ref={frame}
			referrerPolicy="no-referrer"
			sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
			src={src}
			title={title}
		/>
	);
}

function Topic({
	on,
	onClick,
	children,
}: {
	readonly on: boolean;
	readonly onClick: () => void;
	readonly children: ReactNode;
}) {
	return (
		<button aria-pressed={on} className={styles.topic} onClick={onClick} type="button">
			{children}
		</button>
	);
}

export function Glyph({ path, hue, plain }: { readonly path: string; readonly hue: number; readonly plain?: boolean }) {
	return (
		<span className={plain ? styles.icon : styles.tile} ref={(e) => e?.style.setProperty("--h", String(hue))}>
			<svg aria-hidden="true" viewBox="0 -960 960 960">
				<path d={path} />
			</svg>
		</span>
	);
}

function ago(at: string): string {
	const days = Math.round((Date.now() - Date.parse(at)) / 864e5);
	if (Number.isNaN(days)) return "";
	const f = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
	return days < 1
		? "today"
		: days < 14
			? f.format(-days, "day")
			: days < 60
				? f.format(-Math.round(days / 7), "week")
				: f.format(-Math.round(days / 30), "month");
}

function PluginRow({
	row,
	act,
	picture,
	onOpen,
}: {
	readonly row: Row;
	readonly act: ReactNode;
	readonly picture: string | undefined;
	readonly onOpen: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<li className={styles.row}>
			<Glyph hue={row.hue} path={row.glyph} />
			<div className={styles.words}>
				<button className={styles.name} onClick={onOpen} type="button">
					{row.title}
				</button>{" "}
				<span className={styles.quiet}>{row.author}</span>
				<p>{row.text}</p>
				<span className={styles.facts}>
					{row.stars > 0 ? <span>{t("stars", row.stars)}</span> : null}
					<span>{t("updated", ago(row.updated))}</span>
					{row.install !== null && row.brings > 1 ? <span>{t("brings", row.brings - 1)}</span> : null}
					{row.audit > 1 ? <span className={styles.look}>{t("auditLook")}</span> : null}
				</span>
			</div>
			{picture ? (
				<img alt="" className={styles.thumb} src={picture} />
			) : (
				<span className={styles.thumb} data-empty="" />
			)}
			<div className={styles.act}>{act}</div>
		</li>
	);
}

function One(props: {
	readonly row: Row;
	readonly detail: Detail | undefined;
	readonly picture: string | undefined;
	readonly installed: boolean;
	readonly error: string | undefined;
	readonly act: (row: Row, detail?: Detail) => ReactNode;
	readonly back: () => void;
	readonly onRemove: (() => void) | undefined;
	readonly similar: readonly ReactNode[] | undefined;
}) {
	const { row, detail: d } = props;
	const { t } = useMessages(messages);
	const href = useLinkHref();
	const can = row.install !== null || d?.folder === true;
	const level =
		row.audit < 0 ? "auditNone" : row.audit === 0 ? "auditClear" : row.audit === 1 ? "auditNote" : "auditLook";
	return (
		<article className={styles.one}>
			<div>
				<Button density="compact" hierarchy="tertiary" iconStart={<ArrowBackIcon />} onClick={props.back}>
					{t("back")}
				</Button>
			</div>
			<header className={styles.top}>
				<Glyph hue={row.hue} path={row.glyph} />
				<div>
					<Heading level={1} size={2}>
						{row.title}
					</Heading>
					<Text className={styles.quiet}>{t("by", row.author)}</Text>
				</div>
			</header>
			<Text>{row.text}</Text>
			<div className={styles.buttons}>
				{props.installed || (d !== undefined && can) ? props.act(row, d) : null}
				{props.onRemove ? (
					<Button hierarchy="tertiary" onClick={props.onRemove}>
						{t("remove")}
					</Button>
				) : null}
				{props.installed ? (
					<ButtonLink hierarchy="tertiary" href={href(homePath([], PluginsApp))}>
						{t("manage")}
					</ButtonLink>
				) : null}
				{d?.source ? <Out href={d.source}>{t("github")}</Out> : null}
				{d?.npm ? <Out href={d.npm}>{t("npm")}</Out> : null}
				{d ? <Out href={d.page}>{t("page")}</Out> : null}
			</div>
			<ErrorLine text={props.error} />
			{row.install !== null && !props.installed && row.brings > 1 ? (
				<Text className={styles.quiet}>{t("bringsLong", row.brings - 1)}</Text>
			) : null}
			{d !== undefined && !can && !props.installed ? <Text className={styles.quiet}>{t("cantInstall")}</Text> : null}
			{d === undefined && props.error === undefined ? <Text className={styles.quiet}>{t("loading")}</Text> : null}
			{props.picture ? <img alt="" className={styles.big} src={props.picture} /> : null}
			{d ? (
				<div className={styles.columns}>
					<div className={styles.prose}>
						{d.readme.length > 0 ? (
							<Heading level={2} size={4}>
								{t("about")}
							</Heading>
						) : null}
						{d.readme.map((b, i) =>
							b.kind === "h" ? (
								<h3 key={`${i}${b.text}`}>{b.text}</h3>
							) : (
								<p data-item={b.kind === "l" ? "" : undefined} key={`${i}${b.text}`}>
									{b.text}
								</p>
							),
						)}
					</div>
					<div className={styles.side}>
						<section>
							<Heading level={2} size={4}>
								{t("audit")}
							</Heading>
							<Chip.Root
								semantic={row.audit > 1 ? "warning" : row.audit === 0 ? "positive" : "neutral"}
								variant="soft"
							>
								<Chip.Label>{t(level)}</Chip.Label>
							</Chip.Root>
							{d.checked?.findings.map((f) => (
								<div className={styles.finding} key={f.text + f.file}>
									<p>{f.text}</p>
									{f.means ? <small>{f.means}</small> : null}
									{f.file ? (
										<small>
											<code>{f.file}</code>
										</small>
									) : null}
								</div>
							))}
							{d.checked ? <small className={styles.quiet}>{t("auditScope", d.checked.commit)}</small> : null}
						</section>
						<dl className={styles.dl}>
							{d.checked ? <Fact name={t("reach")}>{d.checked.reach.join(", ") || t("reachNone")}</Fact> : null}
							{d.checked ? <Fact name={t("packages")}>{d.checked.packages || t("packagesNone")}</Fact> : null}
							{d.requires.length > 0 ? <Fact name={t("needs")}>{d.requires.join(", ")}</Fact> : null}
							<Fact name={t("licence")}>{row.licence ?? t("licenceNone")}</Fact>
							{d.installs !== null ? <Fact name={t("installs")}>{d.installs}</Fact> : null}
						</dl>
					</div>
				</div>
			) : null}
			{props.similar && props.similar.length > 0 ? (
				<section>
					<Heading level={2} size={4}>
						{t("similar")}
					</Heading>
					<ul className={styles.rows}>{props.similar}</ul>
				</section>
			) : null}
		</article>
	);
}
const Fact = ({ name, children }: { readonly name: string; readonly children: ReactNode }) => (
	<div>
		<dt>{name}</dt>
		<dd>{children}</dd>
	</div>
);
const Out = ({ href, children }: { readonly href: string; readonly children: ReactNode }) => (
	<ButtonLink hierarchy="tertiary" href={href} iconEnd={<OpenInNewIcon />} rel="noreferrer" target="_blank">
		{children}
	</ButtonLink>
);

/** The same things in an order of chance. */
const mixed = <T,>(list: readonly T[]): T[] =>
	list
		.map((x) => [Math.random(), x] as const)
		.sort(([a], [b]) => a - b)
		.map(([, x]) => x);

/** Material Symbols' “shuffle” (Apache 2.0), which Pi's own icons lack. */
const ShuffleIcon = () => (
	<svg aria-hidden="true" fill="currentColor" height="1em" viewBox="0 -960 960 960" width="1em">
		<path d="M606-160q-13 0-21.5-8.5T576-190q0-13 8.5-21.5T606-220h90L543-372q-9-9-9-21t9-21q9-9 21.5-9.5T586-415l154 153v-91q0-13 8.5-21.5T770-383q13 0 21.5 8.5T800-353v163q0 13-8.5 21.5T770-160H606Zm-436-10q-9-9-9-21t9-21l528-528h-92q-13 0-21.5-8.5T576-770q0-13 8.5-21.5T606-800h164q13 0 21.5 8.5T800-770v163q0 13-8.5 21.5T770-577q-13 0-21.5-8.5T740-607v-90L212-169q-9 9-21 8.5t-21-9.5Zm-1-579q-9-9-9-21.5t9-21.5q9-9 21-9t21 9l205 205q9 9 9.5 21t-8.5 21q-9 9-21.5 9t-21.5-9L169-749Z" />
	</svg>
);

/** The part of the page that scrolls around `e`. */
function scroller(e: HTMLElement | null): HTMLElement | null {
	for (let p = e?.parentElement ?? null; p !== null; p = p.parentElement)
		if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
	return null;
}

/** Pictures by path, asked for in small groups, each once. */
function usePictures(dir: Dir) {
	const get = useAction(dir);
	const [have, setHave] = useState<ReadonlyMap<string, string>>(() => new Map(kept.pictures));
	const asked = useRef(new Set<string>(kept.pictures.keys()));
	const now = useRef((_paths: string[]) => {});
	useLayoutEffect(() => {
		now.current = (paths) =>
			void get.overlap(async (ctx) => {
				const got = await dir.pictures({ paths }, ctx);
				for (const g of got) kept.pictures.set(g.path, g.data);
				setHave((h) => new Map([...h, ...got.map((g) => [g.path, g.data] as const)]));
			});
	});
	const want = useCallback((paths: readonly (string | null)[]) => {
		const list = [...new Set(paths)].filter((p): p is string => p !== null && !asked.current.has(p));
		for (const p of list) asked.current.add(p);
		for (let i = 0; i < list.length; i += 6) now.current(list.slice(i, i + 6));
	}, []);
	return { want, of: (path: string | null) => (path === null ? undefined : have.get(path)) };
}
