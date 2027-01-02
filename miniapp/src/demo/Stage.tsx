import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { App } from "../App.tsx";
import type { Paid, Store } from "../data/store.ts";
import { onLanguage, t } from "../i18n/index.ts";
import { STAR } from "../lib/star.ts";
import { thisDevice } from "../lib/where.ts";
import { scanner } from "../receipt/scanner.ts";
import { backButton, framed } from "../telegram.ts";
import { Cat } from "../ui/Cat.tsx";
import { rest } from "../ui/idle.ts";
import { Drawn, Pic } from "../ui/Pic.tsx";
import { boards } from "../ui/splash.tsx";
import { more } from "../screens/settings-words.ts";
import { w } from "../wallets/words.ts";
import { c } from "../claims/words.ts";
import { f } from "../people/words.ts";
import { crowd } from "./crowd.ts";
import { fill } from "./story.ts";
import { type BotMessage, CAST, type Offer, type ReadyMessage, type StickerSet, type Who, World } from "./world.ts";
import "./stage.css";

const PEOPLE: readonly Who[] = ["alex", "boris", "dan"];

/** What the app can be looked at with: the story, the story with a year of everything on top of it, or nothing at all. `?data=crowd` opens the stage that way. */
type Data = "story" | "crowd" | "none";
const DATA: readonly (readonly [kind: Data, name: string])[] = [["story", "Пример"], ["crowd", "Много данных"], ["none", "С чистого листа"]];
const FILLED: Record<Data, ((world: World) => Promise<void>) | undefined> = { story: async (world) => void (await fill(world)), crowd, none: undefined };
const asked = DATA.find(([kind]) => kind === new URLSearchParams(location.search).get("data"))?.[0] ?? "story";

/**
 * `?framed=sheet`: the app as Telegram opens it when it doesn't fill the
 * screen, under a header of Telegram's own. The app then has no room to
 * keep clear at its top, and is as much lower as that header is tall.
 */
const sheet = framed && new URLSearchParams(location.search).get("framed") === "sheet";

/**
 * What to try, in the words of whoever reads the draft; the buttons and
 * screens it points at are called as the app calls them in the language it
 * speaks now.
 */
const tries = (): string[] => [
  "Листайте главную: ваш котик идёт следом по карточкам, а если листнуть сильно — падает или летит на шарике. Его можно погладить.",
  "Кнопка «Закрыть и открыть» ниже: заставка, которую видно в Telegram, пока приложение открывается.",
  "Начните трату: введите сумму или выберите, кто что брал по чеку. И нажмите «Закрыть и открыть», будто приложение закрылось само. Незаконченная трата ждёт рядом с плюсом и откроется на том же месте.",
  "«Много данных» вверху: двадцать друзей, долги в двенадцати валютах, ужин на пятнадцать человек, длинные имена и названия, год трат. Для проверки крайних случаев.",
  "«С чистого листа» вверху: первый экран новичка. Пример с монеткой в валюте вашей страны и три способа начать.",
  "Потяните друга влево и прокатите монету к его котику: долг закрыт, котик спрыгивает с качелей.",
  `Плюс → значок сканера в углу → «${t.scan.sample}»: под чек зайдут котики друзей. Нажмите на них и отметьте, кто что ел.`,
  `Плюс: введите сумму, пролистайте сцену до «${t.compose.slides.equal.name}» и нажмите на котиков — добавьте друзей.`,
  `«${t.compose.slides.amounts.name}»: кто сколько должен, можно задать суммами, процентами, долями или временем — днями, неделями, месяцами.`,
  "Верните деньги Boris и переключитесь на него: бот прислал сообщение, и платёж можно отменить.",
  "Откройте Trattoria Gatto: кто сколько должен, внизу история, кто что менял.",
  `Плюс → «${t.compose.slides.items.name}» → «${t.scan.sample}» → выберите друзей → «${c.hand.friends}»: чек ждёт, пока каждый отметит своё у себя, и до тех пор никто никому не должен. Бот написал друзьям: нажмите «${c.card.mark}» под его сообщением и отметьте за Boris.`,
  `В том же чеке выберите Dan или Vera, у них нет приложения: на карточке сплита под «${t.split.sendIn}» появится строка «${c.code.without} ${c.code.link} · ${c.code.show}». Код показывают за столом: друг наводит камеру и отмечает своё на странице в браузере, без Telegram. Здесь код ведёт на ненастоящий адрес.`,
  `Кнопка «Друг просит отметить своё» ниже: друг прочитал чек и оставил каждому отметить своё. Бот прислал кнопку «${c.card.mark}»; ваши отметки последние, и с ними сплит посчитается сам.`,
  "Кнопка «Фото чека боту» ниже: бот отвечает кнопкой, и приложение открывается уже на чтении чека.",
  `Кнопка «Оплатить телефоном» ниже: так приходит покупка, когда iPhone прикладывают к терминалу. Трата уже в списке, бот о ней написал, остаётся выбрать, с кем поделить. Настройка на iPhone: «${t.settings.title}» → «${more.pay}», там готовая команда, которая подключается сама.`,
  `«${t.settings.title}» → «${more.access}»: ChatGPT, Claude или другой ИИ прочитает ваши траты и ответит на вопросы о них. Скопируйте для него промпт и загляните, что видно по ссылке. На соседней вкладке ссылки для «Команд», таблиц и программ. Здесь все они ненастоящие, рабочие даёт бот.`,
  `Новая трата → листок календаря → «${t.repeat.short.month}»: она повторяется сама. Или дата завтра: ждёт в «${t.expenses.planned}».`,
  `Отправьте сплит («${t.split.sendIn}»): видно, каким он придёт в чат, с картинкой. И откройте ссылку как Dan: он ещё не в приложении.`,
  `«${t.settings.title}» → «${more.share}»: приглашение в приложение, с картинкой и кнопкой.`,
  `«${t.settings.title}» → «${more.stickers}»: набор стикеров с вашим собственным котиком. В Telegram бот соберёт его и откроет с кнопкой «Добавить»; здесь набор показывает карточка.`,
  "Кнопка «Бот в чате» ниже: в любом чате Telegram наберите имя бота, и он предложит ваши группы и само приложение. Выберите группу и откройте приглашение как Boris: его котик прибежит к костру. А Dan сначала скажет, он ли это.",
  `«${t.home.groups}» → Weekend crew → «${f.groupInvite}» → откройте приглашение как Boris: вместе с ним в группу заходит Mila, и долги упрощаются. Mila была должна вам, а вы — Boris: теперь она платит ему сама, а вам остаётся вернуть 6 € вместо 38 €. Строка «${f.simpleKey.on}» под списком участников это выключает: долги станут прежними у всех троих. В «Много данных» в группах есть и список «${f.planTitle}».`,
  `Новая трата → категория → плюс: своя категория с картинкой. Переименовать или удалить её можно в «${t.settings.title}» → «${t.category.title}».`,
  `«${t.home.groups}» над списком друзей: группы, и на странице друга — заметка о нём и его реквизиты.`,
  `«${t.settings.title}» → «${t.settings.language}»: язык приложения и сообщений бота. Здесь он один на всех, чьими глазами вы смотрите.`,
  `«${t.settings.title}» → «${t.settings.export}»: бот пришлёт файл со всеми данными, таблицу для Excel или файл для другого сплит-сервиса. Файл можно открыть прямо из сообщения.`,
  `«${t.settings.title}» → «${t.settings.import}»: история из Splitwise и других сплит-сервисов; для пробы там есть готовые файлы. Свой экспорт из iOS откройте с чистого листа и сверьте балансы. Файл остаётся в браузере.`,
  `«${t.settings.title}» → «${more.wallets}» → «${w.add}» → «${w.samples}»: баланс по адресу и переводы в общей ленте. Откройте перевод и скажите, кто это; у биткоина сдача ушла на другой адрес: отметьте его как свой.`,
  `«${t.settings.title}» → «${t.tip.row}»: «спасибо» звёздами Telegram. В Telegram откроется его форма оплаты; здесь её заменяет карточка с «Оплатить» и «Отмена».`,
  `«${t.settings.title}» → нажмите на имя и назовитесь иначе: Boris увидит новое имя. Внизу настроек можно удалить аккаунт и зайти заново.`,
];

/** How long the picture the app opens with is looked at when it is asked for: here there is nothing to wait for. */
const LOOK_MS = 2600;

/** Something on its way to a chat: where its link leads, and the message it goes with, if there is one. */
interface Sharing { url: string; message: ReadyMessage | null }
/** What the app is started with by a link. */
const startOf = (url: string): string | null => new URL(url).searchParams.get("startapp");
/** A store that is not there yet has nothing to tell. */
const nothing = () => () => {};
/** Telegram's payment form, which the draft stands in for: whose it is, what it asks for, and where the answer goes. */
interface PayForm { who: Who; link: string; stars: number; answer: (came: Paid) => void }

/** The app as each of its people sees it, all of them on one database. */
export function Stage() {
  const [world, setWorld] = useState<World | null>(null);
  /** The world on the stage: the one that was there before is put away. */
  const made = useRef<World | null>(null);
  const [view, setView] = useState<{ who: Who; start: string | null; visit: number }>({ who: "alex", start: null, visit: 0 });
  const [notes, setNotes] = useState<BotMessage[]>([]);
  const [sharing, setSharing] = useState<Sharing | null>(null);
  /** The field of a chat is on the stage, with the name of the bot in it. */
  const [typing, setTyping] = useState(false);
  const [help, setHelp] = useState(false);
  /** The app has sent the user to Apple's Shortcuts, to add the ready shortcut there. */
  const [adding, setAdding] = useState(false);
  /** The app has sent the user to Telegram, to their set of stickers: the set as the bot made it. */
  const [stuck, setStuck] = useState<StickerSet | null>(null);
  /** What the user has just taken along for an AI, or for a program of theirs: a link to their expenses, or a text with some. Or Claude's window, which they were about to go to with one. */
  const [taken, setTaken] = useState<string | null>(null);
  const [data, setData] = useState<Data>(asked);
  const [form, setForm] = useState<PayForm | null>(null);
  const stores = useRef(new Map<Who, Store>());
  // The page opens with the picture the app opens with in Telegram (index.html). It is the phone on this stage that it belongs on.
  const phone = useRef<HTMLElement>(null);
  const picture = useRef<Node>(null);
  const [looking, setLooking] = useState(false);
  useLayoutEffect(() => {
    const opening = document.getElementById("splash");
    if (!opening) return;
    picture.current = opening.cloneNode(true);
    // It stands there already, as far as anyone can see (stage.css). What moves in it goes on from where it is: put elsewhere on the page, it would begin anew.
    const at = opening.getAnimations({ subtree: true }).map(({ currentTime }) => currentTime);
    phone.current!.append(opening);
    opening.getAnimations({ subtree: true }).forEach((one, i) => { if (at[i] != null) one.currentTime = at[i]; });
    boards(`u${CAST.alex.id}`);
  }, []);
  const lookAtPicture = () => {
    if (!picture.current) return;
    setHelp(false);
    setLooking(true);
    const again = picture.current.cloneNode(true) as HTMLElement;
    // It is looked at for as long as this takes, and not once more after it.
    again.dataset.least = "0";
    again.style.setProperty("--h", `${phone.current!.clientHeight}px`);
    phone.current!.append(again);
    boards(`u${CAST[view.who].id}`);
    setTimeout(() => { setLooking(false); setView((now) => ({ ...now, visit: now.visit + 1 })); }, LOOK_MS);
  };

  /** The app is closed as it stands, without a question, and opened anew: with what its phone has kept, and nothing it only remembered. */
  const reopen = async () => {
    // Out of sight it writes down what it has, and in the next moment it is gone.
    window.dispatchEvent(new Event("pagehide"));
    await new Promise((resolve) => { setTimeout(resolve); });
    world?.closed(view.who);
    stores.current.delete(view.who);
    lookAtPicture();
  };

  /** Other data on the stage. A great deal of it takes a moment to make up: the picture is over the phone meanwhile. */
  const stageWith = (kind: Data) => {
    setHelp(false);
    if (kind === data) return;
    setData(kind);
    if (kind !== "crowd") return;
    setWorld(null);
    lookAtPicture();
  };

  useEffect(() => {
    let current = true;
    // The page stands still while it is made up: whatever is to be seen by then is drawn first.
    const drawn = new Promise((resolve) => setTimeout(resolve, data === "crowd" ? 80 : 0));
    void drawn.then(() => (current ? World.create(FILLED[data]) : null)).then((w) => {
      if (!w) return;
      if (!current) return w.close();
      made.current?.close();
      made.current = w;
      // Mila has no phone on this page: she comes into a group with Boris, so that three see it and its debts are simplified.
      w.together = true;
      stores.current.clear();
      setNotes([]);
      setView((now) => ({ who: "alex", start: null, visit: now.visit + 1 }));
      setWorld(w);
    });
    return () => { current = false; };
  }, [data]);
  const add = useCallback((note: BotMessage) => setNotes((now) => [...now.slice(-1), note]), []);
  useEffect(() => world?.messages.on(add), [world, add]);
  useEffect(() => {
    if (notes.length === 0) return;
    const timer = setTimeout(() => setNotes((now) => now.slice(1)), 9000);
    return () => clearTimeout(timer);
  }, [notes]);

  /** The form is closed with that answer: paid, when the bot was told so and has the Stars. */
  const closeForm = async (yes: boolean) => {
    if (!form) return;
    setForm(null);
    form.answer(yes && world ? await world.pay(form.who, form.link) : "cancelled");
  };
  const look = (who: Who, start: string | null = null) => {
    // Someone whose account was deleted comes back as on a first visit.
    if (stores.current.get(who)?.state.gone) stores.current.delete(who);
    void closeForm(false);
    setNotes([]);
    setSharing(null);
    setTyping(false);
    setAdding(false);
    setStuck(null);
    setTaken(null);
    setHelp(false);
    setView((now) => ({ who, start, visit: now.visit + 1 }));
  };
  const storeOf = (who: Who): Store | null => {
    if (!world) return null;
    let store = stores.current.get(who);
    if (!store) {
      store = world.store(who, {
        quiet: rest,
        onShare: ({ url, message }) => void Promise.resolve(message && world.ready(message)).then((ready) => setSharing({ url, message: ready || null })),
        device: thisDevice(),
        // Telegram's form asks for a yes before anything is paid: here a card of the draft does.
        pay: (link) => new Promise((answer) => setForm({ who, link, stars: world.invoice(link) ?? 0, answer })),
        shortcut: () => setAdding(true),
        stickers: (url) => setStuck(world.stickers(url)),
        taken: setTaken,
        visit: setTaken,
        ...(readForReal ? { scan: readForReal } : {}),
      });
      stores.current.set(who, store);
    }
    return store;
  };
  const press = async (message: BotMessage, button: BotMessage["buttons"][number]) => {
    setNotes((now) => now.filter(({ id }) => id !== message.id));
    if (button.callback_data) {
      await world!.press(message.to, button.callback_data);
      await stores.current.get(view.who)?.refresh();
    } else if (button.url) {
      look(message.to, startOf(button.url));
    }
  };
  /** Paid at a till with an iPhone: the bot writes of it, and an app that is open finds it at its next look for news, which here is now. */
  const payByPhone = async () => {
    setHelp(false);
    await world?.payByPhone(view.who);
    await stores.current.get(view.who)?.refresh();
  };

  /** A friend read a receipt and asks whoever looks to tick their own: the bot writes, and the split stands in their list already. */
  const askToTick = async () => {
    setHelp(false);
    await world?.askToTick(view.who);
    await stores.current.get(view.who)?.refresh();
  };

  const toClaude = taken?.startsWith("https://claude.ai/") ?? false;
  /** Whoever it is for: an AI is sent the prompt or connects, and everything else is pasted into some other app. */
  const forApp = taken !== null && !toClaude && !taken.includes("\n") && !taken.endsWith("/mcp");
  /** The link is used by whoever it was given to, and the user comes back to the app. */
  const useTaken = async () => {
    const [link = ""] = /https:[^\s=]+\/api\/[^\s"]+/.exec(taken ?? "") ?? [];
    setTaken(null);
    await (link.endsWith("/mcp") ? world?.connect(link, toClaude ? "claude-ai" : "openai-mcp") : world?.read(link));
    document.dispatchEvent(new Event("visibilitychange"));
  };

  const store = storeOf(view.who);
  // One language on the whole stage. Each of its people has a setting of
  // their own, as every user of the real app has; here what one of them picks
  // goes for the others as well, or the app would change its language with
  // the eyes it is looked through. Whoever comes on stage is brought in line
  // before their app is shown, so that it doesn't start in another one.
  const picked = useRef("");
  const saving = useRef(false);
  const theirs = useSyncExternalStore(store ? store.subscribe : nothing, () => (store?.state.ready ? store.state.settings.language : null));
  const [inLine, setInLine] = useState(-1);
  useEffect(() => {
    if (!store || saving.current) return;
    const { visit } = view;
    if (inLine === visit) {
      if (theirs !== null) picked.current = theirs;
    } else if (theirs === null) {
      // Their app is not shown yet, and it is the app that starts its store.
      if (picked.current !== "") void store.start();
    } else if (theirs !== picked.current) {
      // Shown once it is kept, not when it is said: the app reads its settings again as it starts.
      saving.current = true;
      void store.saveSettings({ language: picked.current }).catch(() => {}).then(() => { saving.current = false; setInLine(visit); });
    } else {
      setInLine(visit);
    }
  }, [store, theirs, inLine, view]);
  const shown = !looking && store !== null && (inLine === view.visit || picked.current === "");
  const people = (
    <div className="stage-people" role="radiogroup" aria-label="Чьими глазами">
      {PEOPLE.map((who) => (
        <button key={who} type="button" role="radio" aria-checked={view.who === who} onClick={() => look(who)}>
          <Cat id={`u${CAST[who].id}`} size={30} />{CAST[who].first_name}
        </button>
      ))}
    </div>
  );
  // The list names buttons of the app: it is told again when the app begins to speak another language.
  const [, retell] = useState(0);
  useEffect(() => onLanguage(() => retell((times) => times + 1)), []);
  const filled = (
    <div className="stage-people" role="radiogroup" aria-label="Какие данные показать">
      {DATA.map(([kind, name]) => <button key={kind} type="button" role="radio" aria-checked={data === kind} onClick={() => stageWith(kind)}>{name}</button>)}
    </div>
  );
  const list = (
    <>
      <ol>{tries().map((text) => <li key={text}>{text}</li>)}</ol>
      <button type="button" className="stage-reset" onClick={() => { setHelp(false); void world?.sendPhoto(view.who); }}>Фото чека боту</button>
      <button type="button" className="stage-reset" onClick={() => void payByPhone()}>Оплатить телефоном</button>
      {/* Among friends only: who starts from nothing has none yet. */}
      {data !== "none" && <button type="button" className="stage-reset" onClick={() => void askToTick()}>Друг просит отметить своё</button>}
      <button type="button" className="stage-reset" onClick={() => { setHelp(false); setTyping(true); }}>Бот в чате</button>
      <button type="button" className="stage-reset" onClick={() => void reopen()}>Закрыть и открыть</button>
    </>
  );
  return (
    <div className={sheet ? "stage framed under" : framed ? "stage framed" : "stage"}>
      <aside className="stage-text">
        <h1>Non Bank в&nbsp;Telegram</h1>
        <p>Черновик приложения на выдуманных данных. Серверный код настоящий, но работает прямо в браузере и никуда ничего не отправляет.</p>
        <h2>Чьими глазами смотреть</h2>
        {people}
        <h2>Данные</h2>
        {filled}
        <h2>Что попробовать</h2>
        {list}
      </aside>
      <div className="stage-bar">{people}<button type="button" aria-expanded={help} onClick={() => setHelp(!help)}>{help ? "✕" : "?"}</button></div>
      <main ref={phone}>
        {sheet && <Chrome over={false} />}
        {shown && (sheet ? <div className="stage-view"><App key={view.visit} store={store} start={view.start} /></div> : <App key={view.visit} store={store} start={view.start} />)}
        {framed && !sheet && <Chrome over />}
        {help && <div className="stage-help stage-text"><h2>Данные</h2>{filled}<h2>Что попробовать</h2>{list}</div>}
        <div className="notes" role="status">
          <AnimatePresence>
            {notes.map((note) => (
              <motion.div key={note.id} layout className="note-card" initial={{ y: -90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 32 }}
                drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.8, bottom: 0.1 }} onDragEnd={(_, { offset }) => { if (offset.y < -30) setNotes((now) => now.filter(({ id }) => id !== note.id)); }}>
                <small>{note.to === view.who ? "Бот пишет вам" : `Бот пишет: ${CAST[note.to].first_name}`}</small>
                <p>{bold(note.html)}</p>
                {note.file && <a className="note-file" href={fileLink(note.file)} download={note.file.name}><Pic emoji="📄" size={16} /> {note.file.name}<i>{size(note.file.text)}</i></a>}
                <div>{note.buttons.map((button) => <button key={button.text} type="button" onClick={() => void press(note, button)}>{button.text}</button>)}</div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        {typing && world && (
          <ChatField ask={(typed) => world.offers(view.who, typed)} onClose={() => setTyping(false)}
            onPick={async ({ id }) => { const message = await world.ready(id); setTyping(false); if (message) setSharing({ url: message.url, message }); }} />
        )}
        {sharing && (
          <div className="stage-pay">
            <div className="note-card stage-chat" role="dialog" aria-label="Сообщение в чат">
              <small>Здесь Telegram покажет ваши чаты и группы. В выбранный чат придёт:</small>
              {sharing.message && (
                <figure>
                  <img src={sharing.message.picture} alt="" />
                  <figcaption>{sharing.message.text}</figcaption>
                  <span>{sharing.message.button}</span>
                </figure>
              )}
              <small>Только в черновике: за кого открыть ссылку?</small>
              <div>
                {PEOPLE.filter((who) => who !== view.who).map((who) => <button key={who} type="button" onClick={() => look(who, startOf(sharing.url))}>{CAST[who].first_name}</button>)}
                <button type="button" onClick={() => setSharing(null)}>Закрыть</button>
              </div>
            </div>
          </div>
        )}
        {adding && (
          <div className="stage-pay">
            <div className="note-card" role="dialog" aria-label="Приложение «Команды»">
              <small>Здесь iPhone откроет страницу готовой команды Non Bank. Человек добавит её, включит автоматизацию и один раз нажмёт ▶. Команда сама вернёт его в Telegram, на этот экран.</small>
              <div>
                <button type="button" onClick={() => setAdding(false)}>Закрыть</button>
                <button type="button" onClick={() => { setAdding(false); void world?.runShortcut(view.who).then((link) => look(view.who, startOf(link))); }}>Нажать ▶</button>
              </div>
            </div>
          </div>
        )}
        {taken !== null && (
          <div className="stage-pay">
            <div className="note-card" role="dialog" aria-label={toClaude ? "Окно Claude" : forApp ? "Другое приложение" : "Чат с ИИ"}>
              <small>{toClaude ? "Здесь откроется сайт Claude, где имя и ссылка уже вписаны. Человек нажмёт Continue и Add."
                : taken.includes("\n") ? "Этот промпт вы отправите ИИ, и он сам откроет ссылки из него."
                : taken.endsWith("/mcp") ? "Эту ссылку вы один раз впишете в настройках ИИ."
                : taken.startsWith("=") ? "Эту формулу вы вставите в ячейку Google Таблицы, и она сама возьмёт ваши траты."
                : "Эту ссылку вы вставите в другое приложение, и оно само возьмёт ваши траты."}</small>
              <p className="note-warns">В черновике ссылки ненастоящие: по ним никто ничего не прочитает. Рабочие даёт бот.</p>
              <div>
                <button type="button" onClick={() => setTaken(null)}>Закрыть</button>
                <button type="button" onClick={() => void useTaken()}>{taken.endsWith("/mcp") ? "Подключить" : forApp ? "Открыть за него" : "Открыть за ИИ"}</button>
              </div>
            </div>
          </div>
        )}
        {stuck && (
          <div className="stage-pay">
            <div className="note-card stage-set" role="dialog" aria-label="Набор стикеров в Telegram">
              <small>Здесь Telegram покажет набор, который бот только что собрал, и свою кнопку «Добавить стикеры».</small>
              <p><b>{stuck.title}</b></p>
              <figure>{stuck.pictures.map((picture, at) => <img key={at} src={picture} alt="" />)}</figure>
              <div>
                <button type="button" onClick={() => setStuck(null)}>Закрыть</button>
              </div>
            </div>
          </div>
        )}
        {form && (
          <div className="stage-pay">
            <div className="note-card" role="dialog" aria-label="Форма оплаты Telegram">
              <small>Здесь Telegram покажет свою форму оплаты</small>
              <p><b>Support Non Bank</b><span><Drawn art={STAR} size={18} />{form.stars}</span></p>
              <div>
                <button type="button" onClick={() => void closeForm(false)}>Отмена</button>
                <button type="button" onClick={() => void closeForm(true)}>Оплатить</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

/** Telegram HTML of our messages: bold and three escaped characters. */
function bold(html: string): React.ReactNode[] {
  const plain = (text: string) => text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
  return html.split(/<b>(.*?)<\/b>/).map((part, i) => (i % 2 === 1 ? <b key={i}>{plain(part)}</b> : plain(part)));
}

/** The field of a chat with the name of the bot in it, and over it what the bot offers there. Telegram draws both itself. */
function ChatField({ ask, onPick, onClose }: { ask: (typed: string) => Promise<Offer[]>; onPick: (offer: Offer) => void; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [offers, setOffers] = useState<Offer[]>([]);
  useEffect(() => {
    let current = true;
    void ask(typed).then((next) => { if (current) setOffers(next); });
    return () => { current = false; };
    // The one who asks is the same for as long as the field is there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);
  return (
    <div className="stage-pay">
      <div className="note-card stage-field" role="dialog" aria-label="Бот в чате">
        <small>В любом чате Telegram: наберите имя бота и выберите, куда позвать</small>
        <ul>
          {offers.map((offer) => (
            <li key={offer.id}><button type="button" onClick={() => onPick(offer)}><img src={offer.small} alt="" /><span><b>{offer.title}</b><small>{offer.about}</small></span></button></li>
          ))}
        </ul>
        <label><span>@nonbank_bot</span><input value={typed} aria-label="Сообщение" autoComplete="off" onChange={(event) => setTyped(event.target.value)} /></label>
        <div><button type="button" onClick={onClose}>Закрыть</button></div>
      </div>
    </div>
  );
}

/** A document from the bot, to save and look into: in Telegram it would be in the chat. */
function fileLink({ type, text }: NonNullable<BotMessage["file"]>): string {
  return `data:${type};charset=utf-8,${encodeURIComponent(text)}`;
}

function size(text: string): string {
  const bytes = new Blob([text]).size;
  return bytes < 1024 ? `${bytes} Б` : `${Math.round(bytes / 1024)} КБ`;
}

/** `?scan=staging` reads real photos with the staging server, to work on the scanner without a bot. */
const readForReal = new URLSearchParams(location.search).get("scan") === "staging"
  ? scanner((body) => {
    body.set("device_id", "miniapp-dev-browser");
    return fetch("https://staging.non-bank.app/v1/parse-receipt", { method: "POST", body, signal: AbortSignal.timeout(75_000) });
  }, 75)
  : null;

/**
 * What Telegram draws on an iPhone, shown with `?framed` to see how the
 * screens stand with it. Over an app that fills the screen: the handle, the
 * way back or out, and its own menu, and the app keeps clear of them. Above
 * an app that doesn't (`?framed=sheet`): a header of its own, with the name
 * of the bot. The room it takes is said to the page the way Telegram says it.
 */
function Chrome({ over }: { over: boolean }) {
  const back = useSyncExternalStore(backButton.listen, backButton.now);
  useEffect(() => {
    const root = document.documentElement.style;
    const insets = over
      ? { "--tg-safe-area-inset-top": "54px", "--tg-content-safe-area-inset-top": "46px", "--tg-safe-area-inset-bottom": "34px" }
      : { "--tg-safe-area-inset-top": "0px", "--tg-content-safe-area-inset-top": "0px", "--tg-safe-area-inset-bottom": "20px" };
    for (const [name, value] of Object.entries(insets)) root.setProperty(name, value);
    return () => { for (const name of Object.keys(insets)) root.removeProperty(name); };
  }, [over]);
  if (!over) {
    return (
      <div className="chrome above">
        <i />
        <button type="button" aria-label={back ? "Back" : "Close"} onClick={() => back?.()}>{back ? "‹" : "✕"}</button>
        <b>Non Bank<small>мини-приложение</small></b>
        <span>⋯</span>
      </div>
    );
  }
  return (
    <div className="chrome">
      <i />
      <button type="button" aria-label={back ? "Back" : "Close"} onClick={() => back?.()}>{back ? "‹ Назад" : "✕ Закрыть"}</button>
      <span>⌄ ⋯</span>
    </div>
  );
}
