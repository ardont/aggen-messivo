# Архитектурная карта Job-Radar v2: Поток данных и взаимодействие слоев

## 1. Обзор графа знаний (Graphify Reconnaissance)
- **Узлов в графе:** 817
- **Связей (Edges):** 1756
- **Сообществ (Communities):** 44
- **Ключевые God-узлы:**
  1. `BotService` (internal/master/telegram/bot.go) — 26 связей
  2. `main()` — 20 связей
  3. `WorkerPool` (internal/worker/pool/pool.go) — 19 связей
  4. `WorkerTaskRepo` (internal/worker/storage/task_repo.go) — 19 связей
  5. `verifier()` — 18 связей

---

## 2. Сквозной поток данных: JS -> Python -> Go

```
[ HH.ru DOM Pages ]
       │
       ▼
┌────────────────────────────────────────────────────────┐
│ 1. JS Слой: browser-sidecar (Node.js / DOMScenarios)   │
│ - dom-scenarios.js: разбор карточек вакансий           │
│ - Селекторы с каскадными fallback-паттернами          │
│ - Строгий контракт: ошибка SELECTOR_NOT_FOUND          │
│ - HTTP API: /api/v1/browser/vacancies/scan             │
└───────────────────────┬────────────────────────────────┘
                        │ HTTP JSON Payload
                        ▼
┌────────────────────────────────────────────────────────┐
│ 2. Python Слой: opt/job-radar (Scoring & Formatting)  │
│ - scoring_engine.py: score_vacancy & format_salary     │
│ - profile="sales": Профиль Александра Миляева (РОП/CCO)│
│ - profile="it": job_filter_it для IT/Backend ролей    │
│ - Валидация диапазонов вилок, отсечение нерелеванта    │
└───────────────────────┬────────────────────────────────┘
                        │ Структурированные оценки и рекомендации
                        ▼
┌────────────────────────────────────────────────────────┐
│ 3. Go Слой: Core Worker & Master                       │
│ - WorkerPool (pool.go): управление воркерами и лизами  │
│ - Executor (executor.go): вызовы Sidecar + Backoff 429 │
│ - Client (client.go): типизированный ErrRateLimited    │
│ - WorkerTaskRepo (task_repo.go): аренда аккаунтов, WAL │
│ - BotService (bot.go): доставка кандидату в Telegram   │
└────────────────────────────────────────────────────────┘
```

---

## 3. Точки устойчивости (Resilience Guarantees)
1. **Sidecar DOM:** Любое изменение верстки HH.ru диагностируется мгновенно благодаря отсутствию тихих пустых результатов (`SELECTOR_NOT_FOUND`).
2. **Backoff при 429:** Go `Executor` при получении `ErrRateLimited` использует экспоненциальный бэкофф с джиттером и прерыванием по `ctx.Done()`, сохраняя целостность лизинга в `WorkerTaskRepo`.
3. **Изоляция профилей:** `scoring_engine.py` строго разделяет скоринг для продажников и IT-специалистов через явный параметр `profile`.
