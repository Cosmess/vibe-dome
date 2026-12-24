# vibe-dome

[Português](https://github.com/Cosmess/vibe-dome/blob/main/README.md) · [English](https://github.com/Cosmess/vibe-dome/blob/main/README.en.md) · [中文](https://github.com/Cosmess/vibe-dome/blob/main/README.zh-CN.md) · **Русский**

**«Железный купол» для вайб-кодеров.**

Как система противоракетной обороны, vibe-dome обнаруживает и перехватывает поддельные, вредоносные или выдуманные ИИ пакеты до того, как они попадут в ваш проект. Вы продолжаете просить, ИИ продолжает устанавливать, а всё опасное сбивается на подлёте.

Установите плагин в Claude Code — и готово. Без настройки, без лишних команд, без чтения документации.

[![Лицензия: Apache-2.0](https://img.shields.io/badge/%D0%BB%D0%B8%D1%86%D0%B5%D0%BD%D0%B7%D0%B8%D1%8F-Apache--2.0-blue.svg)](https://github.com/Cosmess/vibe-dome/blob/main/LICENSE)

> **Статус:** версия 0.1, первая. Работает в Claude Code с npm, pip и uv; с инструментом PowerShell в Windows пока не проверялась. Реальный прогресс с доказательствами ведётся в [`docs/progress.md`](https://github.com/Cosmess/vibe-dome/blob/main/docs/progress.md) (на португальском).

## Проблема

Вы просите агента «установи axios» и опечатываетесь: `axxios`. Или ИИ сам придумывает правдоподобное имя. Агент без колебаний запускает `npm install`, и поддельный пакет с бэкдором попадает в ваш проект — с доступом к вашим файлам, токенам и переменным окружения.

Вайб-кодеры принимают всё, что устанавливает ИИ, не читая. Именно на них и рассчитывают авторы поддельных пакетов.

## Как происходит перехват

```
Вы: «установи axxios»
Claude: npm install axxios
vibe-dome: Я остановил установку: `axxios` похож на подделку под `axios`. Вы имели в виду `axios`?
Вы: «да»
Claude: npm install axios   ✓
```

Когда всё в порядке, vibe-dome молчит: установка идёт без предупреждений и без вопросов. В измеренных нами проектах первая проверка занимала до 13 секунд, повторная — меньше 2.

| Угроза | Пример | Что происходит |
|---|---|---|
| Подделка под популярный пакет | `axxios` вместо `axios` | Блокируется, предлагается правильный |
| Известное вредоносное ПО | `axois` (`MAL-2025-15245`) | Блокируется; даже исключение не разрешает |
| Несуществующий пакет | имя, выдуманное ИИ | Блокируется |
| Имя импорта вместо имени пакета | `cv2`, `sklearn` | Блокируется, предлагаются `opencv-python`, `scikit-learn` |
| Только что захваченная версия | `axios@1.14.1`, удалённая из npm | Блокируется; при разрешении зависимостей никогда не выбираются версии моложе 3 дней |
| Новый и почти никем не используемый пакет | опубликован вчера | Блокируется |
| Скрипт установки | `postinstall`, `setup.py` | Скрипты отключены в сессиях Claude |
| Ненадёжный источник | git-URL, tarball, подменённый registry | Блокируется |

Правила применяются ко всему дереву зависимостей, а не только к запрошенному пакету.

## Установка

Нужен [Node](https://nodejs.org) 22.12 или новее. В Claude Code:

```
/plugin marketplace add Cosmess/vibe-dome
/plugin install vibe-dome
```

Вот и всё. Откройте Claude Code снова, и одна строка подтвердит, что купол активен. Чтобы увидеть блокировку, попросите Claude «установить `@vibe-dome/canary`» — это наш тестовый пакет. Чтобы удалить плагин, используйте `/plugin uninstall vibe-dome`.

## CLI в терминале (из исходного кода)

Для защиты она не нужна. Нужны Node 22.12 или новее и pnpm. CLI запрашивает только метаданные npm, PyPI и OSV; ничего не устанавливается.

```bash
git clone https://github.com/Cosmess/vibe-dome && cd vibe-dome
pnpm install --frozen-lockfile && pnpm build
node packages/cli/dist/bin.js check npm axxios      # подделка под axios: блокируется
node packages/cli/dist/bin.js check pypi cv2        # имя импорта: предлагает opencv-python
node packages/cli/dist/bin.js scan --cwd ../meu-app # вредоносное ПО в установленных версиях
node packages/cli/dist/bin.js doctor                # плагин установлен и блокирует?
node packages/cli/dist/bin.js allow npm my-package  # разрешить одну версию пакета; только вы, в терминале
node packages/cli/dist/bin.js remove                # удалить плагин и ~/.vibe-dome
```

`check` проверяет пакет и зависимости, которые пришли бы вместе с ним; `scan` ищет известное вредоносное ПО в версиях, которые уже есть в проекте (`package-lock.json`, `uv.lock` или `requirements.txt`). Коды выхода: `0` разрешено, `1` заблокировано, `2` ошибка; `--json` выводит полный результат, `--offline` решает только по локальному списку. Сообщения выводятся на португальском или английском, в зависимости от языка Claude Code или компьютера.

Чтобы попробовать изменение в хуке, соберите плагин и откройте с ним Claude Code:

```bash
pnpm build:plugin
claude --plugin-dir plugins/claude-code
```

Хук проверяет и блокирует, применяет трёхдневный порог (npm и pip) и не даёт запускаться неизвестным установочным скриптам. В uv трёхдневный порог действует для запрошенного пакета, но не для его зависимостей.

## Что покрывает версия 0.1

| Пункт | Покрытие |
|---|---|
| Агент | Claude Code |
| Node | npm (`npm`, `npx`) |
| Python | pip и uv |
| Системы | Windows, macOS и Linux |

`pnpm`, `yarn`, `bun` и `poetry` пока не анализируются. Чтобы они не стали обходным путём, vibe-dome запрещает эти команды в Claude Code и объясняет, что их можно запустить в собственном терминале.

## Принципы

- **Решает код, а не ИИ.** Ни одна языковая модель не решает, безопасен ли пакет. Даже если агента обманут, блокировка останется ([ADR-0002](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0002-decisao-deterministica-o-llm-so-explica.md)).
- **Сомневаешься — блокируй.** Ошибка, тайм-аут или непонятная команда приводят к блокировке ([ADR-0004](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0004-falha-fechada-e-so-allow-ou-deny.md)).
- **Исключения — только человеком.** Агент никогда не разблокирует пакет.
- **Минимум ложных срабатываний — обязательное требование.** Каждое ложное срабатывание измеряется и превращается в тест.
- **Ноль бюрократии.** Установка плагина — единственный шаг ([ADR-0006](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/0006-zero-burocracia-plugin-e-o-unico-passo.md)).
- **Без телеметрии.** С вашей машины не уходит ничего, кроме запросов к registry и к OSV.
- **Без обещаний 100%.** README и сообщения говорят только о том, что было измерено.

## Известные ограничения

- В версии 0.1 видны только установки, запрошенные Claude Code. Установки из скриптов (`bash setup.sh`), из терминала или другими агентами проходят напрямую. Локальный прокси запланирован на будущее.
- Вредоносный код, который выполняется только при `import`, блокируется лишь если он уже есть в OSV или если пакет новый и почти не используется.
- Старый поддельный пакет с оригинальным именем может пройти.
- Lovable, Bolt и Replit устанавливают пакеты на своих серверах, вне досягаемости плагина.
- Процесс с полным доступом к машине может отключить vibe-dome.

[Модель угроз](https://github.com/Cosmess/vibe-dome/blob/main/docs/threat-model.md) подробно описывает каждый путь атаки, меры защиты и остаточный риск.

## Дорожная карта

| Этап | Содержание |
|---|---|
| 0 | Фундамент: монорепозиторий, CI, модель угроз, тестовые случаи |
| 1 | Ядро правил и CLI (`check`, `scan`) |
| 2 | Хук Claude Code и самозащита |
| 3 | Плагин и **версия 0.1** |
| Позже | pnpm, yarn, bun и poetry; Codex, Copilot и Cursor; локальный прокси; GitHub Action; публичный бенчмарк |

Подробности в [`ROADMAP.md`](https://github.com/Cosmess/vibe-dome/blob/main/ROADMAP.md).

## Документация

Документация проекта написана на португальском языке.

- [Спецификация](https://github.com/Cosmess/vibe-dome/blob/main/docs/SPEC.md)
- [Архитектура](https://github.com/Cosmess/vibe-dome/blob/main/docs/architecture.md)
- [Модель угроз](https://github.com/Cosmess/vibe-dome/blob/main/docs/threat-model.md)
- [Архитектурные решения (ADR)](https://github.com/Cosmess/vibe-dome/blob/main/docs/adr/README.md)
- [Прогресс](https://github.com/Cosmess/vibe-dome/blob/main/docs/progress.md)

## Участие

Прочитайте [`CONTRIBUTING.md`](https://github.com/Cosmess/vibe-dome/blob/main/CONTRIBUTING.md). Нашли поддельный пакет, который прошёл, или легитимный пакет, который был заблокирован? Откройте issue: каждый обход и каждое ложное срабатывание превращаются в тест. Об уязвимостях в самом vibe-dome сообщайте приватно, как описано в [`SECURITY.md`](https://github.com/Cosmess/vibe-dome/blob/main/SECURITY.md).

## Лицензия

[Apache-2.0](https://github.com/Cosmess/vibe-dome/blob/main/LICENSE). Copyright 2026 Cosme Sousa и участники проекта.
