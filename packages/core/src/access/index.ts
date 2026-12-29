// A copy of the user's spending, for whoever they give its address to: an
// AI, an automation on their phone, a spreadsheet, a program of their own.
//
// Their own expenses are in their Telegram cloud, where only their app can
// read. So the app writes a copy, and the server keeps it for them
// (packages/server/src/access/). It is locked before it leaves the phone:
// the key is made of the secret in the address, and the server keeps
// neither. It knows a copy by a hash of that secret, and can open it only
// while it answers a request that came with the address.

export * from "./copy.ts";
export * from "./seal.ts";
