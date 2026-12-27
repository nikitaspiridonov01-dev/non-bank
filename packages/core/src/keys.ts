// What the user's log says about their friends and about its own copies, in
// a file apart from what reads and writes them (friends.ts, backup.ts): the
// app starts with these few words, and fetches the rest when it is asked for.

/** A note about a friend is kept under this and their id; a group of friends under the other and an id of its own. */
export const NOTE_KEY = "n:";
export const GROUP_KEY = "g:";
/** A note is a few lines: an account, a phone number, what they like to be paid in. */
export const MAX_NOTE = 500;
export const MAX_GROUP_NAME = 24;

/** Days between two copies sent to the chat. */
export const COPY_DAYS = 30;
