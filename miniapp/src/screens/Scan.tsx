import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { t } from "../i18n/index.ts";
import type { Scanned } from "../data/store.ts";
import { useStore } from "../data/view.ts";
import { money } from "../lib/format.ts";
import { haptic } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { Button } from "../ui/kit.tsx";
import "./scan.css";

const MAX_PHOTOS = 3;
/** The reading is shown at least this long: a flash would look like a glitch. */
const AT_LEAST_MS = 1600;

/**
 * Photos of a receipt in, its lines out. `more` is another way to go on,
 * shown while there is still a choice. `given` is a photo sent to the
 * bot's chat: it is fetched and read at once, nothing has to be chosen.
 */
export function Scanner({ onScanned, more, given }: { onScanned: (result: Scanned) => void; more?: React.ReactNode; given?: string | undefined }) {
  const store = useStore();
  const [reading, setReading] = useState<{ photos: File[] } | "sample" | "fetching" | null>(given ? "fetching" : null);
  const [found, setFound] = useState<Scanned | null>(null);
  /** "gone": the photo from the chat could not be had. */
  const [failed, setFailed] = useState<boolean | "gone">(false);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);

  const read = async (photos: File[]) => {
    if (photos.length === 0 && !store.sample) return;
    setFailed(false);
    setReading(photos.length > 0 ? { photos } : "sample");
    try {
      const [result] = await Promise.all([store.scan(photos), new Promise((resolve) => setTimeout(resolve, AT_LEAST_MS))]);
      if (!open.current) return;
      haptic.success();
      setFound(result);
      await new Promise((resolve) => setTimeout(resolve, 900));
      if (open.current) onScanned(result);
    } catch {
      if (!open.current) return;
      haptic.error();
      setReading(null);
      setFailed(true);
    }
  };
  const choose = (event: React.ChangeEvent<HTMLInputElement>) => void read([...(event.target.files ?? [])].slice(0, MAX_PHOTOS));
  // Once: coming back to this step later is a choice again.
  const fetched = useRef(false);
  useEffect(() => {
    if (!given || fetched.current) return;
    fetched.current = true;
    const gone = () => {
      if (!open.current) return;
      haptic.error();
      setReading(null);
      setFailed("gone");
    };
    store.photos(given).then((photos) => {
      if (!open.current) return;
      // None, where there is no sample to read instead, is as good as gone.
      if (photos.length === 0 && !store.sample) return gone();
      void read(photos);
    }, gone);
  });

  return (
    <AnimatePresence mode="wait" initial={false}>
      {reading ? (
        <motion.div key="reading" className="reading" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <div className={found ? "reading-photo found" : "reading-photo"}>
            {reading === "fetching" ? <span className="reading-wait" /> : reading === "sample" ? <Sample receipt={store.sample!} /> : <Photo file={reading.photos[0]!} />}
            {!found && <span className="beam" />}
          </div>
          <h3>{found ? t.scan.found(found.lines.length) : reading === "fetching" ? t.scan.fetching : t.scan.reading}</h3>
          <p>{found?.total != null ? money(found.total, found.currency) : t.scan.readingNote}</p>
        </motion.div>
      ) : (
        <motion.div key="choose" className="scan-choose" exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
          {failed && (
            <div className="scan-failed">
              <Cat id="p-scan" size={50} />
              <div><b>{failed === "gone" ? t.scan.gone : t.scan.failed}</b><p>{failed === "gone" ? t.scan.goneNote : t.scan.failedNote}</p></div>
            </div>
          )}
          <Pick id="scan-camera" icon="camera" capture onChange={choose}>{t.scan.camera}</Pick>
          <Pick id="scan-gallery" icon="image" quiet onChange={choose}>{t.scan.gallery}</Pick>
          {store.sample && <Button kind="quiet" icon="receipt" onClick={() => void read([])}>{t.scan.sample}</Button>}
          {more}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Pick({ id, icon, capture = false, quiet = false, onChange, children }: {
  id: string; icon: "camera" | "image"; capture?: boolean; quiet?: boolean; onChange: (event: React.ChangeEvent<HTMLInputElement>) => void; children: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button kind={quiet ? "quiet" : "main"} icon={icon} onClick={() => input.current?.click()}>{children}</Button>
      <input ref={input} id={id} className="sr" type="file" accept="image/*" tabIndex={-1} aria-hidden="true"
        multiple={!capture} {...(capture ? { capture: "environment" } : {})} onChange={onChange} />
    </>
  );
}

function Photo({ file }: { file: File }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img src={url} alt="" />;
}

/** The demo's receipt, drawn as a photo of one. */
function Sample({ receipt }: { receipt: Scanned }) {
  const price = (amount: number) => (amount / 100).toFixed(2);
  return (
    <div className="sample">
      <b>{receipt.store?.toUpperCase()}</b>
      {receipt.lines.map((line) => (
        <span key={line.id}><i>{line.quantity ?? 1} {line.name}</i><i>{price(line.amount)}</i></span>
      ))}
      <span className="sample-total"><i>TOTAL {receipt.currency}</i><i>{price(receipt.total ?? 0)}</i></span>
      <small>Grazie e arrivederci</small>
    </div>
  );
}
