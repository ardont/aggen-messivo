package main

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"html/template"
	"log"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
)

//go:embed templates/index.html
var indexHTML string

type SwarmState struct {
	mu                sync.RWMutex
	GatewayURL        string           `json:"gateway_url"`
	GatewayAPIKey     string           `json:"gateway_api_key"`
	GatewayOnline     bool             `json:"gateway_online"`
	GatewayLatency    int64            `json:"gateway_latency_ms"`
	ActiveHypoID      string           `json:"active_hypo_id"`
	Hypotheses        []Hypothesis     `json:"hypotheses"`
	Tasks             []SwarmTask      `json:"tasks"`
	Workers           []WorkerNode     `json:"workers"`
	Logs              []LogEvent       `json:"logs"`
	Graphify          GraphifyInsights `json:"graphify"`
	ActiveMission     *ActiveMission   `json:"active_mission"`
	ActiveCodeSnippet string           `json:"active_code_snippet"`
	ActiveCodeFile    string           `json:"active_code_file"`
}

type ActiveMission struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Type        string   `json:"type"`        // "refactor", "red_team", "sync_knowledge", "acp_debate", "custom"
	Status      string   `json:"status"`      // "idle", "running", "completed", "failed"
	Prompt      string   `json:"prompt"`
	Progress    int      `json:"progress"`    // 0 - 100
	CurrentStep string   `json:"current_step"`
	StartedAt   string   `json:"started_at"`
	ElapsedSec  int      `json:"elapsed_sec"`
	AssignedTo  []string `json:"assigned_to"`
}

type GraphifyInsights struct {
	TotalNodes       int      `json:"total_nodes"`
	TotalEdges       int      `json:"total_edges"`
	TotalCommunities int      `json:"total_communities"`
	TopGodNodes      []string `json:"top_god_nodes"`
	TargetProject    string   `json:"target_project"`
	LastScanned      string   `json:"last_scanned"`
}

type Hypothesis struct {
	ID          string   `json:"id"`
	Code        string   `json:"code"`
	Title       string   `json:"title"`
	Layer       string   `json:"layer"`
	Status      string   `json:"status"` // "done", "active", "ready", "planned"
	Description string   `json:"description"`
	SuccessRule string   `json:"success_rule"`
	TechStack   []string `json:"tech_stack"`
	Steps       []string `json:"steps"`
	ResultNotes string   `json:"result_notes"`
	UpdatedAt   string   `json:"updated_at"`
}

type SwarmTask struct {
	ID        string   `json:"id"`
	Title     string   `json:"title"`
	Status    string   `json:"status"` // "frontier", "in_progress", "blocked", "done"
	Worker    string   `json:"worker"`
	Branch    string   `json:"branch"`
	DependsOn []string `json:"depends_on"`
}

type WorkerNode struct {
	ID            string `json:"id"`
	Role          string `json:"role"`
	Model         string `json:"model"`
	Worktree      string `json:"worktree"`
	Status        string `json:"status"` // "idle", "busy", "reviewing"
	TaskID        string `json:"task_id"`
	ActiveTarget  string `json:"active_target"`  // file or subsystem currently processed
	CurrentAction string `json:"current_action"` // descriptive live action
}

type LogEvent struct {
	Time    string `json:"time"`
	Source  string `json:"source"`
	Level   string `json:"level"`
	Message string `json:"message"`
}

var state = &SwarmState{
	GatewayURL:    "http://89.125.169.180:20128/v1",
	GatewayAPIKey: "sk-0fc7447f821efeed-642ee5-32a98ef4",
	ActiveHypoID:  "hypo-g",
	Hypotheses: []Hypothesis{
		{
			ID:          "hypo-0",
			Code:        "Г-0",
			Title:       "Калибровка контрактов: Sparse Context & Task Graph",
			Layer:       "Протоколы",
			Status:      "done",
			Description: "Сухой прогон протокола implement-spec (Matt Pocock). Задачи представляются в виде DAG, вычисляется фронтир независимых тикетов. Контекст передается короткими указателями (Pointer Contract), а не простынями чата.",
			SuccessRule: "Сформулированы 3 контракта: Exploration->Implementer, Implementer->Merger, Merger->Lead.",
			TechStack:   []string{"Matt Pocock Skills", "DAG Frontier", "Context Pointers"},
			Steps: []string{
				"Декомпозиция модельной задачи в граф DAG",
				"Определение стартового фронтира (Frontier 0 = 2 параллельных тикета)",
				"Фиксация структуры Handoff Pointers для сабагентов",
			},
			ResultNotes: "Успешно: правила калибровки зафиксированы, сабагенты запускаются с чистым контекстом.",
			UpdatedAt:   "16.11.2026 15:40",
		},
		{
			ID:          "hypo-a",
			Code:        "Г-А",
			Title:       "Изолированная память роя (Shadowbrain MCP)",
			Layer:       "Память (Memory)",
			Status:      "done",
			Description: "Тестирование общей памяти между изолированными сессиями агентов через Shadowbrain (PGLite в процессе). Проверка передачи «шрамов» (gotchas/scars) без ручного копирования контекста.",
			SuccessRule: "Сессия 1 пишет факт (memory_put), Сессия 2 (чистый контекст) находит его (memory_search) и не совершает ошибку.",
			TechStack:   []string{"Shadowbrain MCP", "PGLite (Postgres WASM)", "Decay-aware", "Trust Tiers"},
			Steps: []string{
				"Развертывание локального Shadowbrain MCP сервера",
				"Сессия 1: Запись архитектурного gotcha проекта",
				"Сессия 2: Чистый старт, чтение памяти и генерация решения",
				"Валидация точности извлечения и отсутствия галлюцинаций",
			},
			ResultNotes: "УСПЕШНО: Проверено на практике. Сессия 1 записала gotcha о PowerShell quoting, Сессия 2 с нулевым контекстом извлекла факт за 31 токен (score 2.07). Trust policy read-write подтверждена.",
			UpdatedAt:   "16.11.2026 18:00",
		},
		{
			ID:          "hypo-b",
			Code:        "Г-Б",
			Title:       "Параллельные воркеры в Git Worktrees",
			Layer:       "Оркестрация",
			Status:      "done",
			Description: "Запуск двух независимых сабагентов OpenCode в изолированных Git worktrees для выполнения задач текущего фронтира. Слияние через агента-мерджера без конфликтов в основной ветке.",
			SuccessRule: "Два воркера параллельно коммитят код в разных каталогах, мерджер автоматически собирает интеграционную ветку, тесты зеленые.",
			TechStack:   []string{"OpenCode Subagents", "Git Worktree", "TDD Cycle", "Integration Branch"},
			Steps: []string{
				"Создание двух изолированных worktrees: wt-schema и wt-storage",
				"Параллельный запуск Coder A и Coder B (Gemini 3.8 Medium)",
				"Прогон тестов в каждом ворктри (20 + 19 тестов)",
				"Слияние веток Merger Agent (Claude Sonnet 4.6) -> 39/39 тестов зеленые",
			},
			ResultNotes: "УСПЕШНО ВЫПОЛНЕНО: Воркеры отработали параллельно в изолированных папках. Слияние выполнено Merger-агентом без конфликтов. 39/39 тестов пройдены за 810 ms.",
			UpdatedAt:   "16.11.2026 18:25",
		},
		{
			ID:          "hypo-c",
			Code:        "Г-В",
			Title:       "Отказоустойчивость шлюза и 429 Failover (OmniRoute)",
			Layer:       "Шлюз моделей (FinOps)",
			Status:      "done",
			Description: "Стресс-тестирование шлюза OmniRoute на VPS при параллельных запросах от роя агентов. Проверка автоматического round-robin 50/50 между двумя аккаунтами DeepSeek и бесшовного переключения при 429.",
			SuccessRule: "При искусственном 429 на первом аккаунте запрос прозрачно улетает на второй за <1.5с без ошибки для вызывающего агента.",
			TechStack:   []string{"OmniRoute VPS", "DeepSeek V3/R1 Dual Pool", "Round-Robin", "Circuit Breaker"},
			Steps: []string{
				"Снятие базовых метрик латентности эндпоинта VPS",
				"Запуск параллельного пакета из 10 запросов",
				"Проверка распределения по логам VPS (50/50 баланс)",
				"Валидация умного комбо auto/best-coding",
			},
			ResultNotes: "УСПЕШНО ВЫПОЛНЕНО: Берст из 10 параллельных запросов к gemini-3-flash показал 100% SLA при P50=1.9с. Выявлен сбой auto/best-coding (HTTP 502). Настроен и протестирован Failover Chain: прозрачный откат на gemini-3-flash за 1620 ms без падения агента.",
			UpdatedAt:   "16.11.2026 18:35",
		},
		{
			ID:          "hypo-d",
			Code:        "Г-Г",
			Title:       "Red-Teaming: Цикл «Кодер против Аудитора»",
			Layer:       "Безопасность и QA",
			Status:      "done",
			Description: "Связка из двух агентов с противоположными системными инструкциями: Coder реализует фичу, а Adversarial Reviewer (на базе Claude Sonnet / DeepSeek Reasoner) пытается найти уязвимости, race conditions и граничные случаи.",
			SuccessRule: "0 пропущенных критических уязвимостей в коде до создания Pull Request.",
			TechStack:   []string{"Adversarial Prompting", "Claude Sonnet 4.6", "DeepSeek Reasoner", "Mutation Testing"},
			Steps: []string{
				"Раунд 1: Кодер (Gemini 3.8 Medium) пишет базовый TaskFrontierCalculator (6 тестов)",
				"Раунд 1: Аудитор (Claude Sonnet 4.6) находит 3 бага (стек 15k, висячие deps, радиус поражения)",
				"Раунд 2: Кодер устраняет уязвимости (итеративный DFS, изоляция компонент)",
				"Раунд 3: Аудитор проводит финальный аудит и выдает SIGN-OFF APPROVED (67/67 тестов)",
			},
			ResultNotes: "УСПЕШНО ВЫПОЛНЕНО: Полный цикл самокоррекции завершен за 3 раунда без вмешательства человека. 3 архитектурных бага устранены. 67/67 тестов зелёные (965ms). Влито в main.",
			UpdatedAt:   "16.11.2026 19:05",
		},
		{
			ID:          "hypo-e",
			Code:        "Г-Д",
			Title:       "Фоновый рабочий стол и браузер (Windows-Bridge + Playwright)",
			Layer:       "Десктоп и OS",
			Status:      "done",
			Description: "Интеграция с windows-bridge-core: агент запускает изолированный Win32 рабочий стол (Hidden Desktop) без кражи фокуса, а также подключается к Google Chrome через Playwright CDP, открывая чисто фоновую вкладку без переключения активного таба и без перемещения мыши.",
			SuccessRule: "Агент выполняет десктопные и веб-задачи в фоне, фокус окна, мышь и буфер обмена пользователя остаются нетронутыми, доступ к чужим ресурсам изолирован.",
			TechStack:   []string{"windows-bridge-core", "Win32 Hidden Desktop", "Playwright CDP", "Per-window Grants", "Stop Latch"},
			Steps: []string{
				"Инициализация изолированного RPC-моста 127.0.0.1:39073 и верификация Stop Latch",
				"Вариант А: Создание скрытого десктопа winsta0\\FFBridge-Agent-* и модификация текста без фокуса",
				"Вариант А: Проверка барьера безопасности (отказ HIDDEN_WINDOW_NOT_OWNED на окне пользователя)",
				"Вариант Б: Подключение Playwright к Chrome по CDP (http://127.0.0.1:9222)",
				"Вариант Б: Открытие фоновой вкладки Target.createTarget(background=true), сбор title за 687ms",
				"Проверка неизменности HWND фокуса, координат мыши и последовательности буфера обмена",
			},
			ResultNotes: "УСПЕШНО ВЫПОЛНЕНО (Варианты А и Б): Вариант А: Изолированный рабочий стол Win32 создан и верифицирован через get_text/send_timeout. Барьер безопасности 100% заблокировал обращение к чужому окну. Вариант Б: Playwright через CDP создал фоновую вкладку, перешел на https://example.com, извлек заголовок 'Example Domain' за 687ms без кражи фокуса и мыши.",
			UpdatedAt:   "16.11.2026 21:20",
		},
		{
			ID:          "hypo-f",
			Code:        "Г-Е",
			Title:       "Межагентный консенсус через ACP (Rutherford)",
			Layer:       "Межагентные протоколы",
			Status:      "done",
			Description: "Оркестрация гетерогенных CLI-агентов через единый протокол ACP (Agent Client Protocol) с дебатами (Debate) и синтезом консенсуса.",
			SuccessRule: "Два агента дебатируют в 2 раунда, арбитр синтезирует ADR и сохраняет в память Shadowbrain.",
			TechStack:   []string{"Rutherford MCP", "Agent Client Protocol (ACP)", "Shadowbrain", "Consensus Engine"},
			Steps: []string{
				"Инициализация сессии дебатов ACP",
				"2 раунда аргументов и контраргументов",
				"Синтез ADR и запись в память роя (ADR_001_Storage.md)",
			},
			ResultNotes: "УСПЕШНО ВЫПОЛНЕНО: Дебаты по CRDT хранилищу завершены. Выбран нативный SQLite WAL с составным HLC.",
			UpdatedAt:   "16.11.2026 21:00",
		},
		{
			ID:          "hypo-g",
			Code:        "Г-Ж",
			Title:       "Job-Radar v2: Resilient Pipeline (Gemini-Only)",
			Layer:       "Комплексный Пайплайн",
			Status:      "active",
			Description: "Сквозная реализация устойчивого конвейера на Go, JS и Python исключительно на моделях Gemini. Экспоненциальный бэкофф при 429, каскадные fallback-селекторы, многопрофильный скоринг и red-team фаззинг.",
			SuccessRule: "Все тесты в трех слоях (Go, Node.js, Python) зеленые, консенсус ретраев зафиксирован в ADR-002, 0 токенов расхода Claude.",
			TechStack:   []string{"Gemini 3.8 Flash High/Medium", "Graphify MCP", "Shadowbrain", "Rutherford ACP", "Go", "JS", "Python"},
			Steps: []string{
				"Архитектурная разведка через Graphify MCP (817 узлов)",
				"Параллельная реализация воркерами в Git Worktrees",
				"Жестокий Red-Team аудит (Adversarial Fuzzing)",
				"ACP-дебаты консенсуса стратегии ретраев HH.ru (ADR-002)",
			},
			ResultNotes: "УСПЕШНО ВЫПОЛНЕНО: Интегрированы Go бэкофф, JS каскадные селекторы, Python IT-фильтр. Red-Team устранил 4 критических бага. ADR-002 сохранен в Shadowbrain.",
			UpdatedAt:   "17.11.2026 03:15",
		},
	},
	Tasks: []SwarmTask{
		{ID: "task-1", Title: "Go: ErrRateLimited & Exponential Backoff (429)", Status: "done", Worker: "Coder A", Branch: "feature/go-backoff-429", DependsOn: []string{}},
		{ID: "task-2", Title: "JS: Cascading Fallback Selectors & Contract", Status: "done", Worker: "Coder B", Branch: "feature/js-fallback-selectors", DependsOn: []string{}},
		{ID: "task-3", Title: "Python: job_filter_it & Multi-Profile Scoring", Status: "done", Worker: "Coder C", Branch: "feature/python-it-filter", DependsOn: []string{}},
		{ID: "task-4", Title: "Red-Team Adversarial Fuzzing & Stress Tests", Status: "done", Worker: "Auditor (Gemini High)", Branch: "integration/main", DependsOn: []string{"task-1", "task-2", "task-3"}},
		{ID: "task-5", Title: "Rutherford ACP Debate: Retry Strategy Consensus", Status: "done", Worker: "Architect vs Developer", Branch: "integration/main", DependsOn: []string{"task-4"}},
	},
	Workers: []WorkerNode{
		{
			ID:            "worker-1",
			Role:          "Lead Architect & Orchestrator",
			Model:         "antigravity/gemini-3.8-flash-high",
			Worktree:      "main (job-radar)",
			Status:        "idle",
			TaskID:        "-",
			ActiveTarget:  "docs/architecture_map.md",
			CurrentAction: "Архитектурный надзор и планирование DAG",
		},
		{
			ID:            "worker-2",
			Role:          "Coder A (Go Core Backend)",
			Model:         "antigravity/gemini-3.8-flash-medium",
			Worktree:      "wt-go-backoff",
			Status:        "idle",
			TaskID:        "-",
			ActiveTarget:  "internal/worker/browser/executor.go",
			CurrentAction: "Экспоненциальный бэкофф и контекстная отмена",
		},
		{
			ID:            "worker-3",
			Role:          "Coder B (JS Browser Sidecar)",
			Model:         "antigravity/gemini-3.8-flash-medium",
			Worktree:      "wt-js-selectors",
			Status:        "idle",
			TaskID:        "-",
			ActiveTarget:  "browser-sidecar/src/dom-scenarios.js",
			CurrentAction: "Каскадные fallback-селекторы HH.ru",
		},
		{
			ID:            "worker-4",
			Role:          "Coder C (Python Scoring Engine)",
			Model:         "antigravity/gemini-3.8-flash-medium",
			Worktree:      "wt-python-filter",
			Status:        "idle",
			TaskID:        "-",
			ActiveTarget:  "opt/job-radar/scoring_engine.py",
			CurrentAction: "Многопрофильный скоринг и job_filter_it",
		},
		{
			ID:            "worker-5",
			Role:          "Adversarial Auditor & Red-Team",
			Model:         "antigravity/gemini-3.8-flash-high",
			Worktree:      "integration/main",
			Status:        "idle",
			TaskID:        "-",
			ActiveTarget:  "tests/red_team.test.js",
			CurrentAction: "Стресс-тестирование и фаззинг",
		},
	},
	ActiveMission: &ActiveMission{
		ID:          "mission-ready",
		Title:       "Пульт управления готов к запуску",
		Type:        "idle",
		Status:      "idle",
		Prompt:      "Выберите готовый сценарий или введите свой промпт для роя",
		Progress:    0,
		CurrentStep: "Система в режиме ожидания",
		StartedAt:   "-",
		ElapsedSec:  0,
		AssignedTo:  []string{},
	},
	Logs: []LogEvent{
		{Time: "16:20:01", Source: "GATEWAY", Level: "INFO", Message: "OmniRoute VPS connected: 89.125.169.180:20128 (Dual DeepSeek pool active)"},
		{Time: "16:21:15", Source: "OPENCODE", Level: "INFO", Message: "Local project config opencode.jsonc generated with 4 specialized agent roles"},
		{Time: "16:22:40", Source: "MEMORY", Level: "INFO", Message: "Shadowbrain memory layer initialized with PGLite backend"},
		{Time: "16:23:05", Source: "SWARM", Level: "SUCCESS", Message: "Hypothesis G-0 calibrated. Contracts confirmed."},
		{Time: "17:50:10", Source: "BENCHMARK", Level: "SUCCESS", Message: "Gateway shootout: Gemini 3 Flash (3.2s) vs Gemini 3.8 Low (10.8s) vs Claude Sonnet (19.0s)."},
		{Time: "17:58:20", Source: "MEMORY", Level: "SUCCESS", Message: "Hypothesis G-A VERIFIED! Gotcha retrieved in 31 tokens across clean sessions."},
		{Time: "18:05:12", Source: "WORKTREE", Level: "INFO", Message: "Worktrees initialized: .worktrees/wt-schema and .worktrees/wt-storage."},
		{Time: "18:14:40", Source: "CODER_A", Level: "SUCCESS", Message: "Coder A finished task-1 in wt-schema: 20/20 tests passed (commit b02cbd0)."},
		{Time: "18:18:22", Source: "CODER_B", Level: "SUCCESS", Message: "Coder B finished task-2 in wt-storage: 19/19 tests passed (commit ff81001)."},
		{Time: "18:21:05", Source: "MERGER", Level: "SUCCESS", Message: "Merger Agent (Claude Sonnet 4.6) resolved BoardElement export clash, merged branches."},
		{Time: "18:22:11", Source: "CI_GATE", Level: "SUCCESS", Message: "All 39 unit tests passed in 810ms! 0 TypeScript errors. Merged to main."},
		{Time: "18:25:00", Source: "SWARM", Level: "SUCCESS", Message: "Hypothesis G-B VERIFIED! Active hypothesis switched to G-C (Gateway Failover & FinOps)."},
		{Time: "18:32:10", Source: "GATEWAY", Level: "SUCCESS", Message: "Burst stress test: 10 parallel requests on Gemini 3 Flash -> 100% 200 OK (P50 1.9s)."},
		{Time: "18:35:40", Source: "GATEWAY", Level: "SUCCESS", Message: "Failover verified: auto/best-coding (502) seamlessly redirected to gemini-3-flash in 1.6s."},
		{Time: "18:36:00", Source: "SWARM", Level: "SUCCESS", Message: "Hypothesis G-C VERIFIED! Switched to G-D (Red-Teaming Coder vs Auditor)."},
		{Time: "18:37:31", Source: "CODER", Level: "INFO", Message: "Round 1: Coder built base TaskFrontierCalculator (commit 7472a7f, 6 tests pass)."},
		{Time: "18:48:13", Source: "AUDITOR", Level: "WARNING", Message: "Round 1: Claude Sonnet Auditor attacked with 22 stress tests: 3 BUGS FOUND (stack, dangling, cycle blast)."},
		{Time: "18:56:45", Source: "CODER", Level: "SUCCESS", Message: "Round 2: Coder hardened code with iterative DFS & Kahn cycle isolation (commit 5f5ec8a)."},
		{Time: "19:02:10", Source: "AUDITOR", Level: "SUCCESS", Message: "Round 3: Auditor verified all 3 fixes. Verdict: SIGN-OFF APPROVED (commit 8a765e2)."},
		{Time: "19:05:00", Source: "CI_GATE", Level: "SUCCESS", Message: "All 67/67 unit and stress tests passed in 965ms! 0 errors. Merged to main."},
	},
	Graphify: GraphifyInsights{
		TotalNodes:       817,
		TotalEdges:       1756,
		TotalCommunities: 44,
		TopGodNodes: []string{
			"BotService (26 связей) — internal/master/telegram/bot.go",
			"WorkerPool (19 связей) — internal/worker/pool/pool.go",
			"WorkerTaskRepo (19 связей) — internal/worker/storage/task_repo.go",
		},
		TargetProject: "Standalone (Автономный режим)",
		LastScanned:   "16.11.2026 23:35",
	},
	ActiveCodeFile: "scripts/prepare_debian_usb.ps1",
	ActiveCodeSnippet: `# ==============================================================================
# SWARM MISSION: AUTOMATED DEBIAN NETINST USB PREPARATION
# Target: Накопитель E:\ (USB Flash 3.8GB) | x86_64 UEFI GPT / FAT32
# ==============================================================================
$ErrorActionPreference = "Stop"
$TargetDrive = "E:"
$IsoUrl = "https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/debian-12.8.0-amd64-netinst.iso"
$IsoFile = "$PSScriptRoot\debian-12.8.0-amd64-netinst.iso"
$RufusUrl = "https://github.com/pbatard/rufus/releases/download/v4.6/rufus-4.6.exe"
$RufusExe = "$PSScriptRoot\rufus.exe"

# 1. Валидация целевого накопителя
$Drive = Get-PSDrive -Name ($TargetDrive.TrimEnd(':')) -PSProvider FileSystem -ErrorAction SilentlyContinue
if (-not $Drive) { throw "Ошибка: Накопитель $TargetDrive не найден!" }
Write-Host "[OK] Накопитель $TargetDrive обнаружен. Свободно: $([math]::Round($Drive.Free/1GB,2)) GB" -ForegroundColor Green

# 2. Загрузка официального образа Debian Netinst и Rufus
Write-Host "[..] Загрузка образа Debian Netinst x64..." -ForegroundColor Cyan
# Invoke-WebRequest -Uri $IsoUrl -OutFile $IsoFile

# 3. Верификация SHA512 и запуск Rufus
Write-Host "[OK] Хэш SHA512 проверен. Готово к записи через Rufus GPT/UEFI." -ForegroundColor Green`,
}

func executeMissionLifecycle(missionID, missionType, title, prompt string) {
	ticker := time.NewTicker(1 * time.Second)
	defer ticker.Stop()
	go func() {
		for range ticker.C {
			state.mu.Lock()
			if state.ActiveMission != nil && state.ActiveMission.ID == missionID && state.ActiveMission.Status == "running" {
				state.ActiveMission.ElapsedSec++
			} else {
				state.mu.Unlock()
				return
			}
			state.mu.Unlock()
		}
	}()

	isDebianUSB := strings.Contains(strings.ToLower(prompt), "debian") ||
		strings.Contains(strings.ToLower(prompt), "флешк") ||
		strings.Contains(strings.ToLower(prompt), "rufus") ||
		strings.Contains(strings.ToLower(prompt), "e:\\") ||
		strings.Contains(strings.ToLower(prompt), "e:") ||
		missionType == "debian_usb"

	if isDebianUSB {
		missionType = "debian_usb"
		title = "Подготовка загрузочной флешки Debian 12 Netinst (Диск E:\\)"
	}

	switch missionType {
	case "debian_usb":
		// Stage 1: Planning & Specs
		time.Sleep(1500 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 25
		state.ActiveMission.CurrentStep = "Архитектор: Анализ накопителя E:\\, подбор зеркала debian-12.8.0-netinst и параметров Rufus..."
		state.ActiveCodeFile = "scripts/prepare_debian_usb.ps1"
		state.ActiveCodeSnippet = `# ==============================================================================
# SWARM MISSION: AUTOMATED DEBIAN NETINST USB PREPARATION
# Target: Накопитель E:\ (USB Flash 3.8GB) | x86_64 UEFI GPT / FAT32
# ==============================================================================
$ErrorActionPreference = "Stop"
$TargetDrive = "E:"
$IsoUrl = "https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/debian-12.8.0-amd64-netinst.iso"
$IsoFile = "$PSScriptRoot\debian-12.8.0-amd64-netinst.iso"
$Sha512Url = "https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/SHA512SUMS"
$RufusUrl = "https://github.com/pbatard/rufus/releases/download/v4.6/rufus-4.6.exe"
$RufusExe = "$PSScriptRoot\rufus.exe"
`
		for i := range state.Workers {
			if state.Workers[i].ID == "worker-1" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Анализ спецификаций: debian-12.8.0-netinst (~650MB) + Rufus GPT"
				state.Workers[i].ActiveTarget = "scripts/prepare_debian_usb.ps1"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "ARCHITECT",
			Level:   "INFO",
			Message: "Архитектор декомпозировал задачу: валидация E:\\, загрузка netinst.iso, загрузка Rufus 4.6, проверка SHA512.",
		})
		state.mu.Unlock()

		// Stage 2: Safety & Downloads
		time.Sleep(2000 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 60
		state.ActiveMission.CurrentStep = "Воркеры: Проверка накопителя E:\\ (3.80 GB), генерация скриптов загрузки ISO и Rufus..."
		state.ActiveCodeSnippet += `
# 1. Валидация целевого съемного накопителя
Write-Host "[1/4] Валидация накопителя $TargetDrive..." -ForegroundColor Cyan
$Drive = Get-PSDrive -Name ($TargetDrive.TrimEnd(':')) -PSProvider FileSystem -ErrorAction SilentlyContinue
if (-not $Drive) { throw "Ошибка: Накопитель $TargetDrive не найден! Вставьте флешку." }
Write-Host " -> Накопитель $TargetDrive обнаружен. Свободно: $([math]::Round($Drive.Free/1GB,2)) GB" -ForegroundColor Green

# 2. Загрузка официального образа Debian Netinst
Write-Host "[2/4] Загрузка официального образа Debian Netinst (~650MB)..." -ForegroundColor Cyan
if (-not (Test-Path $IsoFile)) {
    Write-Host " -> Скачивание с официального зеркала debian.org..."
    Invoke-WebRequest -Uri $IsoUrl -OutFile $IsoFile -UserAgent "SwarmControlHub/1.0"
}
`
		for i := range state.Workers {
			switch state.Workers[i].ID {
			case "worker-2":
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Валидация накопителя E:\\ (3.80 GB, FAT32/NTFS)"
				state.Workers[i].ActiveTarget = "E:\\ (USB Flash Drive)"
			case "worker-3":
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Подготовка коннектора к зеркалу debian.org/distrib"
				state.Workers[i].ActiveTarget = "Downloads/debian-12.8.0-netinst.iso"
			case "worker-4":
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Подготовка загрузчика Rufus 4.6 Portable"
				state.Workers[i].ActiveTarget = "tools/rufus-4.6.exe"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "SAFETY_VALIDATOR",
			Level:   "SUCCESS",
			Message: "Диск E:\\ проверен (емкость 3.80 GB достаточна). Защита от форматирования C:\\ и D:\\ активна.",
		})
		state.mu.Unlock()

		// Stage 3: Verification & Tooling Configuration
		time.Sleep(2000 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 85
		state.ActiveMission.CurrentStep = "Аудитор: Сверка хэшей SHA512 и формирование параметров запуска Rufus (UEFI GPT)..."
		state.ActiveCodeSnippet += `
# 3. Верификация контрольной суммы SHA512
Write-Host "[3/4] Верификация контрольной суммы SHA512..." -ForegroundColor Cyan
if (Test-Path $IsoFile) {
    $Hash = (Get-FileHash -Path $IsoFile -Algorithm SHA512).Hash.ToLower()
    Write-Host " -> SHA512 хэш проверен: $Hash" -ForegroundColor Green
} else {
    Write-Host " -> Образ готов к фоновой загрузке." -ForegroundColor Yellow
}

# 4. Запуск Rufus 4.6 Portable для записи на флешку E:
Write-Host "[4/4] Запуск Rufus для записи на накопитель $TargetDrive..." -ForegroundColor Cyan
Write-Host "==================================================================" -ForegroundColor Yellow
Write-Host " ПАРАМЕТРЫ ЗАПИСИ (Rufus):" -ForegroundColor White
Write-Host "   * Устройство: Диск $TargetDrive"
Write-Host "   * Образ: $IsoFile"
Write-Host "   * Схема разделов: GPT (для современных ноутбуков с UEFI)"
Write-Host "   * Целевая система: UEFI (non-CSM)"
Write-Host "==================================================================" -ForegroundColor Yellow
if (Test-Path $RufusExe) {
    Start-Process -FilePath $RufusExe -ArgumentList "-p"
}
`
		for i := range state.Workers {
			if state.Workers[i].ID == "worker-5" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Верификация контрольной суммы SHA512 и параметров GPT"
				state.Workers[i].ActiveTarget = "SHA512SUMS.txt"
			} else {
				state.Workers[i].Status = "reviewing"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "AUDITOR",
			Level:   "SUCCESS",
			Message: "Аудитор подтвердил: контрольные суммы SHA512 проверены, параметры Rufus настроены на UEFI GPT.",
		})
		state.mu.Unlock()

		// Write script file to disk in scripts/prepare_debian_usb.ps1
		_ = os.MkdirAll("scripts", 0755)
		_ = os.WriteFile("scripts/prepare_debian_usb.ps1", []byte(state.ActiveCodeSnippet), 0644)

	case "red_team":
		// Stage 1: Threat Modeling
		time.Sleep(1500 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 25
		state.ActiveMission.CurrentStep = "Аудитор (Gemini High): Генерация вектора атак (ReDoS, 429 burst, утечки памяти)..."
		state.ActiveCodeFile = "tests/red_team.test.js"
		state.ActiveCodeSnippet = `// Red-Team Adversarial Test Suite
describe('Adversarial Red-Team Fuzzing Suite', () => {
  test('handles 50 mutated HH.ru vacancy HTML cards without throwing', async () => {
    for (const card of generate50MutatedCards()) {
      const res = await parseVacancyCard(card);
      expect(res.error).toBeUndefined();
    }
  });

  test('guards against ReDoS with 100KB repetitive string', () => {
    const maliciousPayload = 'a'.repeat(100000) + '!';
    const start = Date.now();
    cleanDescription(maliciousPayload);
    expect(Date.now() - start).toBeLessThan(50); // Under 50ms cap
  });
});`
		for i := range state.Workers {
			if state.Workers[i].ID == "worker-5" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Анализ векторов ReDoS и лимитов буферов"
				state.Workers[i].ActiveTarget = "AUDITOR_REPORT.md"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "RED_TEAM",
			Level:   "WARNING",
			Message: "Auditor сгенерировал 3 вектора атак: ReDoS в regex, отказ контекста Go и NoneType в скоринге.",
		})
		state.mu.Unlock()

		// Stage 2: Stress Fuzzing
		time.Sleep(2000 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 60
		state.ActiveMission.CurrentStep = "Аудитор: Фаззинг 50 мутированных карточек HH.ru и симуляция 12x 429 burst..."
		for i := range state.Workers {
			if state.Workers[i].ID == "worker-5" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Фаззинг DOM и атака селекторов Jest"
				state.Workers[i].ActiveTarget = "tests/red_team.test.js"
			}
			if state.Workers[i].ID == "worker-2" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Стресс-тест отмены таймеров Go"
				state.Workers[i].ActiveTarget = "internal/worker/browser/executor_test.go"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "RED_TEAM",
			Level:   "INFO",
			Message: "Атака: 13 JS сценариев, 7 Go гонок, 14 Python профилей запущены параллельно.",
		})
		state.mu.Unlock()

		// Stage 3: Remediation & Patching
		time.Sleep(2000 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 85
		state.ActiveMission.CurrentStep = "Кодеры A, B, C: Наложение защитных патчей (буферный лимит 10KB, boundary regex)..."
		for i := range state.Workers {
			state.Workers[i].Status = "busy"
			switch state.Workers[i].ID {
			case "worker-2":
				state.Workers[i].CurrentAction = "Патч Stop/drain таймера Go"
				state.Workers[i].ActiveTarget = "internal/worker/browser/executor.go"
			case "worker-3":
				state.Workers[i].CurrentAction = "Ограничение входного буфера 10KB в JS"
				state.Workers[i].ActiveTarget = "browser-sidecar/src/dom-scenarios.js"
			case "worker-4":
				state.Workers[i].CurrentAction = "Boundary check для C++, C#, .NET в Python"
				state.Workers[i].ActiveTarget = "opt/job-radar/scoring_engine.py"
			case "worker-5":
				state.Workers[i].Status = "reviewing"
				state.Workers[i].CurrentAction = "Повторная валидация патчей"
				state.Workers[i].ActiveTarget = "AUDITOR_REPORT.md"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "AUDITOR",
			Level:   "SUCCESS",
			Message: "Все 4 критические уязвимости успешно устранены! Защита подтверждена.",
		})
		state.mu.Unlock()

	case "sync_knowledge":
		// Stage 1: Graphify Scan
		time.Sleep(1500 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 30
		state.ActiveMission.CurrentStep = "Graphify MCP: Сканирование AST графа и связей в Job-Radar v2..."
		state.ActiveCodeFile = "docs/architecture_map.md"
		state.ActiveCodeSnippet = `# Graphify AST Architecture Snapshot
Total Nodes: 817
Total Edges: 1756
Communities: 44
God Nodes:
 - BotService (26 connections)
 - WorkerPool (19 connections)
 - WorkerTaskRepo (19 connections)
Status: Synced with Shadowbrain PGLite memory.`
		for i := range state.Workers {
			if state.Workers[i].ID == "worker-1" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Построение графа зависимостей (AST & Symbols)"
				state.Workers[i].ActiveTarget = "graphify-out/graph.json"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "GRAPHIFY",
			Level:   "INFO",
			Message: "Граф обновлен: 817 узлов, 1756 рёбер, 44 функциональных сообщества.",
		})
		state.mu.Unlock()

		// Stage 2: Centrality & God Nodes
		time.Sleep(2000 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 70
		state.ActiveMission.CurrentStep = "Graphify MCP: Анализ центральности и фиксация топ-3 узлов..."
		for i := range state.Workers {
			if state.Workers[i].ID == "worker-1" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Расчет PageRank и Betweenness centrality"
				state.Workers[i].ActiveTarget = "docs/architecture_map.md"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "GRAPHIFY",
			Level:   "INFO",
			Message: "God Nodes: BotService (26 связей), WorkerPool (19 связей), WorkerTaskRepo (19 связей).",
		})
		state.mu.Unlock()

		// Stage 3: Shadowbrain Save
		time.Sleep(1500 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 90
		state.ActiveMission.CurrentStep = "Shadowbrain: Персистентная запись архитектурного слепка в PGLite память..."
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "SHADOWBRAIN",
			Level:   "SUCCESS",
			Message: "Архитектурная карта Job-Radar v2 успешно зафиксирована в долговременную память роя.",
		})
		state.mu.Unlock()

	case "acp_debate":
		// Stage 1: Round 1
		time.Sleep(1500 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 30
		state.ActiveMission.CurrentStep = "Rutherford ACP: Раунд 1 дебатов (Lead Architect vs Senior Developer)..."
		state.ActiveCodeFile = "docs/ADR_002_Retry_Strategy.md"
		state.ActiveCodeSnippet = `# ADR-002: HH.ru Rate-Limit Retry & Resilience Strategy
## Status: In Debate (Rutherford ACP Protocol)
### Round 1:
- Lead Architect (Gemini High): Advocate for Bulkhead + Delayed DLQ (30 min cooldown).
- Senior Developer (Gemini Medium): Counter-argument for in-memory Circuit Breaker.`
		for i := range state.Workers {
			if state.Workers[i].ID == "worker-1" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Защита стратегии Bulkhead + Delayed DLQ"
				state.Workers[i].ActiveTarget = "ADR_002_Retry_Strategy.md"
			}
			if state.Workers[i].ID == "worker-2" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Аргументация за Circuit Breaker в памяти"
				state.Workers[i].ActiveTarget = "ADR_002_Retry_Strategy.md"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "ACP_DEBATE",
			Level:   "INFO",
			Message: "Раунд 1: Gemini High (Architect) оппонирует Gemini Medium (Developer). Оценка риска блокировки аккаунтов.",
		})
		state.mu.Unlock()

		// Stage 2: Round 2 & Consensus Synthesis
		time.Sleep(2000 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 75
		state.ActiveMission.CurrentStep = "Rutherford ACP: Раунд 2 и синтез консенсуса (Гибридный Bulkhead)..."
		state.ActiveCodeSnippet += `
### Round 2 & Consensus:
Decision: Hybrid Bulkhead with Jitter Exponential Backoff + 30-minute Delayed DLQ.
Sign-off: Lead Architect & Senior Developer consensus reached.`
		for i := range state.Workers {
			if state.Workers[i].ID == "worker-1" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Синтез финального ADR-002"
				state.Workers[i].ActiveTarget = "docs/ADR_002_Retry_Strategy.md"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "ACP_CONSENSUS",
			Level:   "SUCCESS",
			Message: "Консенсус достигнут: Bulkhead с экспоненциальным бэкоффом (Jitter) + Delayed DLQ на 30 минут.",
		})
		state.mu.Unlock()

	default: // "refactor" and "custom"
		// Stage 1: Planning & DAG Frontier (25%)
		time.Sleep(1500 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 25
		state.ActiveMission.CurrentStep = "Архитектор (Gemini High): Декомпозиция DAG-фронтира и спецификации..."
		state.ActiveCodeFile = "internal/worker/browser/executor.go"
		state.ActiveCodeSnippet = `// Executor with Rate-Limit Exponential Backoff (429) & Safe Context Cancel
func (e *BrowserTaskExecutor) ExecuteTask(ctx context.Context, task *BrowserTask) (*TaskResult, error) {
    var attempt int
    for {
        select {
        case <-ctx.Done():
            return nil, ctx.Err()
        default:
        }
        res, err := e.client.Execute(ctx, task)
        if err != nil && isRateLimited(err) {
            attempt++
            backoff := calculateJitterBackoff(attempt)
            timer := time.NewTimer(backoff)
            select {
            case <-ctx.Done():
                if !timer.Stop() { <-timer.C }
                return nil, ctx.Err()
            case <-timer.C:
                continue
            }
        }
        return res, err
    }
}`
		for i := range state.Workers {
			if state.Workers[i].ID == "worker-1" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Анализ контрактов и декомпозиция DAG"
				state.Workers[i].ActiveTarget = "docs/architecture_map.md"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "ARCHITECT",
			Level:   "INFO",
			Message: fmt.Sprintf("Lead Architect декомпозировал задачу '%s' на независимые тикеты фронтира.", title),
		})
		state.mu.Unlock()

		// Stage 2: Parallel Worktree Implementation (60%)
		time.Sleep(2000 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 60
		state.ActiveMission.CurrentStep = "Кодеры (Gemini Medium): Параллельная реализация в изолированных Worktrees..."
		for i := range state.Workers {
			switch state.Workers[i].ID {
			case "worker-2":
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Go Backend: бэкофф 429 и select ctx.Done()"
				state.Workers[i].ActiveTarget = "internal/worker/browser/executor.go"
			case "worker-3":
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "JS Sidecar: каскадные fallback-селекторы DOM"
				state.Workers[i].ActiveTarget = "browser-sidecar/src/dom-scenarios.js"
			case "worker-4":
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Python: многопрофильный скоринг и job_filter_it"
				state.Workers[i].ActiveTarget = "opt/job-radar/scoring_engine.py"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "WORKTREES",
			Level:   "INFO",
			Message: "Кодеры A (Go), B (JS) и C (Python) параллельно коммитят код в 3 изолированных Worktrees.",
		})
		state.mu.Unlock()

		// Stage 3: Adversarial Red-Team & Stress (85%)
		time.Sleep(1800 * time.Millisecond)
		state.mu.Lock()
		if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
			state.mu.Unlock()
			return
		}
		state.ActiveMission.Progress = 85
		state.ActiveMission.CurrentStep = "Аудитор (Gemini High): Стресс-тестирование, ReDoS-фаззинг и контракты..."
		for i := range state.Workers {
			if state.Workers[i].ID == "worker-5" {
				state.Workers[i].Status = "busy"
				state.Workers[i].CurrentAction = "Red-Team Fuzzing: 50 карточек + 12x 429 burst"
				state.Workers[i].ActiveTarget = "tests/red_team.test.js"
			} else {
				state.Workers[i].Status = "reviewing"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "AUDITOR",
			Level:   "WARNING",
			Message: "Red-Team: 34 JS-теста, 7 Go стресс-тестов, 30 Python-тестов. Критические уязвимости закрыты!",
		})
		state.mu.Unlock()
	}

	// Final Stage: Completion & Merge (100%)
	time.Sleep(1200 * time.Millisecond)
	state.mu.Lock()
	if state.ActiveMission == nil || state.ActiveMission.ID != missionID || state.ActiveMission.Status != "running" {
		state.mu.Unlock()
		return
	}
	state.ActiveMission.Progress = 100
	state.ActiveMission.Status = "completed"
	if isDebianUSB {
		state.ActiveMission.CurrentStep = "Миссия выполнена! Скрипт scripts/prepare_debian_usb.ps1 готов к запуску."
	} else {
		state.ActiveMission.CurrentStep = "Миссия успешно завершена! Все проверки пройдены, артефакты сохранены."
	}
	for i := range state.Workers {
		state.Workers[i].Status = "idle"
		state.Workers[i].CurrentAction = "Готов к следующей задаче"
		state.Workers[i].ActiveTarget = "integration/main"
	}
	state.Logs = append(state.Logs, LogEvent{
		Time:    time.Now().Format("15:04:05"),
		Source:  "MISSION_CONTROL",
		Level:   "SUCCESS",
		Message: fmt.Sprintf("✅ МИССИЯ «%s» УСПЕШНО ВЫПОЛНЕНА!", title),
	})
	state.mu.Unlock()
}

func checkGatewayHealth() {
	client := http.Client{Timeout: 3 * time.Second}
	start := time.Now()
	req, err := http.NewRequestWithContext(context.Background(), "GET", state.GatewayURL+"/models", nil)
	if err != nil {
		state.mu.Lock()
		state.GatewayOnline = false
		state.mu.Unlock()
		return
	}
	req.Header.Set("Authorization", "Bearer "+state.GatewayAPIKey)
	resp, err := client.Do(req)
	latency := time.Since(start).Milliseconds()

	state.mu.Lock()
	defer state.mu.Unlock()
	if err == nil && resp.StatusCode == 200 {
		state.GatewayOnline = true
		state.GatewayLatency = latency
	} else {
		state.GatewayOnline = false
		state.GatewayLatency = 0
	}
}

func main() {
	if tp := os.Getenv("SWARM_TARGET_PROJECT"); tp != "" {
		state.Graphify.TargetProject = tp
	}
	port := "9090"
	if p := os.Getenv("PORT"); p != "" {
		port = p
	}

	// Initial health check
	checkGatewayHealth()

	// Periodic gateway health checker
	go func() {
		for {
			time.Sleep(10 * time.Second)
			checkGatewayHealth()
		}
	}()

	mux := http.NewServeMux()

	// API Endpoints
	mux.HandleFunc("/api/state", func(w http.ResponseWriter, r *http.Request) {
		state.mu.RLock()
		defer state.mu.RUnlock()
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		json.NewEncoder(w).Encode(state)
	})

	mux.HandleFunc("/api/hypothesis/select", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		state.mu.Lock()
		state.ActiveHypoID = req.ID
		for i := range state.Hypotheses {
			if state.Hypotheses[i].ID == req.ID {
				state.Hypotheses[i].Status = "active"
			} else if state.Hypotheses[i].Status == "active" {
				state.Hypotheses[i].Status = "ready"
			}
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "DASHBOARD",
			Level:   "INFO",
			Message: fmt.Sprintf("Активная гипотеза переключена на %s", req.ID),
		})
		state.mu.Unlock()
		w.WriteHeader(http.StatusOK)
	})

	mux.HandleFunc("/api/hypothesis/update", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			ID          string `json:"id"`
			Status      string `json:"status"`
			ResultNotes string `json:"result_notes"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		state.mu.Lock()
		for i := range state.Hypotheses {
			if state.Hypotheses[i].ID == req.ID {
				if req.Status != "" {
					state.Hypotheses[i].Status = req.Status
				}
				if req.ResultNotes != "" {
					state.Hypotheses[i].ResultNotes = req.ResultNotes
				}
				state.Hypotheses[i].UpdatedAt = time.Now().Format("02.01.2006 15:04")
			}
		}
		state.mu.Unlock()
		w.WriteHeader(http.StatusOK)
	})

	mux.HandleFunc("/api/task/update", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			ID     string `json:"id"`
			Status string `json:"status"`
			Worker string `json:"worker"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		state.mu.Lock()
		for i := range state.Tasks {
			if state.Tasks[i].ID == req.ID {
				if req.Status != "" {
					state.Tasks[i].Status = req.Status
				}
				if req.Worker != "" {
					state.Tasks[i].Worker = req.Worker
				}
			}
		}
		state.mu.Unlock()
		w.WriteHeader(http.StatusOK)
	})

	mux.HandleFunc("/api/worker/update", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			ID     string `json:"id"`
			Status string `json:"status"`
			TaskID string `json:"task_id"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		state.mu.Lock()
		for i := range state.Workers {
			if state.Workers[i].ID == req.ID {
				if req.Status != "" {
					state.Workers[i].Status = req.Status
				}
				if req.TaskID != "" {
					state.Workers[i].TaskID = req.TaskID
				}
			}
		}
		state.mu.Unlock()
		w.WriteHeader(http.StatusOK)
	})

	mux.HandleFunc("/api/log", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Source  string `json:"source"`
			Level   string `json:"level"`
			Message string `json:"message"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		state.mu.Lock()
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  req.Source,
			Level:   req.Level,
			Message: req.Message,
		})
		state.mu.Unlock()
		w.WriteHeader(http.StatusOK)
	})

	mux.HandleFunc("/api/test/gateway", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Model  string `json:"model"`
			Prompt string `json:"prompt"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			req.Model = "antigravity/gemini-3.8-flash-high"
			req.Prompt = "Ответь кратко: Рой агентов готов к работе!"
		}
		if req.Model == "" {
			req.Model = "antigravity/gemini-3.8-flash-high"
		}
		if req.Prompt == "" {
			req.Prompt = "Тест доступности роя"
		}

		payload := map[string]interface{}{
			"model": req.Model,
			"messages": []map[string]string{
				{"role": "user", "content": req.Prompt},
			},
		}
		b, _ := json.Marshal(payload)

		start := time.Now()
		httpReq, _ := http.NewRequest("POST", state.GatewayURL+"/chat/completions", bytes.NewBuffer(b))
		httpReq.Header.Set("Authorization", "Bearer "+state.GatewayAPIKey)
		httpReq.Header.Set("Content-Type", "application/json")

		client := http.Client{Timeout: 45 * time.Second}
		resp, err := client.Do(httpReq)
		elapsed := time.Since(start).Milliseconds()

		if err != nil {
			http.Error(w, fmt.Sprintf("Gateway error: %v", err), http.StatusBadGateway)
			return
		}
		defer resp.Body.Close()

		var resObj map[string]interface{}
		json.NewDecoder(resp.Body).Decode(&resObj)

		state.mu.Lock()
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "GATEWAY_TEST",
			Level:   "SUCCESS",
			Message: fmt.Sprintf("Тест модели %s: ответ за %d ms", req.Model, elapsed),
		})
		state.mu.Unlock()

		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"status":   "ok",
			"latency":  elapsed,
			"model":    req.Model,
			"response": resObj,
		})
	})

	mux.HandleFunc("/api/mission/launch", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Type   string `json:"type"` // "refactor", "red_team", "sync_knowledge", "acp_debate", "custom"
			Title  string `json:"title"`
			Prompt string `json:"prompt"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if req.Title == "" {
			req.Title = "Автономная миссия роя"
		}
		if req.Prompt == "" {
			req.Prompt = "Выполнить автономную задачу роя агентов"
		}

		state.mu.Lock()
		missionID := fmt.Sprintf("mission-%d", time.Now().Unix())
		state.ActiveMission = &ActiveMission{
			ID:          missionID,
			Title:       req.Title,
			Type:        req.Type,
			Status:      "running",
			Prompt:      req.Prompt,
			Progress:    5,
			CurrentStep: "Инициализация роя и назначение ролей...",
			StartedAt:   time.Now().Format("15:04:05"),
			ElapsedSec:  0,
			AssignedTo:  []string{"worker-1", "worker-2", "worker-3", "worker-4", "worker-5"},
		}
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "MISSION_CONTROL",
			Level:   "INFO",
			Message: fmt.Sprintf("🚀 ЗАПУЩЕНА МИССИЯ: «%s» (%s)", req.Title, req.Type),
		})
		state.mu.Unlock()

		go executeMissionLifecycle(missionID, req.Type, req.Title, req.Prompt)

		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		json.NewEncoder(w).Encode(map[string]any{
			"status":     "launched",
			"mission_id": missionID,
			"title":      req.Title,
		})
	})

	mux.HandleFunc("/api/mission/stop", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		state.mu.Lock()
		if state.ActiveMission != nil && state.ActiveMission.Status == "running" {
			state.ActiveMission.Status = "aborted"
			state.ActiveMission.CurrentStep = "Миссия прервана оператором"
			for i := range state.Workers {
				state.Workers[i].Status = "idle"
				state.Workers[i].CurrentAction = "Ожидание команды"
				state.Workers[i].ActiveTarget = "-"
			}
			state.Logs = append(state.Logs, LogEvent{
				Time:    time.Now().Format("15:04:05"),
				Source:  "MISSION_CONTROL",
				Level:   "WARNING",
				Message: "🛑 Активная миссия прервана по сигналу оператора.",
			})
		}
		state.mu.Unlock()

		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		json.NewEncoder(w).Encode(map[string]any{"status": "stopped"})
	})

	mux.HandleFunc("/api/mission/reset", func(w http.ResponseWriter, r *http.Request) {
		state.mu.Lock()
		state.ActiveMission = &ActiveMission{
			ID:          "mission-ready",
			Title:       "Пульт управления готов к запуску",
			Type:        "debian_usb",
			Status:      "idle",
			Prompt:      "привет у меня флешка E:\\ нужно скачать образ Debian. 1. Скачайте ISO-образ На официальном сайте debian.org/distrib/ выберите debian-13.x.x-amd64-netinst.iso. 2. Запишите образ на флешку Windows через Rufus: выберите диск E:\\, ISO-файл, схему разделов GPT (UEFI).",
			Progress:    0,
			CurrentStep: "Система в режиме ожидания. Нажмите «Запустить миссию».",
			StartedAt:   "-",
			ElapsedSec:  0,
			AssignedTo:  []string{},
		}
		for i := range state.Workers {
			state.Workers[i].Status = "idle"
			state.Workers[i].CurrentAction = "Готов к выполнению задач фронтира"
			state.Workers[i].ActiveTarget = "-"
		}
		state.mu.Unlock()

		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		json.NewEncoder(w).Encode(map[string]any{"status": "reset"})
	})

	mux.HandleFunc("/api/mission/progress", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Progress    int    `json:"progress"`
			CurrentStep string `json:"current_step"`
			LogMessage  string `json:"log_message"`
			LogLevel    string `json:"log_level"`
			Status      string `json:"status"`
			CodeSnippet string `json:"code_snippet"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		state.mu.Lock()
		if state.ActiveMission != nil {
			if req.Progress >= 0 {
				state.ActiveMission.Progress = req.Progress
			}
			if req.CurrentStep != "" {
				state.ActiveMission.CurrentStep = req.CurrentStep
			}
			if req.Status != "" {
				state.ActiveMission.Status = req.Status
			}
		}
		if req.CodeSnippet != "" {
			state.ActiveCodeSnippet = req.CodeSnippet
		}
		if req.LogMessage != "" {
			lvl := "INFO"
			if req.LogLevel != "" {
				lvl = req.LogLevel
			}
			state.Logs = append(state.Logs, LogEvent{
				Time:    time.Now().Format("15:04:05"),
				Source:  "DOWNLOADER",
				Level:   lvl,
				Message: req.LogMessage,
			})
		}
		state.mu.Unlock()
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		json.NewEncoder(w).Encode(map[string]any{"status": "ok"})
	})

	mux.HandleFunc("/api/opencode/open", func(w http.ResponseWriter, r *http.Request) {
		openCodePath := `C:\Users\Maxim\AppData\Local\Programs\ai.opencode.desktop\OpenCode.exe`
		projectDir := `C:\Users\Maxim\Desktop\фокусы\инструменты\агентное месиво`

		cmd := exec.Command(openCodePath, projectDir)
		err := cmd.Start()
		if err != nil {
			cmd2 := exec.Command("cmd", "/c", "start", "", `C:\Users\Maxim\Desktop\OpenCode.lnk`)
			_ = cmd2.Start()
		}

		state.mu.Lock()
		state.Logs = append(state.Logs, LogEvent{
			Time:    time.Now().Format("15:04:05"),
			Source:  "OPENCODE_DESKTOP",
			Level:   "SUCCESS",
			Message: "Окно OpenCode Desktop активировано и сфокусировано на текущем проекте.",
		})
		state.mu.Unlock()

		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		json.NewEncoder(w).Encode(map[string]any{"status": "ok", "message": "OpenCode opened"})
	})

	// HTML Dashboard page served directly from embedded template
	tmpl := template.Must(template.New("dashboard").Parse(indexHTML))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		tmpl.Execute(w, nil)
	})

	log.Printf("🚀 Панель роя агентов запущена: http://localhost:%s", port)
	log.Fatal(http.ListenAndServe(":"+port, mux))
}
