# Mini App

Приложение Non Bank для Telegram: React + Motion, общая логика в `packages/core`, сервер в `packages/server` (его запускает Worker из `backend/`).

```sh
npm install                 # в корне репозитория
npm run dev -w miniapp      # экраны на демо-данных, http://localhost:5173
npm run test -w miniapp
```

В режиме `dev` и `demo` Telegram не нужен: настоящий код сервера работает прямо в браузере на базе в памяти, и можно смотреть глазами трёх человек (`src/demo/`). В продакшен-сборку ничего из этого не попадает.

- `?scan=staging` в адресе `dev` читает настоящие фото чеков через staging.
- `npm run demo -w miniapp` собирает то же демо одним HTML-файлом в `dist-demo/`.
- `npm run build -w miniapp` собирает приложение для `non-bank.app/app/`. Имя бота берётся из `VITE_BOT_USERNAME`.

Картинки бота (аватарка, анимация над первым ответом, файлы для BotFather) рисует `node scripts/bot-pictures.mjs`: нужны Chrome и `ffmpeg`. Его запускают, только когда рисунок поменялся, готовые файлы лежат в репозитории.

Стикеры рисует `node scripts/stickers.mjs`: он пишет `packages/core/src/stickers/data.ts`, ничего, кроме Node, ему не нужно. С `--check` он только сверяет этот файл с тем, что рисует сейчас (то же делает `test/stickers.test.ts`), а с папкой и id котиков после неё складывает туда готовые PNG, чтобы посмотреть: `node scripts/stickers.mjs /tmp/cats u39 u114`.

## Проверки в браузере

Нужен Chrome; путь к другому браузеру — в `CHROMIUM`.

```sh
npm run demo -w miniapp && npm run e2e:demo -w miniapp     # жесты и экраны
npm run build -w miniapp && npm run e2e:live -w miniapp    # сборка + локальный Worker + D1 + подставной Telegram
```

Для `e2e:live` нужны зависимости `backend/` (`npm ci` в этой папке).

После правок в том, как двигаются экраны, шаги и шторки, есть ещё прогон наугад: минуту нажимает, тянет и возвращается в случайном порядке и смотрит, не остался ли кто не на своём месте. Пока едут шаги сплита, он смотрит каждый кадр.

```sh
npm run demo -w miniapp && npm run e2e:walk -w miniapp     # или: npm run e2e:walk -w miniapp -- <секунд> <номер>, номер повторяет тот же путь
```

Chrome показывает не всё: заставка, например, мерцала только в Safari. Его движок есть и для Linux, это WebKitGTK. Так можно снять экран покадрово, без iPhone:

```sh
apt-get install -y --no-install-recommends libwebkit2gtk-4.1-0 xvfb matchbox-window-manager ffmpeg
python3 -m http.server 8080 -d dist-demo &
Xvfb :77 -screen 0 393x852x24 & export DISPLAY=:77 LIBGL_ALWAYS_SOFTWARE=1; sleep 1
matchbox-window-manager -use_titlebar no & sleep 1
/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser --full-screen http://127.0.0.1:8080/ &
ffmpeg -t 6 -f x11grab -framerate 60 -video_size 393x852 -i :77 -c:v libx264rgb -crf 0 film.mkv
```

Одного открытия мало: что зависит от случая, видно на десятке подряд, и лучше рядом с прежней сборкой. Рисует кадры Linux иначе, чем iPhone, поэтому последнее слово за телефоном.

## Где что

| | |
|---|---|
| `index.html` | заставка: она на экране раньше, чем код приложения (`src/ui/splash.tsx` её убирает) |
| `src/telegram.ts` | всё, что берём у Telegram, с запасным вариантом для браузера |
| `src/data/store.ts` | данные экранов: сплиты с сервера, личное из CloudStorage |
| `src/i18n/en.ts` | все тексты; новый язык — файл с теми же ключами и строка в `index.ts` |
| `src/screens/` | экраны |
| `src/claims/` | чек, в котором каждый отмечает своё: экран отметок, блоки карточки (`Card.tsx`: плашка с «не ждать», «Изменить мои отметки» у заголовка чека, подвал с отправкой и строкой «Без Telegram») и QR-код ссылки (`Code.tsx`); приходит отдельным файлом после старта |
| `src/stickers/` | стикеры со своим котиком: шторка в настройках; приходит отдельным файлом, когда её открыли |
| `src/lib/simple.ts`, `src/people/Simple.tsx` | упрощение долгов в группе: что приложение сообщает серверу о долгах и как прибавляет план к своим суммам; строка под участниками группы и её шторка, блок «Who else pays whom» |
| `src/receipt/` | фото чека: поворот, полосы, резкость, JPEG |
| `src/demo/` | демо: база в браузере, история, витрина |
