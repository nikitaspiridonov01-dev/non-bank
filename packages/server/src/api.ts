import { Context, type Platform, type TelegramUser } from "./context.ts";
import { ApiError } from "./errors.ts";
import { type Input, object } from "./input.ts";
import { accessCopy, accessLink, accessRead } from "./access/index.ts";
import { deleteMe, saveDetails, saveMe } from "./account.ts";
import type { Bot } from "./bot.ts";
import { sendFile } from "./files.ts";
import { inviteToGroup, joinGroup } from "./grouplinks.ts";
import { bringIntoGroup, changeGroup, createGroup, leaveGroup, placeSplit, tellBooks } from "./groups.ts";
import { guessCategory } from "./guess.ts";
import { importFile, importIos } from "./import.ts";
import { acceptInvite, createInvite, openInvite, refuseInvite, unlinkPerson } from "./invites.ts";
import { nudge } from "./nudge.ts";
import { deletePerson, savePerson } from "./people.ts";
import { photoFile } from "./photos.ts";
import { deletePlan, extendPlan, savePlan } from "./plans.ts";
import { payLink, takePurchases } from "./purchases.ts";
import { saveReminders } from "./reminders.ts";
import { settleAll } from "./settle.ts";
import { shareApp, shareSplit } from "./share.ts";
import { claimSplit, getSplit, pastReceipts, saveSplit, setDeleted } from "./splits.ts";
import { stickerSet } from "./stickers.ts";
import { sync, visit } from "./sync.ts";
import { tipLink } from "./tips.ts";
import { walletMoves } from "./wallets.ts";
import { createDebtLink } from "./webdebts.ts";

const METHODS = {
  sync,
  split_get: getSplit,
  split_save: saveSplit,
  split_delete: (ctx: Context, input: Input) => setDeleted(ctx, input, true),
  split_restore: (ctx: Context, input: Input) => setDeleted(ctx, input, false),
  split_habits: pastReceipts,
  split_claim: claimSplit,
  settle_all: settleAll,
  person_save: savePerson,
  person_delete: deletePerson,
  person_unlink: unlinkPerson,
  group_create: createGroup,
  group_change: changeGroup,
  group_leave: leaveGroup,
  group_bring: bringIntoGroup,
  group_books: tellBooks,
  split_group: placeSplit,
  group_invite: inviteToGroup,
  group_join: joinGroup,
  invite_create: createInvite,
  invite_open: openInvite,
  invite_accept: acceptInvite,
  invite_refuse: refuseInvite,
  debts_link: createDebtLink,
  split_share: shareSplit,
  app_share: shareApp,
  sticker_set: stickerSet,
  nudge,
  reminders_save: saveReminders,
  plan_save: savePlan,
  plan_extend: extendPlan,
  plan_delete: deletePlan,
  import_ios: importIos,
  import_file: importFile,
  me_save: saveMe,
  details_save: saveDetails,
  me_delete: deleteMe,
  file_send: sendFile,
  photo_file: photoFile,
  category_guess: guessCategory,
  tip_link: tipLink,
  pay_link: payLink,
  pay_taken: takePurchases,
  wallet_moves: walletMoves,
  access_link: accessLink,
  access_copy: accessCopy,
  access_read: accessRead,
} as const;

export type Method = keyof typeof METHODS;
export type Result<M extends Method> = Awaited<ReturnType<(typeof METHODS)[M]>>;

/** Runs one method for a user Telegram has vouched for. `bot` is for the methods that need something of Telegram at once. */
export async function call(platform: Platform, user: TelegramUser, method: string, input: unknown, bot: Bot | null = null): Promise<unknown> {
  if (!Object.hasOwn(METHODS, method)) throw new ApiError("unknown_method", method);
  const ctx = new Context(platform, user, bot);
  // First of all: messages, invites and history show the user's name.
  await visit(ctx);
  return METHODS[method as Method](ctx, object(input ?? {}));
}
