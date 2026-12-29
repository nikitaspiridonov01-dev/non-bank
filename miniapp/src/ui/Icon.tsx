// The app's own icons: 24×24, two-pixel lines with round ends.

/** The corners of what a scanner looks at. */
const CORNERS = "M4 8.5V6a2 2 0 0 1 2-2h2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5";

const PATHS = {
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  back: "M14.5 5l-7 7 7 7",
  next: "M9.5 5l7 7-7 7",
  down: "M6 9.5l6 6 6-6",
  close: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  send: "M20.5 3.5L10 14M20.5 3.5l-6.7 17-3.8-6.5-6.5-3.8z",
  edit: "M4 20h4L19.3 8.7a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  exit: "M13 4H5.5v16H13M10 12h10M16 8l4 4-4 4",
  camera: "M4 8h3.2l1.6-3h6.4l1.6 3H20v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z",
  image: "M4 5h16v14H4zM4 16l4.5-4.5 4 4L15 13l5 5M15.5 9.2h.01",
  search: "M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM16 16l4 4",
  bell: "M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10.3 21h3.4",
  sound: "M4 9.5h3.5l5-4.5v14l-5-4.5H4zM16 9.5a4 4 0 0 1 0 5M18.5 7a7.5 7.5 0 0 1 0 10",
  globe: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5s1.2-6.1 3.6-8.5z",
  sliders: "M4 7h8M17 7h3M4 17h3M12 17h8M14.5 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9.5 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  repeat: "M5 11V9.5a3 3 0 0 1 3-3h10.5l-3-3M19 13v1.5a3 3 0 0 1-3 3H5.5l3 3",
  undo: "M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 8h5M9.5 12h5",
  people: "M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.5-5.5 6-5.5s6 2.2 6 5.5M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 15c1.8.8 3 2.6 3 5",
  wallet: "M4 6.5A2.5 2.5 0 0 1 6.5 4H17v3M4 6.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H4.5M16 13.5h.01",
  swap: "M7 4L3.5 7.5 7 11M4 7.5h14M17 13l3.5 3.5L17 20M20 16.5H6",
  calendar: "M4 6h16v14H4zM4 10.5h16M8 3.5V7M16 3.5V7",
  keyboard: "M3 7h18v10H3zM7 10.5h.01M11 10.5h.01M15 10.5h.01M8 14h8",
  file: "M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9.5 14.5L12 17l2.5-2.5",
  upload: "M6 3h8l4 4v14H6zM14 3v4h4M12 17.5v-6M9.5 14L12 11.5l2.5 2.5",
  table: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9",
  box: "M3.5 5h17v4h-17zM5 9v10.5h14V9M10 13h4",
  tag: "M4 4h7.5l8.5 8.5-7.5 7.5L4 11.5zM8.5 8.5h.01",
  help: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM9.7 9.5a2.4 2.4 0 1 1 3.5 2.1c-.8.5-1.2 1-1.2 1.9M12 16.5h.01",
  clock: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2",
  cloud: "M7 18.5a4.3 4.3 0 0 1-.6-8.5A6 6 0 0 1 18 11a3.8 3.8 0 0 1-.5 7.5z",
  backspace: "M9 5.5h11v13H9L3.5 12zM12 9.7l4.6 4.6M16.6 9.7L12 14.3",
  grip: "M9 7h.01M15 7h.01M9 12h.01M15 12h.01M9 17h.01M15 17h.01",
  copy: "M9 9h10.5v10.5H9zM15 9V4.5H4.5V15H9",
  paste: "M9 4h6v4H9zM9 5.5H5.5V20h13V5.5H15M9 12.5h6M9 16h4",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  scan: `${CORNERS}M8 12h8`,
  code: "M9 6.5L3.5 12 9 17.5M15 6.5l5.5 5.5-5.5 5.5",
  equal: "M6 9h12M6 15h12",
  hash: "M9.5 4.5l-2 15M16.5 4.5l-2 15M5 9.5h15M4 14.5h15",
  arrow: "M4.5 12h15M13.5 6l6 6-6 6",
  phone: "M4 3h9v18H4zM7.5 18h2M16.5 9.5a4 4 0 0 1 0 5M19.5 7a8 8 0 0 1 0 10",
  robot: "M5 9h14v10.5H5zM12 9V5.5M12 3.7h.01M9.3 13h.01M14.7 13h.01M10 16.3h4M2.6 12.5v3M21.4 12.5v3",
  friend: "M9.5 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3.5 20c0-3.3 2.5-5.5 6-5.5 1.2 0 2.3.3 3.2.7M18 13.5v6M15 16.5h6",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "grip" || name === "more" ? 3 : 2}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The sign of the scanner at work: the line between its corners goes down and up again, over what is held under it. */
export function Scanning() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={CORNERS} />
      <path className="scan-beam" d="M7.5 12h9" />
    </svg>
  );
}

/** What is set has a tick: a square of the app's colour with its corners off, and the tick in it, all of squares. */
export function Tick() {
  return (
    <svg className="way-tick" width="18" height="18" viewBox="0 0 9 9" shapeRendering="crispEdges" aria-hidden="true">
      <path fill="var(--accent)" d="M1 0h7v1h1v7h-1v1h-7v-1h-1v-7h1z" />
      <path fill="var(--on-accent)" d="M6 2h1v2h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h1v1h1v1h1v-1h1v-1h1z" />
    </svg>
  );
}

/** A slip of paper with a few lines written on it, made of squares: a note. */
export function Slip() {
  return (
    <svg width="9" height="11" viewBox="0 0 9 11" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M0 0h6v1h1v1h1v1h1v8H0zM1 1v9h7V4H5V1z" fillRule="evenodd" />
      <path d="M2 5h5v1H2zM2 7h5v1H2z" />
    </svg>
  );
}

/**
 * The keys with numbers, as ten squares: three by three and the nought under them. It stands for them where there is
 * no room for a word, drawn on whole pixels like the keys themselves.
 */
export function Pad() {
  const squares = [0, 5, 10, 15].flatMap((y) => (y === 15 ? [5] : [0, 5, 10]).map((x) => <rect key={`${x} ${y}`} x={x} y={y} width="3" height="3" />));
  return <svg width="13" height="18" viewBox="0 0 13 18" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">{squares}</svg>;
}
