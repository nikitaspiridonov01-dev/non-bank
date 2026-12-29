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

## Проверки в браузере

Нужен Chrome; путь к другому браузеру — в `CHROMIUM`.

```sh
npm run demo -w miniapp && npm run e2e:demo -w miniapp     # жесты и экраны
npm run build -w miniapp && npm run e2e:live -w miniapp    # сборка + локальный Worker + D1 + подставной Telegram
```

Для `e2e:live` нужны зависимости `backend/` (`npm ci` в этой папке).

После правок в том, как двигаются экраны, шаги и шторки, есть ещё прогон наугад: минуту нажимает, тянет и возвращается в случайном порядке и смотрит, не остался ли кто не на своём месте.

```sh
npm run demo -w miniapp && npm run e2e:walk -w miniapp     # или: npm run e2e:walk -w miniapp -- <секунд> <номер>, номер повторяет тот же путь
```

## Где что

| | |
|---|---|
| `index.html` | заставка: она на экране раньше, чем код приложения (`src/ui/splash.tsx` её убирает) |
| `src/telegram.ts` | всё, что берём у Telegram, с запасным вариантом для браузера |
| `src/data/store.ts` | данные экранов: сплиты с сервера, личное из CloudStorage |
| `src/i18n/en.ts` | все тексты; новый язык — файл с теми же ключами и строка в `index.ts` |
| `src/screens/` | экраны |
| `src/receipt/` | фото чека: поворот, полосы, резкость, JPEG |
| `src/demo/` | демо: база в браузере, история, витрина |
