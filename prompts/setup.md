# Быстрый setup Codex Orchestrator

Выполни настройку, а не только напиши инструкции. Репозиторий https://github.com/ardont/aggen-messivo , ветка work/codex-orchestrator. Существующую рабочую копию не сбрасывай. Если нужно, клонируй в отдельную папку. Прочитай README.md этой ветки.

1. Проверь node >=22, Python >=3.11, npm и локальный Codex; не переустанавливай рабочие приложения.
2. Выполни python3 scripts/setup_codex.py --apply (Windows py -3). При конфликте старого aggen_bridge не удаляй конфиг: сделай backup, сравни только этот раздел, затем обнови только его до пути нового server.mjs, --env-file и tool_timeout_sec=210. Не меняй остальные MCP/model/approval настройки. Убедись, что роли aggen_data, aggen_ml, aggen_release, aggen_audit установлены.
3. Проверь offline тесты и stdio handshake. Покажи владельцу путь private env файла. Владелец сам вводит новый ключ OmniRoute; не читай/печатай/логируй ключ. Используй HTTPS или localhost SSH-туннель, публичный HTTP запрещён. Помоги настроить туннель на уже доверенном сервере, не отключай host-key/TLS проверку. Не угадывай SSH-логин.
4. После того как владелец заполнит env, проверь scout и review через probe.mjs, затем codex mcp list. Перезапусти клиент только по согласованию, открой новый локальный диалог; вызови swarm_status. При 429/404/401 не повторяй циклом. Если внешние модели не доступны, Codex продолжает работу локально.
5. Не включай старый unrestricted remote MCP. Worker опционален, отдельный non-root, проверенный host key и checkout SHA. Не нужен для старта. Не запускай сложную инфраструктуру. Graphify code-only опционально, если уже есть, иначе rg.
6. Проверь нативный subagent: запусти одного aggen_audit с read-only заданием найти README и вернуть два предложения, дождись результата. Не изменяй проект. Если custom role не видна, проверь локальную версию, путь CODEX_HOME/agents, перезапуск, либо используй built-in explorer.
7. Подтверди отдельно local setup / MCP / Flash / Hydrogen / worker / native agents, что реально проверено. Не выдавай offline smoke за live API.

После установки открой проект хакатона и используй prompts/stage7.md. При необходимости остановись только на ручном вводе нового ключа или реальной ошибке, не требуй настройку worker для обычной работы.