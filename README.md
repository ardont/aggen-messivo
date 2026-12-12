# Aggen Messivo

Рабочее "агентное месиво" для OpenCode: набор конфигов, MCP-серверов и скриптов, чтобы запускать агентов в двух режимах — **только локально** или **локально + удалённые воркеры** — и оркестрировать их более умной моделью.

> Название репозитория: `aggen-messivo` (agent + messivo). Цель проекта — не идеальная абстракция, а практичная среда, где агенты реально помогают делать задачи.

## Что внутри

- **OpenCode-конфиг** (`opencode.example.jsonc`) — роли агентов, модели, MCP-подключения.
- **Роли для оркестрации**: `architect` / `swarm_master` (планирует и делегирует), `coder` (пишет код), `reviewer` (проверяет), `explorer` (быстро ищет контекст).
- **Remote Swarm MCP** (`remote-swarm-mcp/`) — MCP-сервер для запуска команд/кода на удалённом Linux-воркере (режим с воркерами).
- **Control Center / Dashboard / scripts** — вспомогательные инструменты для swarm-сессий, мониторинга и экспериментов.

## 2 режима работы

### Режим 1 — Local only (только локально)

Подходит, когда хотите просто подключить модели и работать агентами в OpenCode без удалённых машин.

Что включено:
- OpenAI-compatible провайдер (например OmniRoute) для моделей.
- Локальные роли агентов (`architect`, `coder`, `reviewer`, `explorer`, `swarm_master`).
- Локальные инструменты OpenCode.

Что выключено:
- `remote_swarm` MCP (удалённые воркеры).

### Режим 2 — Local + Workers (локально + воркеры)

Подходит, когда оркестратор раздаёт задачи на удалённый Linux-узел (сборки, тесты, параллельные прогоны, тяжёлые команды).

Что добавляется:
- `remote-swarm-mcp` (MCP-сервер) + HTTP-демон воркера на удалённой машине.
- Инструменты `remote_stats`, `remote_exec`, `remote_run_code`, `remote_spawn_agents` и т.д.

## Быстрый старт

### 1) Требования

- Windows / Linux / macOS (основные скрипты рассчитаны на Windows, но MCP/конфиг кроссплатформенные)
- Node.js 18+
- OpenCode
- Доступ к OpenAI-compatible API (OmniRoute / локальный шлюз / другой провайдер)

### 2) Установка зависимостей

```bash
npm install
```

### 3) Настройка конфига (без секретов в git)

1. Скопируйте пример:
   - `opencode.example.jsonc` -> `opencode.local.jsonc` (локальный, игнорируется git)
2. Впишите свои значения:
   - `baseURL`
   - `apiKey`
   - нужные модели
3. Используйте `opencode.local.jsonc` как локальный конфиг (или перенесите значения в свой личный OpenCode config).

> Важно: **не коммитьте реальные API-ключи**. В репозитории только шаблоны.

## Подключение моделей через OmniRoute (OpenAI-compatible)

Шаблон для `opencode.example.jsonc` уже подготовлен. Пример настроек (плейсхолдеры):

```jsonc
"providers": {
  "omniroute": {
    "name": "OmniRoute Gateway (OpenAI-compatible)",
    "package": "@opencode/ai/providers/openai-compatible",
    "settings": {
      "baseURL": "http://YOUR_OMNIROUTE_HOST:20128/v1",
      "apiKey": "YOUR_OMNIROUTE_API_KEY"
    }
  }
}
```

### Рекомендуемые модели (проверенный пример)

Для Antigravity/OmniRoute обычно удобно начинать с:

- `antigravity/gemini-4-hydrogen-sonar` — основной/умный (reasoning)
- `antigravity/gemini-3-flash` — быстрый
- `antigravity/gemini-3.5-flash-lite` — очень быстрый/дешёвый

Также могут быть доступны (зависит от вашего инстанса/подписки): DeepSeek (`deepseek-web/*`), Claude-модели через Antigravity, combo-модели (`auto/*`).

### Проверка подключения (curl)

Список моделей:

```bash
curl http://YOUR_OMNIROUTE_HOST:20128/v1/models \
  -H "Authorization: Bearer YOUR_OMNIROUTE_API_KEY"
```

Тестовый чат-запрос:

```bash
curl http://YOUR_OMNIROUTE_HOST:20128/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_OMNIROUTE_API_KEY" \
  -d '{
    "model": "antigravity/gemini-4-hydrogen-sonar",
    "messages": [{"role":"user","content":"Ответь одним словом: OK"}],
    "max_tokens": 256
  }'
```

Примечание: для reasoning-моделей не ставьте слишком маленький `max_tokens` (часть токенов уходит на внутреннее рассуждение).

## Оркестрация агентов (как это задумано)

Идея простая: **умная модель = оркестратор**, быстрые/дешёвые = разведка и рутина.

Рекомендуемый паттерн:

1. **`architect` / `swarm_master`** (умная модель)
   - разбивает задачу на подзадачи
   - задаёт границы/контракты
   - решает, что делать локально, а что отдать воркерам
2. **`explorer`** (быстрая модель)
   - быстро ищет файлы/контекст/примеры
3. **`coder`** (сильная coding-модель)
   - реализует изменения и тесты
4. **`reviewer`** (строгая модель)
   - проверяет дифф, риски, регрессии

В `opencode.example.jsonc` роли уже настроены под этот стиль. Под ваш провайдер можно поменять модели на более сильные/дешёвые.

## Режим 2: подключение воркеров (Remote Swarm MCP)

`remote-swarm-mcp` даёт OpenCode инструменты для удалённого Linux-воркера через HTTP-демон.

### Что настраивается

Переменные окружения:

- `REMOTE_AGENT_URL` — URL демона воркера (например `http://100.x.y.z:7777`)
- `REMOTE_SSH_HOST` — (опционально) SSH fallback, например `user@100.x.y.z`

### Пример MCP-конфига

См. `.mcp.example.json`:

```json
{
  "mcpServers": {
    "remote_swarm": {
      "command": "node",
      "args": ["./remote-swarm-mcp/index.js"],
      "env": {
        "REMOTE_AGENT_URL": "http://YOUR_WORKER_HOST:7777",
        "REMOTE_SSH_HOST": "user@YOUR_WORKER_HOST"
      }
    }
  }
}
```

### Проверка воркера вручную (PowerShell)

```powershell
$env:REMOTE_AGENT_URL = "http://YOUR_WORKER_HOST:7777"
./remote-agent.ps1 -Stats
./remote-agent.ps1 -Command "uname -a && uptime"
```

## Запуск локального swarm-стека (опционально)

Для Windows есть быстрый запуск:

```bat
start_swarm.bat
```

Скрипт пытается поднять локальный стек (control-center / dashboard) и проверить сессии. Если вы используете только OpenCode + модели (режим 1), этот шаг не обязателен.

## Структура репозитория (кратко)

```text
.
├── README.md                      # Главная документация
├── opencode.example.jsonc         # Безопасный шаблон конфига OpenCode (без секретов)
├── .mcp.example.json              # Пример MCP-конфига для режима с воркерами
├── remote-swarm-mcp/              # MCP-сервер для удалённых воркеров
├── remote-agent.ps1               # Ручная проверка/запуск команд на воркере
├── control-center/                # Логика swarm-сессий/оркестрации (локальный стек)
├── swarm-dashboard/               # Дашборд мониторинга
├── scripts/                       # Вспомогательные скрипты/эксперименты
├── docs/                          # Архитектурные заметки
└── start_swarm.bat                # Быстрый запуск локального стека (Windows)
```

## Безопасность

- Не публикуйте `apiKey`, токены, приватные IP/хосты, если это чувствительно для вашей инфраструктуры.
- Используйте `*.local.*` / `.env` / локальные конфиги (они уже добавлены в `.gitignore`).
- Если ключ случайно утёк — перевыпустите/отзовите его в панели провайдера.

## Статус

Это практическая рабочая среда (messivo), которая эволюционирует. README фиксирует базовую, воспроизводимую схему: **2 режима + оркестрация ролями + подключение моделей через OpenAI-compatible шлюз**.
