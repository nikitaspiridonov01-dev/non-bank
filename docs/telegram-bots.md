# Боты для Mini App: что сделать, когда определитесь с именами

Нужны два бота: тестовый (staging) и боевой. Всё остальное для первого запуска уже готово, поэтому после этих шагов приложение откроется в тестовом боте в тот же день.

## Где мы сейчас (22 декабря 2026)

- Тестовый бот [@non_bank_bot](https://t.me/non_bank_bot) подключён к `staging.non-bank.app`: приложение открывается кнопкой «Open» в чате с ботом.
- У бота ещё не включён Main Mini App (шаг 2 ниже). Пока его нет, ссылки-приглашения `t.me/non_bank_bot?startapp=…` не открывают приложение.
- Боевого бота пока нет: шаги 1–3 для него остаются.
- Секрет `TELEGRAM_OWNER_IDS` не задан: команда `/stats` никому не отвечает.
- Веб-версия сплита для друзей без Telegram работает на staging: ссылка берётся на экране сплита.

Повторить подключение или посмотреть состояние бота: workflow `miniapp`, поле `deploy` = `staging` или `check`.

## Ваша часть

### 1. Создать ботов

В [@BotFather](https://t.me/BotFather), команда `/newbot`, два раза:

| | Имя (видят люди) | Юзернейм |
|---|---|---|
| Тестовый | Non Bank Test | например `nonbank_test_bot` |
| Боевой | Non Bank | например `nonbank_bot` или `nonbank_app_bot` |

Юзернейм заканчивается на `bot`. На 22 декабря эти три выглядели свободными, но точно скажет только BotFather. Имя потом можно поменять. Юзернейм лучше выбрать сразу: он в каждой ссылке на сплит.

### 2. Включить Mini App

У каждого бота: **Bot Settings → Configure Mini App → Enable Mini App**, адрес:

- тестовый: `https://staging.non-bank.app/app/`
- боевой: `https://non-bank.app/app/` (можно позже, перед запуском)

Без этого ссылки вида `t.me/<бот>?startapp=…` не откроют приложение.

### 3. Положить токены в GitHub

Токены, которые выдал BotFather, в чат не присылайте. Репозиторий → Settings → Secrets and variables → Actions → New repository secret:

| Имя секрета | Что положить |
|---|---|
| `BOT_TEST_KEY` | токен тестового бота (подойдёт и имя `TELEGRAM_BOT_TOKEN_STAGING`) |
| `TELEGRAM_BOT_TOKEN` | токен боевого бота |
| `TELEGRAM_OWNER_IDS` | необязательно: ваш числовой Telegram id. С ним бот ответит вам на `/stats` |

### 4. Добавить права токену Cloudflare

Сейчас токен из секрета `CLOUDFLARE_API_TOKEN` умеет выкладывать Worker, но не умеет менять базу: пробный запуск 22 декабря остановился на этом.

В [панели Cloudflare](https://dash.cloudflare.com): ваш аккаунт → Manage Account → Account API Tokens → этот токен → Edit → Permissions → добавить **Account · D1 · Edit** → сохранить. Сам токен при этом не меняется, секрет в GitHub обновлять не нужно.

### 5. Написать мне

Достаточно «боты готовы».

## Что сделаю я

Запущу workflow `miniapp` с `deploy: staging`. Он:

1. прогонит все проверки;
2. добавит таблицы Mini App в staging-базу (миграция `0010`);
3. выложит Worker вместе с приложением на `staging.non-bank.app/app/`;
4. передаст Worker'у токен, а боту — адрес для сообщений, команды, описание и кнопку «Open» (`backend/scripts/bot.mjs`);
5. проверит, что всё отвечает.

Боевой сервер при этом не меняется.

### Что проверим в настоящем Telegram

Это нельзя проверить без бота. По каждому пункту нужен ответ «работает» или обходной путь.

| Проверка | Где смотреть |
|---|---|
| Вход, тема, отступы, кнопка «Назад» | iOS, Android, Desktop, Web |
| Жесты: монета, перетаскивание строк чека, смахивание строк | iOS и Android, в том числе слабый Android |
| Фото чека: камера и галерея, поворот снимка | iOS, Android |
| CloudStorage: скорость, размер пачки, что остаётся после удаления чата с ботом | два устройства сразу |
| Ссылка-приглашение: приложение закрыто и уже открыто | iOS, Android |
| Сообщения бота и кнопки под ними | вы и друг |
| `shareMessage`: красивая карточка вместо обычной ссылки | нужен ли inline-режим |
| Ссылка для друга без Telegram: открывается ли системное «Поделиться», как выглядит превью, проходит ли «I paid» | iOS, Android; WhatsApp, iMessage, Viber |

## Тексты бота

Они в коде, менять их в BotFather не нужно: следующий запуск вернёт то, что в `backend/scripts/bot.mjs`.

- **О боте** (профиль): Split bills with friends and see who owes whom, in any currency.
- **Описание** (пустой чат): Split bills with friends: equally, by amounts, or item by item from a photo of the receipt. Non Bank remembers who owes whom, in any currency, and converts at the market rate. Your own expenses stay in your Telegram cloud: only you see them.
- **Команды:** `/start` — Open Non Bank, `/help` — How it works. Команда `/stats` работает только у владельца и в списке не показана.
- **Сообщения** о сплитах, оплатах и напоминаниях: `packages/server/src/messages.ts`.

## Telegram Serverless

На этих двух ботах его не включайте: он забирает сообщения бота себе, и наш сервер перестанет их получать. Для пробы создадим третьего бота.
