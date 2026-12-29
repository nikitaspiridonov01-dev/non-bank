// What stands at the address, for the user themselves: before they give it
// to anybody they can see what whoever has it will see. They ask from the
// app, signed in, and it isn't counted: when it was read last says when
// somebody else did.

import { ACCESS_SECRET, accessId } from "../../../core/src/access/index.ts";
import type { Context } from "../context.ts";
import { ApiError } from "../errors.ts";
import { type Input, matching } from "../input.ts";
import { readAccess } from "./pages.ts";

export async function accessRead(ctx: Context, input: Input): Promise<{ text: string }> {
  const secret = matching(input, "secret", ACCESS_SECRET);
  const own = await ctx.db.get("SELECT 1 AS yes FROM accesses WHERE user_id = :user AND id = :id", { user: ctx.user.id, id: await accessId(secret) });
  if (own === null) throw new ApiError("not_found", "secret");
  return { text: (await readAccess(ctx.platform, { secret, path: "", query: {}, peek: true })).body };
}
