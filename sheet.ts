// What is being installed or removed, and what the app shows: kept outside the page's components, because Pi draws its
// whole page anew each time a plugin comes or goes, and that is exactly what happens here in the middle of an install.
import type { SourcePreview } from "@earendil-works/pi-roam/v1/control";
import { useSyncExternalStore } from "react";
import type { Detail, Found, Row, Sort, Start } from "./contract.ts";

export type Ready = Extract<SourcePreview, { kind: "ready" }>;
export type Job = {
	readonly kind: "install" | "remove";
	readonly row: Row;
	readonly step: "new" | "download" | "look" | "ready" | "working" | "done" | "stopped";
	readonly preview?: Ready;
	readonly why?: string;
	readonly restart?: boolean;
	readonly version?: string | null;
	/** Installed, but it did not start. */
	readonly broken?: boolean;
	/** Whether a downloaded folder is still ours to delete. */
	readonly loose?: boolean;
};

let job: Job | undefined;
const listeners = new Set<() => void>();
export function setJob(next: Job | undefined): void {
	job = next;
	for (const l of listeners) l();
}
/** Changes the job if it is still the same one: a late answer must not bring a closed sheet back. */
export function changeJob(row: Row, change: Partial<Job>): void {
	if (job?.row.id === row.id) setJob({ ...job, ...change });
}
export const jobNow = () => job;
export const useJob = () =>
	useSyncExternalStore((l) => {
		listeners.add(l);
		return () => listeners.delete(l);
	}, jobNow);

export type Ask = { readonly q: string; readonly topic: string; readonly sort: Sort; readonly list: string };
export type Shown = Found & { readonly page: number; readonly title?: string; readonly about?: string };
export type Opened = { readonly row: Row; readonly detail?: Detail };
/** Where the person was, for the page drawn anew. */
export const kept: {
	ask?: Ask;
	found?: Shown;
	start?: Start;
	/** The four on show under “Featured”, and those shown before. */
	four?: readonly Row[];
	seen: Set<string>;
	tops?: { readonly id: string; readonly title: string; readonly plugins: readonly Row[] }[];
	open?: Opened;
	scroll: number;
	/** The view on screen, as the address names it. */
	view?: string;
	/** What was chosen on the map, `author/name` or `@author`. */
	map?: string;
	/** Whether the plugin on screen was opened from the map. */
	fromMap?: boolean;
	pictures: Map<string, string>;
} = {
	scroll: 0,
	seen: new Set(),
	pictures: new Map(),
};
