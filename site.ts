// The one place that talks to plugins-for-pi.directory. What comes back is somebody else's text: every field is checked and
// cut to a length here, and everything not asked for is dropped.

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { Detail, Found, Offers, Row, Start } from "./contract.ts";
import { refused } from "./refused.ts";

/** Another address and its key, only until the site opens: `{ "site": …, "key": … }`, since an app's Pi gets no variables. */
function preview(): { site?: unknown; key?: unknown } {
	try {
		return JSON.parse(readFileSync(path.join(homedir(), ".pi-plugins.json"), "utf8")) ?? {};
	} catch {
		return {};
	}
}
const early = preview();
const said = (x: unknown) => (typeof x === "string" && x !== "" ? x : undefined);
export const SITE = (process.env.PI_PLUGINS_SITE ?? said(early.site) ?? "https://plugins-for-pi.directory").replace(
	/\/$/,
	"",
);
const KEY = process.env.PI_PLUGINS_KEY ?? said(early.key);
const HEADERS: Record<string, string> = {
	"user-agent": "pi-plugin-directory",
	...(KEY ? { "x-preview-key": KEY } : {}),
};

type Json = Record<string, unknown>;
const is = (x: unknown): x is Json => typeof x === "object" && x !== null && !Array.isArray(x);
const map = (x: unknown): Json => (is(x) ? x : {});
const all = (x: unknown, max: number): Json[] => (Array.isArray(x) ? x.slice(0, max).filter(is) : []);
const words = (x: unknown, max: number): string[] =>
	Array.isArray(x)
		? x
				.slice(0, max)
				.filter((y): y is string => typeof y === "string")
				.map((y) => text(y, 200))
		: [];
const text = (x: unknown, max = 300): string => (typeof x === "string" ? x.slice(0, max) : "");
const maybe = (x: unknown, max = 300): string | null => (typeof x === "string" && x !== "" ? x.slice(0, max) : null);
const whole = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? Math.trunc(x) : 0);
/** An address people may open: web pages only. */
const address = (x: unknown): string | null =>
	typeof x === "string" && /^https?:\/\/[^\s]+$/.test(x) ? x.slice(0, 500) : null;
/** The drawing of an icon: path commands and numbers, nothing else. */
const drawing = (x: unknown): string =>
	typeof x === "string" && x.length < 6000 && /^[MmLlHhVvCcSsQqTtAaZz0-9\s.,-]*$/.test(x) ? x : "";

const row = (x: Json): Row => ({
	id: text(x.id, 200),
	name: text(x.name, 200),
	title: text(x.title, 120),
	text: text(x.text, 600),
	author: text(x.author, 80),
	topic: text(x.topic, 40),
	glyph: drawing(x.glyph),
	hue: whole(x.hue),
	stars: whole(x.stars),
	updated: text(x.updated, 40),
	licence: maybe(x.licence, 60),
	version: maybe(x.version, 60),
	audit: whole(x.audit),
	pic: maybe(x.pic, 200),
	install: maybe(x.install, 300),
	brings: Math.max(1, whole(x.brings)),
});
const rows = (x: unknown, max = 60) =>
	all(x, max)
		.map(row)
		.filter((r) => r.id !== "" && r.title !== "");

async function ask(path: string): Promise<Json> {
	let answer: Response;
	try {
		answer = await fetch(`${SITE}/api/pi${path}`, {
			headers: HEADERS,
			signal: AbortSignal.timeout(15_000),
			redirect: "error",
		});
	} catch {
		throw refused(
			"plugins-for-pi.directory didn’t answer. Check the internet connection of the computer your Pi runs on.",
		);
	}
	// only the directory's own answer means gone: while the site restarts, whatever stands before it says 404 too
	if (answer.status === 404 && answer.headers.get("content-type")?.includes("json"))
		throw refused("This is no longer in the directory.");
	if (answer.status === 429) throw refused("That was a lot at once. Please wait a minute.");
	if (!answer.ok)
		throw refused(`plugins-for-pi.directory has a problem right now (${answer.status}). Try again later.`);
	return map(await answer.json().catch(() => null));
}

let kept: { at: number; start: Start } | undefined;
export async function start(): Promise<Start> {
	if (kept !== undefined && Date.now() - kept.at < 5 * 60_000) return kept.start;
	const x = await ask("/home");
	const answer: Start = {
		plugins: whole(x.plugins),
		topics: all(x.topics, 40).map((t) => ({
			id: text(t.id, 40),
			name: text(t.name, 60),
			glyph: drawing(t.glyph),
			hue: whole(t.hue),
			plugins: whole(t.plugins),
		})),
		lists: all(x.lists, 40).map((l) => ({
			id: text(l.id, 100),
			title: text(l.title, 80),
			text: text(l.text, 300),
			plugins: whole(l.plugins),
		})),
		featured: rows(x.featured, 12),
		picks: rows(x.picks, 120),
		map: `${SITE}/map?in=pi`,
	};
	kept = { at: Date.now(), start: answer };
	return answer;
}

export type Asked = { readonly q: string; readonly topic?: string; readonly sort?: string; readonly page?: number };
export async function search({ q, topic, sort, page }: Asked): Promise<Found> {
	const p = new URLSearchParams({ q, page: String(page ?? 1) });
	if (topic) p.set("topic", topic);
	if (sort && sort !== "best") p.set("sort", sort);
	const x = await ask(`/search?${p}`);
	return { total: whole(x.total), weak: x.weak === true, more: x.more === true, plugins: rows(x.plugins) };
}

const offered = new Map<string, { at: number; offers: Offers }>();
export async function complete(q: string): Promise<Offers> {
	const had = offered.get(q);
	if (had !== undefined && Date.now() - had.at < 5 * 60_000) return had.offers;
	const x = await ask(`/complete?${new URLSearchParams({ q })}`);
	const offers: Offers = {
		authors: all(x.authors, 5)
			.map((a) => ({
				ask: text(a.ask),
				name: text(a.name, 80),
				own: maybe(a.own, 80),
				plugins: whole(a.plugins),
			}))
			.filter((a) => a.ask !== "" && a.name !== ""),
		words: words(x.words, 5).filter((w) => w !== ""),
		plugins: all(x.plugins, 4)
			.map((p) => ({
				id: text(p.id, 200),
				title: text(p.title, 120),
				text: text(p.text, 200),
				author: text(p.author, 80),
				glyph: drawing(p.glyph),
				hue: whole(p.hue),
			}))
			.filter((p) => /^[^/]+\/[^/]+$/.test(p.id) && p.title !== ""),
	};
	if (offered.size >= 200) offered.delete(offered.keys().next().value as string);
	offered.set(q, { at: Date.now(), offers });
	return offers;
}

export async function list(id: string) {
	const x = await ask(`/lists/${encodeURIComponent(id)}`);
	return { title: text(x.title, 80), text: text(x.text, 300), plugins: rows(x.plugins) };
}

export async function plugin(id: string): Promise<Detail> {
	const [owner = "", name = ""] = id.split("/");
	const x = await ask(`/plugins/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`);
	const code = map(x.code);
	const checked = map(x.checked);
	return {
		row: row(x),
		picture: maybe(x.picture, 200),
		page: address(x.page) ?? SITE,
		source: address(x.source) ?? "",
		npm: address(x.npm),
		issues: whole(x.issues),
		requires: words(x.requires, 30),
		approved: x.approved === true,
		confirmed: x.confirmed === true,
		installs: typeof x.installs === "number" ? whole(x.installs) : null,
		code: is(x.code)
			? { repo: text(code.repo, 200), path: text(code.path, 300), commit: text(code.commit, 64) }
			: null,
		folder: is(x.folder),
		readme: (Array.isArray(x.readme) ? x.readme.slice(0, 60) : []).flatMap((b: unknown) =>
			Array.isArray(b) && (b[0] === "h" || b[0] === "p" || b[0] === "l")
				? [{ kind: b[0], text: text(b[1], 2000) } as const]
				: [],
		),
		checked: is(x.checked)
			? {
					commit: text(checked.commit, 12),
					reach: words(checked.reach, 20),
					hosts: words(checked.hosts, 20),
					packages: whole(checked.packages),
					findings: all(checked.findings, 20).map((f) => ({
						level: whole(f.level),
						text: text(f.text),
						means: maybe(f.means),
						file: maybe(f.file),
					})),
				}
			: null,
		similar: rows(x.similar, 6),
	};
}

const pictures = new Map<string, string>();
/** A picture as a data address, or none. */
export async function picture(path: string): Promise<string | undefined> {
	if (!/^\/pic\/\d+-[0-9a-f]{12}(-s)?\.webp$/.test(path)) return undefined;
	const had = pictures.get(path);
	if (had !== undefined) return had;
	try {
		const answer = await fetch(SITE + path, {
			headers: HEADERS,
			signal: AbortSignal.timeout(15_000),
			redirect: "error",
		});
		if (!answer.ok || !answer.headers.get("content-type")?.startsWith("image/webp")) return undefined;
		const bytes = Buffer.from(await answer.arrayBuffer());
		if (bytes.length > 1_500_000 || bytes.toString("latin1", 8, 12) !== "WEBP") return undefined;
		const data = `data:image/webp;base64,${bytes.toString("base64")}`;
		if (pictures.size >= 200) pictures.delete(pictures.keys().next().value as string);
		pictures.set(path, data);
		return data;
	} catch {
		return undefined;
	}
}

/** One install or removal, for the daily total. The caller has the owner's yes. */
export async function count(id: string, did: "install" | "remove", version: string | null): Promise<boolean> {
	try {
		const answer = await fetch(`${SITE}/api/pi/count`, {
			method: "POST",
			headers: { ...HEADERS, "content-type": "application/json" },
			body: JSON.stringify({ id, did, ...(version === null ? {} : { version }) }),
			signal: AbortSignal.timeout(8_000),
			redirect: "error",
		});
		return answer.ok;
	} catch {
		return false; // a count that gets lost is no one's problem
	}
}
