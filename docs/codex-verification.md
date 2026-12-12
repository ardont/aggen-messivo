# Проверка Codex-first bridge

Проверено в локальном контейнере Node v22.16.0 / Python 3.13.5. Хеши git blob совпали с опубликованными файлами:
- core.mjs: 1ad88d85268383653ef6433ad1decfdf89c9038a.
- core.test.mjs: 7be7be53bf58b165c6648f0f910a6c9124f397e5.
- install_config.py: 372c011c643fc6c3f2e761744e75503d35a21b74.

`node --test core.test.mjs`: 5/5 PASS. Проверены запрет public plaintext, secret heuristic, approval/cache/budget, HTTP429 no retry, allowlisted pinned jobs. Upstream mocked, no actual credentials or endpoint calls.

Installer tested using isolated temporary config, mock server file and empty env template: dry run did not mutate, apply preserved previous model/old MCP, appended correct 210-second timeout, created 0600 env and one backup, repeat did not change config. PASS.

Not yet verified in this environment: npm ci (GitHub DNS resolution unavailable, MCP SDK not installed), actual stdio handshake via newly added smoke.mjs, one-command setup end-to-end, local Codex native role discovery/spawn, live OmniRoute, SSH worker, optional OpenCode example. The local laptop installer must execute handshake before configuring. Live checks run only after user supplies rotated key and secure URL. Main was not modified; use branch work/codex-orchestrator or reviewed PR. Legacy remote MCP is disabled by default; do not activate for standard setup.
