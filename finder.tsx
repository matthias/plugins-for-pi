// The search field with what it offers while somebody types: authors after “@”, texts to finish with, plugins. The
// offers come from the directory through the Pi's server; without them the field still searches.
import { Search } from "@earendil-works/elanor-react";
import { PersonIcon, SearchIcon, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import styles from "./app.module.css";
import { Directory, type Offers } from "./contract.ts";
import { Glyph } from "./glyph.tsx";
import { messages } from "./messages.ts";

type Offer = { readonly key: string; readonly draw: ReactNode; readonly take: () => void };

export function Finder(props: {
	readonly label: string;
	readonly placeholder: string;
	readonly value: string;
	readonly focus: boolean;
	readonly className?: string | undefined;
	readonly onChange: (words: string) => void;
	readonly onSubmit: (words: string) => void;
	readonly onOpen?: ((id: string) => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const hold = useHeld(Directory, {}, []);
	const dir = hold.kind === "ready" ? hold.held.plain : undefined;
	const load = useAction(dir);
	const [got, setGot] = useState<Offers | undefined>(undefined);
	const [open, setOpen] = useState(false);
	const [at, setAt] = useState(-1);
	const field = useRef<HTMLInputElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const turn = useRef(0);
	const id = useId();

	const close = () => {
		clearTimeout(timer.current);
		turn.current++;
		setOpen(false);
		setAt(-1);
	};
	const typed = (words: string) => {
		props.onChange(words);
		clearTimeout(timer.current);
		const mine = ++turn.current;
		setAt(-1);
		if (words.trim() === "" || dir === undefined) {
			setOpen(false);
			return;
		}
		timer.current = setTimeout(async () => {
			const answer = await load.overlap((ctx) => dir.complete({ q: words }, ctx));
			// an older answer, or one for a field that was left, changes nothing
			if (mine !== turn.current) return;
			setGot(answer.kind === "done" ? answer.value : undefined);
			setOpen(answer.kind === "done");
		}, 120);
	};
	useEffect(() => () => clearTimeout(timer.current), []);

	const ask = (words: string) => () => {
		close();
		props.onChange(words);
		props.onSubmit(words);
	};
	const { onOpen } = props;
	const offers: Offer[] = [
		...(got?.authors ?? []).map((a) => ({
			key: `@${a.name}`,
			take: ask(a.ask),
			draw: (
				<>
					<PersonIcon />
					<span className={styles.offerText}>
						<b>@{a.name}</b>
						{a.own !== null && a.own.toLowerCase() !== a.name.toLowerCase() ? (
							<span dir="auto">{a.own}</span>
						) : null}
					</span>
					<small>{t("found", a.plugins)}</small>
				</>
			),
		})),
		...(got?.words ?? []).map((w) => ({
			key: `w ${w}`,
			take: ask(w),
			draw: (
				<>
					<SearchIcon />
					<span className={styles.offerText}>{w}</span>
				</>
			),
		})),
		...(onOpen === undefined ? [] : (got?.plugins ?? [])).map((p) => ({
			key: p.id,
			take: () => {
				close();
				onOpen?.(p.id);
			},
			draw: (
				<>
					<Glyph hue={p.hue} path={p.glyph} plain />
					<span className={styles.offerText}>
						<b>{p.title}</b>
						<span>{p.text}</span>
					</span>
					<small>{p.author}</small>
				</>
			),
		})),
	];
	const shown = open && offers.length > 0;

	// over everything else, below the field: the bar would cut it off
	useLayoutEffect(() => {
		const box = list.current;
		const from = field.current?.parentElement?.getBoundingClientRect();
		if (!shown || box === null || from === undefined) return;
		box.style.insetInlineStart = `${from.left}px`;
		box.style.insetBlockStart = `${from.bottom + 6}px`;
		box.style.inlineSize = `${from.width}px`;
		box.showPopover();
		const away = () => setOpen(false);
		addEventListener("resize", away);
		return () => {
			removeEventListener("resize", away);
			if (box.isConnected) box.hidePopover();
		};
	}, [shown]);
	useEffect(() => {
		if (at >= 0) list.current?.children[at]?.scrollIntoView({ block: "nearest" });
	}, [at]);

	const onKeyDown = (e: KeyboardEvent) => {
		if (e.nativeEvent.isComposing) return;
		if (e.key === "Enter" && (!shown || at < 0)) return close(); // the form searches
		if (!shown) return;
		const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
		if (step !== 0) {
			e.preventDefault();
			// one place more than there are offers: the field itself
			setAt((n) => ((n + 1 + step + offers.length + 1) % (offers.length + 1)) - 1);
		} else if (e.key === "Enter") {
			e.preventDefault();
			offers[at]?.take();
		} else if (e.key === "Escape") {
			e.preventDefault();
			e.stopPropagation();
			close();
		}
	};
	return (
		<div className={styles.finder}>
			<Search
				aria-activedescendant={shown && at >= 0 ? `${id}-${at}` : undefined}
				aria-autocomplete="list"
				aria-controls={shown ? id : undefined}
				aria-expanded={shown}
				aria-label={props.label}
				autoComplete="off"
				autoFocus={props.focus}
				className={props.className}
				maxLength={300}
				onBlur={close}
				onChange={(e) => typed(e.currentTarget.value)}
				onKeyDown={onKeyDown}
				placeholder={props.placeholder}
				ref={field}
				role="combobox"
				value={props.value}
			/>
			<div aria-label={t("offers")} className={styles.offers} id={id} popover="manual" ref={list} role="listbox">
				{shown
					? offers.map((o, i) => (
							// biome-ignore lint/a11y/useKeyWithClickEvents: the field keeps the focus and has the keys
							<div
								aria-selected={i === at}
								className={styles.offer}
								id={`${id}-${i}`}
								key={o.key}
								onClick={o.take}
								onPointerDown={(e) => e.preventDefault()}
								role="option"
								tabIndex={-1}
							>
								{o.draw}
							</div>
						))
					: null}
			</div>
		</div>
	);
}
