// Most repositories hold several plugins, or hold theirs in a subfolder, which Pi can't install from a git source.
// For those this fetches the repository at exactly the commit the directory checked (a plugin may use files beside its
// own folder) and leaves the installing of the one folder to Pi.
// Nothing of the plugin runs here: no hooks, no submodules, and npm without install scripts.
import { execFile } from "node:child_process";
import { mkdir, readFile, realpath, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Detail } from "./contract.ts";
import { refused } from "./refused.ts";

const run = promisify(execFile);
const there = (p: string) =>
	stat(p).then(
		() => true,
		() => false,
	);

type Code = NonNullable<Detail["code"]>;
/** Checks what the site said before any of it reaches a command or a path. */
export function checkedCode(code: Detail["code"]): Code {
	const ok =
		code !== null &&
		/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/.test(code.repo) &&
		!code.repo.includes("..") &&
		/^[0-9a-f]{40}$/.test(code.commit) &&
		code.path
			.split("/")
			.every(
				(s) =>
					s !== "." &&
					s !== ".." &&
					!s.startsWith("-") &&
					!/[\\\0*?[\]!#\n\r]/.test(s) &&
					(s !== "" || code.path === ""),
			);
	if (!ok) throw refused("The directory doesn’t know this plugin’s folder. Open its page on GitHub instead.");
	return code;
}

const top = (home: string) => path.join(home, "pi-plugins", "directory");
const placeOf = (home: string, code: Code) =>
	path.join(
		top(home),
		`${code.repo.replace("/", "--")}-${code.commit.slice(0, 10)}${code.path ? `-${code.path.replaceAll("/", "-")}` : ""}`,
	);

const git = (args: string[], cwd: string) =>
	run(
		"git",
		[
			"-c",
			"core.hooksPath=/dev/null",
			"-c",
			"protocol.allow=never",
			"-c",
			"protocol.https.allow=always",
			"-c",
			"credential.helper=",
			...args,
		],
		{
			cwd,
			timeout: 90_000,
			maxBuffer: 4e6,
			env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_LFS_SKIP_SMUDGE: "1" },
		},
	);

const doing = new Map<string, Promise<string>>();
/** The plugin's folder on this computer, downloaded unless it is there. */
export function download(home: string, found: Detail["code"], origin = "https://github.com/"): Promise<string> {
	const code = checkedCode(found);
	const place = placeOf(home, code);
	const running = doing.get(place) ?? fetchFolder(place, code, origin).finally(() => doing.delete(place));
	doing.set(place, running);
	return running;
}

async function fetchFolder(place: string, code: Code, origin: string): Promise<string> {
	const folder = path.join(place, code.path);
	if (await there(path.join(folder, "plugin.json"))) return folder;
	const draft = `${place}.part`;
	await rm(draft, { recursive: true, force: true });
	await mkdir(draft, { recursive: true });
	try {
		try {
			await git(["init", "-q"], draft);
			await git(["remote", "add", "origin", `${origin}${code.repo}.git`], draft);
			await git(["fetch", "-q", "--depth", "1", "origin", code.commit], draft);
			await git(["checkout", "-q", "FETCH_HEAD"], draft);
		} catch (error) {
			if ((error as { code?: unknown }).code === "ENOENT")
				throw refused(
					"Git isn’t installed on the computer your Pi runs on. On a Mac, xcode-select --install brings it.",
				);
			throw refused(
				"GitHub didn’t hand out this version. The author may have removed it; try again after the directory’s next round.",
			);
		}
		// a link in the repository must not lead out of it
		const real = await realpath(path.join(draft, code.path)).catch(() => "");
		const base = await realpath(draft);
		if (real !== base && !real.startsWith(base + path.sep))
			throw refused("This plugin’s folder points outside its repository.");
		const manifest = await readFile(path.join(real, "plugin.json"), "utf8").catch(() => null);
		if (manifest === null) throw refused("There is no plugin.json in this folder.");
		const needs = await packages(base, real);
		if (needs !== undefined) {
			try {
				await run(
					"npm",
					[
						(await there(path.join(needs, "package-lock.json"))) ? "ci" : "install",
						"--ignore-scripts",
						"--omit=dev",
						"--omit=peer",
						"--no-audit",
						"--no-fund",
					],
					{ cwd: needs, timeout: 180_000, maxBuffer: 4e6 },
				);
			} catch (error) {
				if ((error as { code?: unknown }).code === "ENOENT")
					throw refused(
						"This plugin needs packages from npm, and npm isn’t installed on the computer your Pi runs on.",
					);
				throw refused("npm couldn’t install the packages this plugin needs.");
			}
		}
		await rm(place, { recursive: true, force: true });
		await rename(draft, place);
		return folder;
	} catch (error) {
		await rm(draft, { recursive: true, force: true });
		throw error;
	}
}

/** Where npm has to run for this folder, if anywhere: at the workspace it belongs to, else at the nearest package.json. */
async function packages(base: string, folder: string): Promise<string | undefined> {
	let nearest: string | undefined;
	let first = true;
	for (let at = folder; ; at = path.dirname(at)) {
		const p = await readFile(path.join(at, "package.json"), "utf8")
			.then((text) => JSON.parse(text) as { dependencies?: object; workspaces?: unknown })
			.catch(() => undefined);
		if (p?.workspaces !== undefined) return at;
		if (p !== undefined && first) {
			first = false;
			if (Object.keys(p.dependencies ?? {}).length > 0) nearest = at;
		}
		if (at === base) return nearest;
	}
}

/** Deletes a download: only ever a folder this file made. */
export async function discard(home: string, found: Detail["code"]): Promise<void> {
	await rm(placeOf(home, checkedCode(found)), { recursive: true, force: true });
}
