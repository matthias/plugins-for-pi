// Installing and removing, through Pi's own steps: Pi looks the source up without running it, shows what is in it,
// and installs only on the owner's press.
import { Button, Text } from "@earendil-works/elanor-react";
import { outcomeUnsettled, recordFailed, type SourceRow } from "@earendil-works/pi-roam/v1/control";
import {
	CheckRow,
	ErrorLine,
	RowList,
	RowNote,
	SheetFrame,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./app.module.css";
import type { Control, Dir } from "./app.tsx";
import type { Share } from "./contract.ts";
import { messages } from "./messages.ts";
import { changeJob, type Job, jobNow, type Ready, setJob } from "./sheet.ts";

type Props = {
	readonly job: Job;
	readonly dir: Dir;
	readonly control: Control;
	readonly share: Share;
	/** Whether the plugin is in this Pi now. */
	readonly installed: boolean;
};

export function InstallSheet({ job, dir, control, share, installed }: Props) {
	const { t } = useMessages(messages);
	const { row, step } = job;
	const load = useAction(dir);
	const look = useAction(control);
	const answer = useAction(dir);
	const [off, setOff] = useState<ReadonlySet<string>>(new Set());

	const begin = async () => {
		let source = row.install;
		if (source === null) {
			changeJob(row, { step: "download" });
			const got = await load.overlap(async (ctx) => (await dir.download({ id: row.id }, ctx)).folder);
			if (got.kind !== "done") return changeJob(row, { step: "stopped", why: got.error });
			source = got.value;
			changeJob(row, { loose: true });
		}
		changeJob(row, { step: "look" });
		const from = source;
		const got = await look.overlap((ctx) => control.lookUp({ source: from }, ctx));
		if (got.kind !== "done") return changeJob(row, { step: "stopped", why: got.error });
		const p = got.value;
		if (p.kind === "ready") {
			// closed meanwhile: nobody waits for it
			if (jobNow()?.row.id !== row.id) return void look.overlap((ctx) => control.cancel({ ticket: p.ticket }, ctx));
			return changeJob(row, {
				step: "ready",
				preview: p,
				version: p.plugins.find((x) => x.name === row.name)?.version ?? row.version,
			});
		}
		changeJob(
			row,
			p.kind === "listed" ? { step: "stopped", why: t("listed"), loose: false } : { step: "stopped", why: p.why },
		);
	};
	const install = async (p: Ready) => {
		changeJob(row, { step: "working" });
		const got = await look.overlap((ctx) =>
			control.install({ ticket: p.ticket, turnOn: p.offered.filter((n) => !off.has(n)) }, ctx),
		);
		if (got.kind !== "done") return changeJob(row, { step: "stopped", why: got.error });
		const a = got.value;
		if (a.kind !== "installed")
			return changeJob(row, { step: "stopped", why: a.kind === "listed" ? t("listed") : a.why });
		const why = outcomeUnsettled(a.outcome)
			? a.outcome.why
			: a.rollout.kind === "owed"
				? a.rollout.why
				: a.rollout.kind === "applied" && a.rollout.record !== null && recordFailed(a.rollout.record)
					? t("notStarted")
					: undefined;
		changeJob(
			row,
			why === undefined
				? { step: "done", restart: a.restartNeeded, loose: false }
				: { step: "stopped", why: t("notRunning", why), loose: false, broken: true },
		);
	};

	const first = useRef(() => {});
	const count = useRef(() => {});
	useLayoutEffect(() => {
		first.current = () => void begin();
		count.current = () =>
			void answer.overlap((ctx) => dir.count({ id: row.id, did: "install", version: job.version ?? null }, ctx));
	});
	useEffect(() => {
		if (step === "new") first.current();
	}, [step]);
	// if the page was drawn anew and the answer got lost with it, Pi's own list says how it went
	useEffect(() => {
		if (step !== "working" || !installed) return;
		const timer = setTimeout(() => changeJob(row, { step: "done", loose: false }), 6000);
		return () => clearTimeout(timer);
	}, [step, installed, row]);
	const counted = useRef(false);
	useEffect(() => {
		if (step !== "done" || share !== "yes" || counted.current || told.has(row.id)) return;
		counted.current = true;
		told.add(row.id);
		count.current();
	}, [step, share, row.id]);

	const close = () => {
		if (step === "working") return;
		if (step === "ready" && job.preview !== undefined) {
			const { ticket } = job.preview;
			void look.overlap((ctx) => control.cancel({ ticket }, ctx));
		}
		if (job.loose === true) void load.overlap((ctx) => dir.discard({ id: row.id }, ctx));
		setJob(undefined);
	};

	const p = job.preview;
	const error = step === "stopped" ? job.why : undefined;
	return (
		<SheetFrame onClose={close} title={t("installTitle", row.title)}>
			<div className={styles.sheet} data-install-step={step}>
				{step === "new" || step === "download" || step === "look" ? (
					<Text role="status">{t(step === "look" || row.install !== null ? "stepLook" : "stepDownload")}…</Text>
				) : null}
				{error !== undefined || step === "stopped" ? (
					<>
						<ErrorLine text={error} />
						<div className={styles.buttons}>
							{job.broken === true ? (
								<Button onClick={() => setJob({ kind: "remove", row, step: "new" })}>{t("remove")}</Button>
							) : (
								<Button onClick={() => changeJob(row, { step: "new", preview: undefined, why: undefined })}>
									{t("retry")}
								</Button>
							)}
							<Button hierarchy="tertiary" onClick={close}>
								{t("close")}
							</Button>
						</div>
					</>
				) : step === "working" ? (
					<Text role="status">{t("stepInstall")}…</Text>
				) : null}
				{step === "ready" && p !== undefined ? (
					<>
						<Text className={styles.quiet}>{t("willAdd", p.plugins.length)}</Text>
						<ul className={styles.adds}>
							{p.plugins.map((x) => (
								<li key={x.name}>
									<b>{x.title}</b> <span className={styles.quiet}>{x.version}</span>
									<p>{x.description}</p>
								</li>
							))}
						</ul>
						{p.offered.length > 0 ? (
							<RowList>
								{p.offered.map((name) => (
									<CheckRow
										checked={!off.has(name)}
										key={name}
										label={t("alsoOn", name)}
										onChange={(on) =>
											setOff((s) => {
												const n = new Set(s);
												if (on) n.delete(name);
												else n.add(name);
												return n;
											})
										}
									/>
								))}
							</RowList>
						) : null}
						{p.warnings.map((w) => (
							<RowNote key={w}>{w}</RowNote>
						))}
						<Text className={row.audit > 1 ? styles.look : styles.quiet}>
							{t(
								row.audit < 0
									? "sheetNone"
									: row.audit === 0
										? "sheetClear"
										: row.audit === 1
											? "sheetNote"
											: "sheetLook",
							)}
						</Text>
						{row.install === null ? <Text className={styles.quiet}>{t("noUpdates")}</Text> : null}
						<div className={styles.buttons}>
							<Button hierarchy="primary" onClick={() => void install(p)}>
								{t("install")}
							</Button>
							<Button hierarchy="tertiary" onClick={close}>
								{t("cancel")}
							</Button>
						</div>
					</>
				) : null}
				{step === "done" ? (
					<>
						<Text role="status">
							{t("done", row.title)} {job.restart ? t("doneRestart") : ""}
						</Text>
						{share === "unasked" ? (
							<div className={styles.ask}>
								<b>{t("askCount")}</b>
								<Text className={styles.quiet}>{t("askCountText")}</Text>
								<div className={styles.buttons}>
									<Button
										onClick={() => void answer.run((ctx) => dir.setShare({ share: "yes" }, ctx))}
										pending={answer.pending}
									>
										{t("countYes")}
									</Button>
									<Button
										hierarchy="tertiary"
										onClick={() => void answer.run((ctx) => dir.setShare({ share: "no" }, ctx))}
									>
										{t("countNo")}
									</Button>
								</div>
								<ErrorLine text={answer.error} />
							</div>
						) : null}
						<div className={styles.buttons}>
							<Button hierarchy="tertiary" onClick={close}>
								{t("close")}
							</Button>
						</div>
					</>
				) : null}
			</div>
		</SheetFrame>
	);
}
/** Installs counted while this page is open, by id. */
const told = new Set<string>();

export function RemoveSheet({
	job,
	source,
	dir,
	control,
	installed,
}: Omit<Props, "share"> & { readonly source: SourceRow | undefined }) {
	const { t } = useMessages(messages);
	const { row, step } = job;
	const remove = useAction(control);
	const answer = useAction(dir);
	const others = source?.plugins.filter((n) => n !== row.name) ?? [];
	const go = async (from: SourceRow) => {
		changeJob(row, { step: "working", why: undefined });
		const got = await remove.overlap((ctx) => control.removeSource({ source: from.source }, ctx));
		if (got.kind !== "done") return changeJob(row, { step: "stopped", why: got.error });
		const bad = got.value.sources.map((s) => s.outcome).find(outcomeUnsettled);
		if (bad !== undefined) changeJob(row, { step: "stopped", why: bad.why });
	};
	const gone = useRef(() => {});
	useLayoutEffect(() => {
		gone.current = () => {
			told.delete(row.id);
			// the server sends it only if the owner said yes
			void answer.overlap((ctx) => dir.count({ id: row.id, did: "remove", version: row.version }, ctx));
			if (row.install === null) void answer.overlap((ctx) => dir.discard({ id: row.id }, ctx));
			setJob(undefined);
		};
	});
	useEffect(() => {
		if (step === "working" && !installed) gone.current();
	}, [step, installed]);
	const busy = step === "working";
	return (
		<SheetFrame onClose={() => busy || setJob(undefined)} title={t("removeTitle", row.title)}>
			<div className={styles.sheet}>
				<Text>
					{t("removeText")} {others.length > 0 ? t("removeMany", others.join(", ")) : ""}
				</Text>
				<ErrorLine text={job.why} />
				<div className={styles.buttons}>
					<Button
						disabled={source === undefined}
						hierarchy="primary"
						onClick={() => source && void go(source)}
						pending={busy}
						semantic="negative"
					>
						{t("remove")}
					</Button>
					<Button disabled={busy} hierarchy="tertiary" onClick={() => setJob(undefined)}>
						{t("cancel")}
					</Button>
				</div>
			</div>
		</SheetFrame>
	);
}
