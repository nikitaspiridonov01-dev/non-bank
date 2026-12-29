// The user's expenses for whatever they let read them: an AI, an automation
// on their phone, a spreadsheet, a program of their own. See
// packages/core/src/access/ for what the copy is, which the app brings here
// (link.ts), and pages.ts for what is read of it.

export { type Linked, type Service } from "./copy.ts";
export { type AccessLink, accessBase, accessCopy, accessLink } from "./link.ts";
export { type Message, type Reply, talk } from "./mcp.ts";
export { accessRead } from "./own.ts";
export { type Asked, type Page, readAccess, setAsPage } from "./pages.ts";
