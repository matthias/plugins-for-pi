// A drawing from the directory, in the colour of its category.
import styles from "./app.module.css";

export function Glyph({ path, hue, plain }: { readonly path: string; readonly hue: number; readonly plain?: boolean }) {
	return (
		<span className={plain ? styles.icon : styles.tile} ref={(e) => e?.style.setProperty("--h", String(hue))}>
			<svg aria-hidden="true" viewBox="0 -960 960 960">
				<path d={path} />
			</svg>
		</span>
	);
}
