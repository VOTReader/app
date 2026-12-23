/* ═══════════════════════════════════════════════════════════════════════
   UiIcon — the app's line icons. Cluster D (bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Thin lines in currentColor, 24 px by default (.ui-i), 18 px with
   size="sm"; sizes and strokes come from CSS. `filled` paints the shape
   instead (play, pause). Decorative: aria-hidden; the button around it
   names it.

   UI_ICONS are drawn on a 24 grid (the 61 of the v2 mocks, 2026-11-11).
   PLACE_ICONS are drawn on 32 (the kept Home mockup, 12-22): ONE picture per
   place, the same wherever the app shows that place: the letters' scroll,
   the Bible's open book, Answers' two tablets, Studies' page under a glass, the songs' notes,
   the Scripture Web's arcs, the Garden's flower, a plan's day (and its tick
   when it is read), Surprise me's crossing arrows, and the three tabs (each with a solid twin for the lit tab).

     <UiIcon name="search" />   <UiIcon name="play" filled size="sm" />
     <UiIcon name="letters" />
   ═══════════════════════════════════════════════════════════════════════ */

/** @type {Record<string, Array<[string, Record<string, string>]>>} */
export const UI_ICONS = {
  back: [["path",{"d":"M15 5l-7 7 7 7"}]],
  chev: [["path",{"d":"M9 5l7 7-7 7"}]],
  down: [["path",{"d":"M6 9l6 6 6-6"}]],
  go: [["path",{"d":"M4 12h15M13 6l6 6-6 6"}]],
  search: [["circle",{"cx":"11","cy":"11","r":"6.5"}],["path",{"d":"M16 16l4.5 4.5"}]],
  gear: [["circle",{"cx":"12","cy":"12","r":"3"}],["path",{"d":"M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"}]],
  more: [["circle",{"cx":"5.5","cy":"12","r":"1.3"}],["circle",{"cx":"12","cy":"12","r":"1.3"}],["circle",{"cx":"18.5","cy":"12","r":"1.3"}]],
  x: [["path",{"d":"M6 6l12 12M18 6L6 18"}]],
  check: [["path",{"d":"M5 12.5l4.5 4.5L19 7.5"}]],
  plus: [["path",{"d":"M12 5v14M5 12h14"}]],
  minus: [["path",{"d":"M5 12h14"}]],
  book: [["path",{"d":"M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13"}]],
  head: [["path",{"d":"M4.5 15v-2.5a7.5 7.5 0 0115 0V15"}],["rect",{"x":"3.5","y":"14","width":"4","height":"6","rx":"1.5"}],["rect",{"x":"16.5","y":"14","width":"4","height":"6","rx":"1.5"}]],
  mark: [["path",{"d":"M7 4h10v16l-5-4-5 4z"}]],
  share: [["path",{"d":"M12 15V4M8 7.5L12 3.5l4 4M6 12v7.5h12V12"}]],
  shuffle: [["path",{"d":"M4 7h3.5c2 0 3 .8 4.2 2.6l1.6 2.8c1.2 1.8 2.2 2.6 4.2 2.6H20M4 17h3.5c1.4 0 2.3-.4 3.1-1.3M20 7h-2.5c-1.4 0-2.3.4-3.1 1.3M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5"}]],
  list: [["path",{"d":"M8.5 7H20M8.5 12H20M8.5 17H20M4.5 7h.1M4.5 12h.1M4.5 17h.1"}]],
  // a plan's readings: lines with checks (utils/plan-mode.js; the plan bar, Home's plan row)
  plan: [["path",{"d":"M10 6.5h10M10 12h10M10 17.5h10"}],["path",{"d":"M4 6.3l1.2 1.2 2-2.2M4 11.8l1.2 1.2 2-2.2"}],["circle",{"cx":"5.4","cy":"17.5","r":"1.1"}]],
  info: [["circle",{"cx":"12","cy":"12","r":"8.5"}],["path",{"d":"M12 11v5M12 8v.2"}]],
  help: [["circle",{"cx":"12","cy":"12","r":"8.5"}],["path",{"d":"M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.2-1.5 2.3M12 17v.2"}]],
  play: [["path",{"d":"M8 5l11 7-11 7z"}]],
  pause: [["path",{"d":"M8 5v14M16 5v14"}]],
  out: [["path",{"d":"M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"}]],
  star: [["path",{"d":"M12 4l2.5 5.2 5.5.8-4 4 1 5.6-5-2.7-5 2.7 1-5.6-4-4 5.5-.8z"}]],
  chart: [["path",{"d":"M6 19v-6M12 19V6M18 19v-9"}]],
  film: [["rect",{"x":"4","y":"5","width":"16","height":"14","rx":"2.5"}],["path",{"d":"M10 9.5v5l4.5-2.5z"}]],
  pdf: [["path",{"d":"M7 3.5h7l4 4V20.5H7zM14 3.5v4h4M9.5 13h5M9.5 16.5h5"}]],
  note: [["path",{"d":"M6 4h9l4 4v12H6zM15 4v4h4M9 13h6M9 16.5h4"}]],
  pen: [["path",{"d":"M14.5 5.5l4 4L9 19H5v-4zM4 21h16"}]],
  // intuit-fix #59: a highlighter (a chisel-tipped marker over its ink line) for Highlights; the pen means Edit
  // intuit-fix #72: a painter's palette for a colour choice (the sparkle stays What's new's)
  palette: [["path",{"d":"M12 3.5a8.5 8.5 0 100 17c1.2 0 1.8-.8 1.8-1.7 0-1-.8-1.4-.8-2.4 0-1 .8-1.7 1.9-1.7h2.2c2 0 3.4-1.5 3.4-3.6C20.5 6.9 16.7 3.5 12 3.5z"}],["circle",{"cx":"7.8","cy":"11","r":"1.1"}],["circle",{"cx":"10.5","cy":"7.4","r":"1.1"}],["circle",{"cx":"15","cy":"7.6","r":"1.1"}]],
  marker: [["path",{"d":"M13.5 3.5l6 6-7 7-6-6z"}],["path",{"d":"M6.5 10.5L4 18l2 2 7.5-2.5"}],["path",{"d":"M14 21h7"}]],
  journal: [["rect",{"x":"6","y":"3.5","width":"13","height":"17","rx":"2"}],["path",{"d":"M9.5 3.5v17M4 8h3M4 12h3M4 16h3"}]],
  link: [["path",{"d":"M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"}]],
  cal: [["rect",{"x":"4","y":"5.5","width":"16","height":"14","rx":"2.5"}],["path",{"d":"M4 10h16M8.5 3.5v3M15.5 3.5v3"}]],
  clock: [["circle",{"cx":"12","cy":"12","r":"8.5"}],["path",{"d":"M12 7.5V12l3 2"}]],
  mic: [["rect",{"x":"9","y":"3.5","width":"6","height":"11","rx":"3"}],["path",{"d":"M5.5 11.5a6.5 6.5 0 0013 0M12 18v3"}]],
  music: [["path",{"d":"M9 18V6l10-2v12"}],["circle",{"cx":"6.5","cy":"18","r":"2.5"}],["circle",{"cx":"16.5","cy":"16","r":"2.5"}]],
  dl: [["path",{"d":"M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"}]],
  study: [["path",{"d":"M3 9l9-4.5L21 9l-9 4.5zM7 11.5V16c1.5 1.5 3 2 5 2s3.5-.5 5-2v-4.5"}]],
  web: [["circle",{"cx":"6","cy":"6","r":"2"}],["circle",{"cx":"18","cy":"8","r":"2"}],["circle",{"cx":"11","cy":"18","r":"2"}],["path",{"d":"M8 6.5l8 1.2M7 7.8l3.3 8.3M16.8 9.7l-4.6 6.8"}]],
  spark: [["path",{"d":"M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z"}]],
  sun: [["circle",{"cx":"12","cy":"12","r":"4"}],["path",{"d":"M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"}]],
  data: [["ellipse",{"cx":"12","cy":"6.5","rx":"7","ry":"3"}],["path",{"d":"M5 6.5v11c0 1.7 3.1 3 7 3s7-1.3 7-3v-11M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"}]],
  filter: [["path",{"d":"M4 6h16M7 12h10M10 18h4"}]],
  reset: [["path",{"d":"M5 12a7 7 0 107-7H8M8 2.5L5.5 5 8 7.5"}]],
  full: [["path",{"d":"M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"}]],
  scroll: [["path",{"d":"M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4"}]],
  copy: [["rect",{"x":"8","y":"8","width":"12","height":"12","rx":"2"}],["path",{"d":"M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"}]],
  trash: [["path",{"d":"M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10 11v5M14 11v5"}]],
  pin: [["path",{"d":"M9 4h6l-1 6 3 3H7l3-3zM12 13v7"}]],
  img: [["rect",{"x":"4","y":"5","width":"16","height":"14","rx":"2.5"}],["circle",{"cx":"9","cy":"10","r":"1.6"}],["path",{"d":"M5 17l4.5-4.5 3.5 3.5 2.5-2.5L20 18"}]],
  grip: [["path",{"d":"M5 9h14M5 15h14"}]],
  home: [["path",{"d":"M4 11l8-6.5 8 6.5M6.5 9.5V20h11V9.5"}]],
  heart: [["path",{"d":"M12 20s-7-4.4-7-9.6A3.9 3.9 0 0112 8a3.9 3.9 0 017 2.4C19 15.6 12 20 12 20z"}]],
  moon: [["path",{"d":"M19 14.5A7.5 7.5 0 019.5 5a7.5 7.5 0 109.5 9.5z"}]],
  wifi: [["path",{"d":"M4 9.5a12 12 0 0116 0M7 13a7.5 7.5 0 0110 0M10 16.5a3 3 0 014 0M12 19.5v.1"}]],
  up: [["path",{"d":"M6 15l6-6 6 6"}]],
  "to-top": [["path",{"d":"M12 19V5"}],["path",{"d":"M6 11l6-6 6 6"}]],
  "to-foot": [["path",{"d":"M12 5v14"}],["path",{"d":"M6 13l6 6 6-6"}]],
  prev: [["path",{"d":"M18 5L8 12l10 7zM6 5v14"}]],
  next: [["path",{"d":"M6 5l10 7-10 7zM18 5v14"}]],
  quote: [["path",{"d":"M6 17c2-1 3-3 3-6H6V7h5v5c0 3-1.5 5-4 6zM14 17c2-1 3-3 3-6h-3V7h5v5c0 3-1.5 5-4 6z"}]],
  fwd: [["path",{"d":"M19 12a7 7 0 11-7-7h4M16 2.5L18.5 5 16 7.5"}]],
  repeat: [["path",{"d":"M17 3.5l3 3-3 3M4 11.5v-2a3 3 0 013-3h13M7 20.5l-3-3 3-3M20 12.5v2a3 3 0 01-3 3H4"}]],
  like: [["path",{"d":"M7 11v9H4v-9zM7 11l4-7c1.5 0 2.5 1 2.5 2.5V10h5a2 2 0 012 2.3l-1 6a2 2 0 01-2 1.7H7"}]],
  nope: [["path",{"d":"M7 13V4H4v9zM7 13l4 7c1.5 0 2.5-1 2.5-2.5V14h5a2 2 0 002-2.3l-1-6a2 2 0 00-2-1.7H7"}]],
  phone: [["rect",{"x":"7","y":"3","width":"10","height":"18","rx":"2.5"}],["path",{"d":"M11 17.5h2"}]],
  /* The collections, the studies and the Answers subjects, for the lists that name them (place-icons.js; Corbin 12-22,
     "icons where applicable"). */
  horn: [["path",{"d":"M4 17.5c6 .8 10.5-3 11.500-10.500L20 9.500c-2 7-8 11-16 10z"}]],
  lamp: [["path",{"d":"M12 3.500c1.700 1.900 2.500 3.100 2.500 4.300a2.500 2.500 0 01-5 0c0-1.200.8-2.400 2.500-4.300zM4 13h16c-.3 3.600-3.300 6-8 6s-7.700-2.400-8-6zM9 21.500h6"}]],
  crook: [["path",{"d":"M9 21V8a4.200 4.200 0 018.400 0c0 1.600-1 2.700-2.500 2.700"}]],
  quill: [["path",{"d":"M4.500 20.500C6 13 10.500 6 19.500 3.500c.3 7.500-3.500 12.500-11 12.500M4.500 20.500l7.500-9"}]],
  crown: [["path",{"d":"M5 19.500h14M5 15.500L3.500 7.500l5 3.500L12 5l3.500 6 5-3.500L19 15.500z"}]],
  drop: [["path",{"d":"M12 3.500c3.900 4.300 6 7.500 6 10.300a6 6 0 01-12 0c0-2.800 2.100-6 6-10.300z"}]],
  hourglass: [["path",{"d":"M6.500 3.500h11M6.500 20.500h11M8 3.500V7c0 2.300 4 3 4 5s-4 2.700-4 5v3.500M16 3.500V7c0 2.300-4 3-4 5s4 2.700 4 5v3.500"}]],
  scales: [["path",{"d":"M12 4v16.500M8 20.500h8M5 7.500L12 6l7 1.500M5 7.500L2.500 14a2.600 2.600 0 005 0zM19 7.500L16.500 14a2.600 2.600 0 005 0z"}]],
  sunrise: [["path",{"d":"M3 19h18M6.500 19a5.500 5.500 0 0111 0M12 4.500v5M9.500 7L12 4.500 14.500 7M4 12l1.700 1.200M20 12l-1.700 1.200"}]],
  wind: [["path",{"d":"M3.500 9H13a2.700 2.700 0 10-2.600-3.500M3.500 13h14a2.800 2.800 0 11-2.700 3.700M3.500 17h7a2 2 0 11-1.900 2.700"}]],
  eye: [["path",{"d":"M2.500 12C4.800 7.900 8 5.800 12 5.800s7.200 2.100 9.500 6.200c-2.300 4.100-5.500 6.200-9.500 6.200S4.800 16.100 2.500 12z"}],["circle",{"cx":"12","cy":"12","r":"2.700"}]],
  globe: [["circle",{"cx":"12","cy":"12","r":"8.500"}],["path",{"d":"M3.500 12h17M12 3.500c2.300 2.400 3.500 5.200 3.500 8.500s-1.200 6.100-3.500 8.500c-2.300-2.400-3.500-5.200-3.500-8.500s1.200-6.100 3.500-8.500z"}]],
  church: [["path",{"d":"M3.500 20.500h17M9 20.500V9l3-5.500L15 9v11.500M9 12.500l-4 2.300v5.700M15 12.500l4 2.300v5.700M12 20.500V17M12 10.500V12"}]],
  shield: [["path",{"d":"M12 3.500l7 2.600V11c0 4.600-2.700 7.800-7 9.500-4.300-1.700-7-4.900-7-9.500V6.100z"}]],
  leaf: [["path",{"d":"M5.500 18.500C3.500 10.500 9 5 19.500 4.500 20 14.500 14.500 20.500 5.500 18.500zM4 20.500c2.500-4 5.500-7 9.500-9.500"}]],
  compass: [["circle",{"cx":"12","cy":"12","r":"8.500"}],["path",{"d":"M15.500 8.500l-2.100 4.900-4.900 2.100 2.100-4.900z"}]],
};

/** The places' own icons, on a 32 grid. A name ending in "-on" is a tab's solid twin (painted, not stroked).
 * @type {Record<string, Array<[string, Record<string, string>]>>} */
export const PLACE_ICONS = {
  letters: [["rect",{"x":"4.5","y":"4.5","width":"20","height":"5","rx":"2.5"}],["path",{"d":"M7.5 9.5v13M22.5 9.5v13M11.5 13.5h7M11.5 17h7M11.5 20.5h4.5"}],["rect",{"x":"7.5","y":"22.5","width":"20","height":"5","rx":"2.5"}]],
  bible: [["path",{"d":"M16 9.5C13 7 8.5 6.3 3.5 7.2v17.3c5-.9 9.5-.2 12.5 2.3 3-2.5 7.5-3.2 12.5-2.3V7.2C23.5 6.3 19 7 16 9.5zM16 9.5v17.3"}]],
  answers: [["path",{"d":"M3 26.5V12.5a5.7 5.7 0 0 1 11.4 0v14zM17.6 26.5V12.5a5.7 5.7 0 0 1 11.4 0v14zM6.2 14h5M6.2 17.8h5M6.2 21.6h5M20.8 14h5M20.8 17.8h5M20.8 21.6h5"}]],
  studies: [["path",{"d":"M15.5 27H6.5V4.5h17v9M10.5 10h9M10.5 14.2h6M10.5 18.4h3.5"}],["circle",{"cx":"20.7","cy":"20.5","r":"4.7"}],["path",{"d":"M24.2 24l3.8 3.8"}]],
  songs: [["path",{"d":"M12 23.5V8.2l14-3.4v15.7M12 13.2l14-3.4"}],["circle",{"cx":"8.6","cy":"23.5","r":"3.4"}],["circle",{"cx":"22.6","cy":"20.5","r":"3.4"}]],
  arcs: [["path",{"d":"M2.5 24.5h27M5 24.5a11 11 0 0 1 22 0M9 24.5a7 7 0 0 1 14 0M13 24.5a3 3 0 0 1 6 0"}]],
  flower: [["path",{"d":"M9.8 9.6C8.3 5.8 11.7 3 16 4.3c4.3-1.3 7.7 1.5 6.2 5.3"}],["path",{"d":"M14 12.3C10.5 17.3 4.8 15.3 5 11.5c.1-2.4 2.6-3 4.8-1.9 1.9.6 3.3 1.5 4.2 2.7zM18 12.3c3.5 5 9.2 3 9-.8-.1-2.4-2.6-3-4.8-1.9-1.9.6-3.3 1.5-4.2 2.7z"}],["path",{"d":"M10.6 15.2c.9 4 9.9 4 10.8 0"}],["circle",{"cx":"16","cy":"11.2","r":"2.1"}],["path",{"d":"M16 18.3V29M16 27c-3.3.1-5.6-1.5-6.5-4.6 3.5-.2 5.9 1.4 6.5 4.6zM16 28.6c.5-3.1 2.8-4.8 6.3-4.7-.8 3.1-3.1 4.7-6.3 4.7z"}]],
  'plan-day': [["rect",{"x":"5","y":"6.5","width":"22","height":"20.5","rx":"3"}],["path",{"d":"M5 12.5h22M11 4v5M21 4v5M10.5 17.5h11M10.5 22h7"}]],
  'plan-done': [["rect",{"x":"5","y":"6.5","width":"22","height":"20.5","rx":"3"}],["path",{"d":"M5 12.5h22M11 4v5M21 4v5M11.5 19.7l3.2 3.2 6-6"}]],
  progress: [["path",{"d":"M4 27h24M8 27v-8M14.5 27V12.5M21 27v-11M27 27V6.5"}]],
  surprise: [["path",{"d":"M4 9.5h4.5c6.5 0 8.5 13 15 13H28M4 22.5h4.5c2.6 0 4.5-2.1 6-4.6M17.5 14c1.5-2.5 3.4-4.5 6-4.5H28M24.5 6l3.5 3.5-3.5 3.5M24.5 19l3.5 3.5-3.5 3.5"}]],
  listen: [["path",{"d":"M5 21v-4.5a11 11 0 0 1 22 0V21"}],["rect",{"x":"4.5","y":"18.5","width":"5","height":"8.5","rx":"2"}],["rect",{"x":"22.5","y":"18.5","width":"5","height":"8.5","rx":"2"}]],
  'listen-on': [["path",{"d":"M4 20.5v-4a12 12 0 0 1 24 0v4h-2v-4a10 10 0 0 0-20 0v4z"}],["rect",{"x":"3.7","y":"17.7","width":"6.6","height":"10.1","rx":"2.6"}],["rect",{"x":"21.7","y":"17.7","width":"6.6","height":"10.1","rx":"2.6"}]],
  library: [["path",{"d":"M5 27V6.5h5.5V27zM10.5 27V4.5H16V27zM17.7 8.2l5-1.4 5.3 18.7-5 1.4z"}]],
  'library-on': [["path",{"d":"M4.2 5.7h5.9v22.1H4.2zM11.2 3.7h5.6v24.1h-5.6zM17 7.5l6.3-1.8 5.7 20.3-6.3 1.8z"}]],
  read: [["path",{"d":"M16 9.5C13 7 8.5 6.3 3.5 7.2v17.3c5-.9 9.5-.2 12.5 2.3 3-2.5 7.5-3.2 12.5-2.3V7.2C23.5 6.3 19 7 16 9.5zM16 9.5v17.3"}]],
  'read-on': [["path",{"d":"M15.2 9.2C12.2 6.9 8 6.3 3 7.1v17.6c5-.8 9.2-.2 12.2 2.1zM16.8 9.2c3-2.3 7.2-2.9 12.2-2.1v17.6c-5-.8-9.2-.2-12.2 2.1z"}]],
};

/** @param {{ name: string, size?: 'sm' | 'md', filled?: boolean, className?: string }} props */
export function UiIcon({ name, size = 'md', filled = false, className = '' }) {
  const place = PLACE_ICONS[name];
  const parts = place || UI_ICONS[name] || UI_ICONS.info;
  const cls = 'ui-i' + (place ? (/-on$/.test(name) ? ' ui-i-solid' : ' ui-i-32') : '') + (size === 'sm' ? ' ui-i-sm' : '') + (filled ? ' ui-i-fill' : '') + (className ? ' ' + className : '');
  return (
    <svg className={cls} viewBox={place ? '0 0 32 32' : '0 0 24 24'} aria-hidden="true" focusable="false" data-icon={name}>
      {parts.map(([tag, attrs], i) => React.createElement(tag, { key: i, ...attrs }))}
    </svg>
  );
}
