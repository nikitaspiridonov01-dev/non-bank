import { ApiFailure } from "../data/api.ts";
import { explain, useApp } from "../data/view.ts";
import { t } from "../i18n/index.ts";
import { Cat } from "../ui/Cat.tsx";
import { Button, Empty } from "../ui/kit.tsx";

/** In place of a screen that couldn't be fetched: a way to try once more. Where nothing is said of why, a file of the app didn't come. */
export function Failed({ error, again }: { error?: unknown; again: () => void }) {
  const me = useApp((state) => state.me.id);
  const offline = !error || (error instanceof ApiFailure && error.code === "offline");
  return (
    <Empty picture={<Cat id={me} size={80} asleep />} title={offline ? t.later.title : explain(error)} note={offline ? t.later.note : ""}>
      <Button onClick={again}>{t.tryAgain}</Button>
    </Empty>
  );
}

/** In place of what a link was to open: it leads nowhere any more, or it is only that nobody could be asked just now. */
export function LinkFailed({ error, again }: { error: unknown; again: () => void }) {
  if (!(error instanceof ApiFailure) || error.code === "offline" || error.code === "internal" || error.code === "unauthorized") return <Failed error={error} again={again} />;
  return <Empty picture={<Cat id="p-late" size={80} asleep />} title={t.invite.expired} note={t.invite.expiredNote} />;
}
