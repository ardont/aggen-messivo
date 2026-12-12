# 🚀 OpenCode Multi-Session Swarm Quickstart & Architecture

Комплексная многозадачная система оркестрации распределённого ИИ-роя и удалённого вычислительного узла Debian 13.

---

## 1. Архитектура ИИ-моделей и узлов

Система объединяет физические вычисления на Linux и трёхслойную архитектуру нейросетей:

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                            OpenCode / Swarm Master                           │
│                 (/swarm, /swarm-mode, swarm_session.py)                      │
└───────┬───────────────────┬─────────────────────┬────────────────────┬───────┘
        │                   │                     │                    │
        ▼                   ▼                     ▼                    ▼
┌───────────────┐   ┌───────────────┐   ┌──────────────────┐   ┌───────────────┐
│Claude Code CLI│   │Task Gateway   │   │OmniRoute Router  │   │Debian 13 Linux│
│ (claude.cmd)  │   │   (:21476)    │   │     (:20128)     │   │(100.111.80.64)│
│               │   │               │   │                  │   │     :7777     │
│  Независимый  │   │Hydrogen / Neon│   │Combos:           │   │ 4 ядра, 7.7GB │
│  peer-review  │   │Высший аудит и │   │• swarm-coder     │   │ Лимит: max 4  │
│    аудитор    │   │  верификация  │   │• swarm-scout     │   │ слота суммарно│
│               │   │               │   │• swarm-heavy     │   │               │
└───────────────┘   └───────────────┘   └──────────────────┘   └───────────────┘
```

### Активные ИИ-модели:
1. **Claude Code CLI (`claude.cmd`)**:
   - Роль: независимый планировщик, критик и рецензент кода.
   - Подключение: нативный CLI на Windows, маршрутизируемый через OmniRoute (`ANTHROPIC_BASE_URL="http://127.0.0.1:20128"`, модель `swarm-coder`).
2. **Hydrogen / Neon (`:21476`)**:
   - Роль: высшая инстанция приёмки и верификации архитектурных решений.
   - Подключение: локальный шлюз `GeminiTaskGateway` с Bearer-авторизацией (`gateway.key`) в режиме `gemini-web-carbon-task` (Everyday help 4 Hydrogen / Neon).
3. **Роевые комбо OmniRoute (`:20128`)**:
   - **`swarm-coder`**: флагманский кодер на базе `gemini-3.8-flash-high` с 10 000 токенов глубокого рассуждения (Thinking 10k).
   - **`swarm-scout`**: высокоскоростной разведчик (`gemini-3.5-flash-lite`, отклик ~0.8с).
   - **`swarm-heavy`**: тяжёлая аналитика с каскадным фолбэком (Hydrogen/Neon $\to$ Gemini 3.8 Thinking $\to$ Gemini 3.5 Lite).
4. **Удалённый сервер Debian 13 (`100.111.80.64:7777`)**:
   - Физический Linux 6.12 amd64, 4 ядра, 7.7 ГБ памяти.
   - **Аппаратный лимит**: не более 4 одновременных задач суммарно по всем сессиям через атомарный менеджер `debian_slots.json`.

---

## 2. Центр управления сессиями (`swarm_session.py`)

Расположен в `control-center\swarm_session.py`.

### 2.1. Экспресс-проверка готовности стека (`ensure`)
Проверяет все 5 узлов и Claude Code CLI параллельно за **< 100 мс** (норматив < 300 мс):
```cmd
python control-center\swarm_session.py ensure
```
Флаг `--json` возвращает структурированный JSON для программного вызова.

### 2.2. Инициализация изолированной сессии (`init`)
Создаёт отдельную папку сессии `control-center\private\sessions\<id>\` с собственным `state.json`, `journal.jsonl` и каталогом `artifacts\`:
```cmd
python control-center\swarm_session.py init --id feature-auth --project "C:\path\to\project"
```

### 2.3. Отправка задачи исполнителю (`dispatch`)
```cmd
python control-center\swarm_session.py dispatch --session <id> --role <role> --prompt "<prompt>"
```
Доступные роли:
- **`scout`** — быстрый поиск и архитектурная справка (OmniRoute `swarm-scout`).
- **`coder`** — синтез кода и тестов (Gemini 3.8 Thinking 10k).
- **`claude`** — независимый анализ через `claude.cmd`.
- **`hydrogen`** (или `neon`) — аудит высшей категории через Gateway `:21476`.
- **`debian`** — выполнение bash-команд / тестов на Linux (с контролем 4 слотов).
- **`pipeline`** — **полный сквозной цикл**: Claude Code планирует $\to$ Swarm Coder пишет код $\to$ Debian запускает на Linux $\to$ Hydrogen проводит финальный аудит $\to$ отчёт пишется в артефакты.

### 2.4. Просмотр статуса (`status`)
```cmd
# Все сессии и счётчик слотов Debian (0..4)
python control-center\swarm_session.py status

# Детали конкретной сессии
python control-center\swarm_session.py status --session feature-auth
```

### 2.5. Остановка сессии (`stop`)
Освобождает слоты Debian и переводит сессию в статус `stopped`:
```cmd
python control-center\swarm_session.py stop --session feature-auth
```

---

## 3. Глобальные OpenCode Слэш-Команды

Команды зарегистрированы в `%USERPROFILE%\.config\opencode\commands\`:

| Команда | Описание |
|---|---|
| `/swarm <prompt>` | Одноразовый запуск консенсусного конвейера роя под задачу. |
| `/swarm-mode on` | Активация постоянного режима роя (каждый шаг согласуется с Claude, Swarm Coder, Debian и Hydrogen). |
| `/swarm-mode off` | Деактивация режима роя и возврат в стандартный локальный диалог. |
| `/вой` / `/sworm` | Русскоязычный алиас и защита от опечаток. |

---

## 4. Веб-Дашборд Роя (`http://localhost:8501`)

Дашборд полностью автономен и доступен по адресу `http://localhost:8501`:
- **Узлы роя**: живая телеметрия Debian 13, OmniRoute (177 моделей), Gateway Hydrogen/Neon, Windows Bridge.
- **Индикатор слотов Debian 13**: 4 визуальных блока `[Слот 1..4: Свободен / Занят]`.
- **ИИ-инструменты**: статус Claude Code CLI, Hydrogen/Neon, связок OmniRoute.
- **Менеджер сессий**: переключение между сессиями из `private\sessions\`, просмотр артефактов `.md` и ручной диспатч задач.
- **Сквозной журнал**: фильтрация событий `swarm_journal.jsonl` в реальном времени.

Запуск в фоновом режиме:
```cmd
start_swarm.bat
```
