// @ts-check
/* write-door — the way to "Send feedback" from Settings, About and the ⋯ menu. The routes (screen-routes.jsx) hang
   it up on each App render; the page itself is ui/screens/WriteScreen.jsx, what it keeps and sends utils/mailbox.js. */

/** @type {() => void} */
let _go = () => {};
/** @param {() => void} go */
export function setWriteDoor(go) { _go = go; }
export function openWrite() { _go(); }
