import { type CatPart, pixelCat } from "@nonbank/core";
import { type CSSProperties, memo } from "react";
import "./cat.css";

type Shape = [color: string, path: string];
interface Drawing { still: Shape[]; eyes: Shape[]; tail: Shape[]; hue: number; delay: number }

const drawings = new Map<string, Drawing>();

/** People known only by name are grey; the cat gets its colors when they join. */
export const isGrey = (id: string) => !id.startsWith("u");

function drawing(id: string): Drawing {
  let known = drawings.get(id);
  if (!known) {
    const { grid, fur, hue } = pixelCat(id, isGrey(id));
    const shapes = (take: (part: CatPart) => string | null): Shape[] => {
      const byColor = new Map<string, string>();
      grid.forEach((row, y) => row.forEach((pixel, x) => {
        // Fur goes under the eyes, so they can close.
        const color = pixel && (take(pixel.part) ?? null);
        if (!pixel || color === null) return;
        const fill = color || pixel.color;
        byColor.set(fill, `${byColor.get(fill) ?? ""}M${x} ${y}h1v1h-1z`);
      }));
      return [...byColor];
    };
    known = {
      still: shapes((part) => (part === "tail" ? null : part === "eye" ? fur : "")),
      eyes: shapes((part) => (part === "eye" ? "" : null)),
      tail: shapes((part) => (part === "tail" ? "" : null)),
      hue,
      // Every cat blinks in its own time.
      delay: -(([...id].reduce((sum, char) => sum + char.charCodeAt(0), 0) * 37) % 6000),
    };
    drawings.set(id, known);
  }
  return known;
}

const paths = (shapes: Shape[]) => shapes.map(([color, path]) => <path key={color} fill={color} d={path} />);

/** A cat standing on the lower edge of its box. Sizes in tens keep its pixels even. */
export const Cat = memo(function Cat({ id, size = 40, asleep = false }: { id: string; size?: number; asleep?: boolean }) {
  const { still, eyes, tail, delay } = drawing(id);
  return (
    <svg className={asleep ? "cat asleep" : "cat"} width={size} height={size * 0.9} viewBox="0 0 10 9" shapeRendering="crispEdges"
      style={{ "--delay": `${delay}ms` } as CSSProperties} aria-hidden="true">
      <g className="cat-tail">{paths(tail)}</g>
      {paths(still)}
      <g className="cat-eyes">{paths(eyes)}</g>
    </svg>
  );
});

/** A cat on its own tile, for rows. */
export function Avatar({ id, size = 44 }: { id: string; size?: number }) {
  return (
    <span className={isGrey(id) ? "avatar grey" : "avatar"} style={{ width: size, height: size, "--hue": drawing(id).hue } as CSSProperties}>
      <Cat id={id} size={Math.round((size * 0.7) / 10) * 10} />
    </span>
  );
}

/** Several people in little room. */
export function Avatars({ ids, max = 4, size = 26 }: { ids: readonly string[]; max?: number; size?: number }) {
  const shown = ids.length > max ? ids.slice(0, max - 1) : ids;
  return (
    <span className="avatars">
      {shown.map((id) => <Avatar key={id} id={id} size={size} />)}
      {shown.length < ids.length && <span className="avatars-more" style={{ height: size }}>+{ids.length - shown.length}</span>}
    </span>
  );
}
