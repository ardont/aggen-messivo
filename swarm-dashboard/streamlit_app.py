"""Swarm Control Center · Multi-Session & AI Orchestrator (Port 8501).

Modern compact engineering UI for monitoring and orchestrating:
- Debian 13 compute node (100.111.80.64) & 4-slot worker manager
- Claude Code CLI (claude.cmd) & OmniRoute router (127.0.0.1:20128)
- Gateway Hydrogen / Neon (127.0.0.1:21476)
- Windows Desktop Bridge (127.0.0.1:39073)
- Multi-session workspace, artifact viewer & live swarm journal.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.error
import urllib.request

import streamlit as st

# Configure encoding
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

SWARM_ROOT = Path(__file__).resolve().parents[1]
CONTROL_CENTER = SWARM_ROOT / "control-center"
PRIVATE_DIR = CONTROL_CENTER / "private"
RUNTIME_DIR = PRIVATE_DIR / "runtime"
LOGS_DIR = PRIVATE_DIR / "logs"
SESSIONS_DIR = PRIVATE_DIR / "sessions"
JOURNAL_FILE = LOGS_DIR / "swarm_journal.jsonl"
SETTINGS_FILE = PRIVATE_DIR / "settings.local.json"
STATE_FILE = RUNTIME_DIR / "autopilot_state.json"
PID_FILE = PRIVATE_DIR / "swarm_dashboard.pid"

# Ensure directories exist
RUNTIME_DIR.mkdir(parents=True, exist_ok=True)
LOGS_DIR.mkdir(parents=True, exist_ok=True)
SESSIONS_DIR.mkdir(parents=True, exist_ok=True)

# Add control-center to sys.path for direct swarm_session integration
if str(CONTROL_CENTER) not in sys.path:
    sys.path.insert(0, str(CONTROL_CENTER))

try:
    import swarm_session
except ImportError:
    swarm_session = None

# Save dashboard PID
try:
    PID_FILE.write_text(str(os.getpid()), encoding="utf-8")
except Exception:
    pass

st.set_page_config(
    page_title="Swarm Multi-Session Cockpit · 8501",
    page_icon="⚡",
    layout="wide",
    initial_sidebar_state="collapsed",
)

# Dark Engineering Styling (Linear / Vercel Dark UI)
st.markdown(
    """
    <style>
        header[data-testid="stHeader"], footer, [data-testid="stHeaderActionElements"] {
            display: none !important;
            visibility: hidden !important;
            height: 0px !important;
        }
        .stMarkdown a.anchor-link, a.anchor-link {
            display: none !important;
        }
        .stApp {
            background-color: #07090E !important;
            color: #F1F5F9 !important;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "JetBrains Mono", monospace, sans-serif;
        }
        .block-container {
            padding-top: 1.2rem !important;
            padding-bottom: 2rem !important;
            max-width: 98% !important;
        }
        /* Top Header */
        .cockpit-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 10px 16px;
            background: #0E131F;
            border: 1px solid #1E293B;
            border-radius: 8px;
            margin-bottom: 14px;
        }
        .cockpit-title {
            font-size: 17px;
            font-weight: 800;
            color: #F8FAFC;
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .cockpit-badge {
            font-size: 11px;
            padding: 3px 8px;
            border-radius: 4px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
        .badge-standalone {
            background: rgba(14, 165, 233, 0.15);
            color: #38BDF8;
            border: 1px solid rgba(14, 165, 233, 0.35);
        }
        .badge-attached {
            background: rgba(16, 185, 129, 0.15);
            color: #34D399;
            border: 1px solid rgba(16, 185, 129, 0.35);
        }

        /* Node Cards */
        .node-card {
            background: #0E131F;
            border: 1px solid #1E293B;
            border-radius: 8px;
            padding: 12px 14px;
            height: 100%;
            transition: border-color 0.15s ease;
        }
        .node-card:hover {
            border-color: #334155;
        }
        .node-head {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 6px;
        }
        .node-title {
            font-size: 13px;
            font-weight: 700;
            color: #F1F5F9;
        }
        .node-status-online {
            font-size: 10px;
            font-weight: 800;
            color: #34D399;
            background: rgba(16, 185, 129, 0.12);
            padding: 2px 7px;
            border-radius: 9999px;
            border: 1px solid rgba(16, 185, 129, 0.3);
        }
        .node-status-offline {
            font-size: 10px;
            font-weight: 800;
            color: #F87171;
            background: rgba(239, 68, 68, 0.12);
            padding: 2px 7px;
            border-radius: 9999px;
            border: 1px solid rgba(239, 68, 68, 0.3);
        }
        .node-meta {
            font-size: 11px;
            color: #64748B;
            font-family: monospace;
            margin-bottom: 8px;
        }
        .node-val {
            font-size: 13px;
            font-weight: 600;
            color: #E2E8F0;
            margin-bottom: 2px;
        }
        .node-sub {
            font-size: 11px;
            color: #94A3B8;
        }

        /* Debian Slots Bar */
        .slots-banner {
            background: #0E131F;
            border: 1px solid #1E293B;
            border-radius: 8px;
            padding: 10px 14px;
            margin-top: 10px;
            margin-bottom: 12px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 10px;
        }
        .slot-pill {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 4px 10px;
            border-radius: 6px;
            font-size: 11.5px;
            font-weight: 600;
            font-family: monospace;
        }
        .slot-free {
            background: #09121B;
            border: 1px dashed #1E3A5F;
            color: #64748B;
        }
        .slot-busy {
            background: rgba(16, 185, 129, 0.15);
            border: 1px solid rgba(16, 185, 129, 0.4);
            color: #34D399;
        }

        /* Model Pill Badges */
        .model-strip {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
            margin-top: 6px;
        }
        .model-chip {
            font-size: 11px;
            font-weight: 600;
            padding: 3px 8px;
            border-radius: 4px;
            display: inline-flex;
            align-items: center;
            gap: 5px;
        }
        .chip-claude {
            background: rgba(217, 119, 6, 0.15);
            color: #FBBF24;
            border: 1px solid rgba(217, 119, 6, 0.35);
        }
        .chip-hydrogen {
            background: rgba(6, 182, 212, 0.15);
            color: #22D3EE;
            border: 1px solid rgba(6, 182, 212, 0.35);
        }
        .chip-omni {
            background: rgba(139, 92, 246, 0.15);
            color: #A78BFA;
            border: 1px solid rgba(139, 92, 246, 0.35);
        }

        /* Journal Feed */
        .journal-box {
            background: #0E131F;
            border: 1px solid #1E293B;
            border-radius: 8px;
            padding: 12px;
            max-height: 540px;
            overflow-y: auto;
        }
        .journal-item {
            background: #090D16;
            border: 1px solid #1E293B;
            border-left: 3px solid #3B82F6;
            border-radius: 0 6px 6px 0;
            padding: 8px 12px;
            margin-bottom: 6px;
        }
        .journal-item-debate {
            border-left-color: #F59E0B !important;
            background: #141007 !important;
        }
        .journal-item-override {
            border-left-color: #10B981 !important;
            background: #07150E !important;
        }
        .journal-item-worker {
            border-left-color: #8B5CF6 !important;
        }
        .journal-top {
            display: flex;
            justify-content: space-between;
            font-size: 11px;
            color: #64748B;
            margin-bottom: 3px;
        }
        .journal-summary {
            font-size: 12.5px;
            font-weight: 600;
            color: #E2E8F0;
        }
        .journal-details {
            font-size: 11px;
            color: #94A3B8;
            background: #06080E;
            padding: 4px 6px;
            border-radius: 4px;
            margin-top: 4px;
            font-family: monospace;
            white-space: pre-wrap;
            word-break: break-all;
        }

        /* Tabs styling */
        .stTabs [data-baseweb="tab-list"] {
            gap: 6px;
            background-color: #0E131F;
            padding: 4px;
            border-radius: 8px;
            border: 1px solid #1E293B;
        }
        .stTabs [data-baseweb="tab"] {
            border-radius: 6px;
            color: #94A3B8;
            font-weight: 600;
            font-size: 12px;
            padding: 6px 12px;
        }
        .stTabs [aria-selected="true"] {
            background-color: #1E293B !important;
            color: #F8FAFC !important;
        }

        /* Buttons & Forms */
        div.stButton > button {
            border-radius: 6px !important;
            font-weight: 600 !important;
            font-size: 12px !important;
            padding: 4px 10px !important;
        }
    </style>
""",
    unsafe_allow_html=True,
)


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def load_settings():
    try:
        if SETTINGS_FILE.is_file():
            return json.loads(SETTINGS_FILE.read_text(encoding="utf-8-sig"))
    except Exception:
        pass
    return {"project_root": None, "allowed_projects": []}


def save_settings(settings):
    try:
        SETTINGS_FILE.parent.mkdir(parents=True, exist_ok=True)
        SETTINGS_FILE.write_text(json.dumps(settings, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception:
        pass


def load_state():
    try:
        if STATE_FILE.is_file():
            return json.loads(STATE_FILE.read_text(encoding="utf-8-sig"))
    except Exception:
        pass
    return {"workers_status": "PAUSED", "active_workers": 0, "last_updated": now_iso()}


def save_state(state):
    try:
        STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
        STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception:
        pass


def log_journal_event(event_type: str, task_id: str, worker: str, summary: str, details: str = "", tag: str = ""):
    record = {
        "timestamp": now_iso(),
        "event_type": event_type,
        "task_id": task_id,
        "worker": worker,
        "tag": tag or f"[{event_type}]",
        "summary": summary,
        "details": details,
    }
    try:
        with open(JOURNAL_FILE, "a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")
    except Exception:
        pass
    return record


def get_journal_records(limit=80):
    if not JOURNAL_FILE.is_file():
        return []
    records = []
    try:
        with open(JOURNAL_FILE, "r", encoding="utf-8", errors="replace") as f:
            for line in f:
                line = line.strip()
                if line:
                    try:
                        records.append(json.loads(line))
                    except Exception:
                        pass
    except Exception:
        pass
    return records[-limit:][::-1]


def get_debian_slots():
    if swarm_session:
        return swarm_session.DebianSlotManager().status()
    slots_file = RUNTIME_DIR / "debian_slots.json"
    if slots_file.is_file():
        try:
            d = json.loads(slots_file.read_text(encoding="utf-8"))
            act = d.get("active_slots", {})
            return {"max_slots": 4, "used_slots": len(act), "slots": act}
        except Exception:
            pass
    return {"max_slots": 4, "used_slots": 0, "slots": {}}


def get_all_sessions():
    if swarm_session:
        return swarm_session.list_sessions()
    sessions = []
    if SESSIONS_DIR.is_dir():
        for d in SESSIONS_DIR.iterdir():
            st_f = d / "state.json"
            if d.is_dir() and st_f.is_file():
                try:
                    sessions.append(json.loads(st_f.read_text(encoding="utf-8")))
                except Exception:
                    pass
    return sorted(sessions, key=lambda s: s.get("updated_at", ""), reverse=True)


# ---------------------------------------------------------
# Node Probing Functions
# ---------------------------------------------------------
def probe_bridge():
    t0 = time.monotonic()
    row = {"id": "bridge", "name": "Windows Bridge", "port": 39073, "url": "127.0.0.1:39073", "up": False, "ms": 0, "detail": "Оффлайн"}
    try:
        req = urllib.request.Request("http://127.0.0.1:39073/health")
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            row.update(up=True, ms=round((time.monotonic()-t0)*1000), detail=f"HTTP {resp.status} · Desktop Ready")
    except urllib.error.HTTPError as e:
        if e.code == 403:
            row.update(up=True, ms=round((time.monotonic()-t0)*1000), detail="HTTP 403 · Active (Loopback Secure)")
        else:
            row.update(up=True, ms=round((time.monotonic()-t0)*1000), detail=f"HTTP {e.code} · Active")
    except Exception:
        row["detail"] = "Порт закрыт или не отвечает"
    return row


def probe_gateway():
    t0 = time.monotonic()
    row = {"id": "gateway", "name": "Task Gateway", "port": 21476, "url": "127.0.0.1:21476", "up": False, "ms": 0, "detail": "Оффлайн"}
    try:
        req = urllib.request.Request("http://127.0.0.1:21476/health")
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            row.update(up=True, ms=round((time.monotonic()-t0)*1000), detail=f"HTTP {resp.status} · Hydrogen/Neon OK")
    except urllib.error.HTTPError as e:
        row.update(up=True, ms=round((time.monotonic()-t0)*1000), detail=f"HTTP {e.code}")
    except Exception:
        row["detail"] = "Шлюз не запущен"
    return row


def probe_omniroute():
    t0 = time.monotonic()
    row = {"id": "router", "name": "OmniRoute Router", "port": 20128, "url": "127.0.0.1:20128", "up": False, "ms": 0, "models": 0, "detail": "Оффлайн"}
    try:
        req = urllib.request.Request("http://127.0.0.1:20128/v1/models")
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            data = json.loads(resp.read(500000))
            count = len(data.get("data", []))
            row.update(up=True, ms=round((time.monotonic()-t0)*1000), models=count, detail=f"HTTP 200 · {count} моделей")
    except Exception:
        row["detail"] = "Роутер недоступен"
    return row


def probe_debian():
    t0 = time.monotonic()
    row = {
        "id": "debian",
        "name": "Debian 13 Compute",
        "ip": "100.111.80.64",
        "port": 7777,
        "up": False,
        "ms": 0,
        "cpu": 0,
        "cores": 4,
        "ram_avail_gb": 0,
        "ram_total_gb": 0,
        "disk_free_gb": 0,
        "tasks": 0,
        "detail": "Оффлайн",
    }
    try:
        req = urllib.request.Request("http://100.111.80.64:7777/api/stats")
        with urllib.request.urlopen(req, timeout=1.8) as resp:
            data = json.loads(resp.read(200000))
            cpu = data.get("cpu", {})
            mem = data.get("memory", {})
            disk = data.get("disk", {})
            row.update(
                up=True,
                ms=round((time.monotonic() - t0) * 1000),
                cpu=cpu.get("overall_percent", 0),
                cores=cpu.get("cores_count", 4),
                ram_avail_gb=round(mem.get("available_mb", 0) / 1024, 1),
                ram_total_gb=round(mem.get("total_mb", 0) / 1024, 1),
                disk_free_gb=round(disk.get("free_gb", 0), 1),
                tasks=data.get("active_background_tasks", 0),
                detail="Linux 6.12 · 4 Cores Ready",
            )
    except Exception:
        row["detail"] = "Сервер недоступен"
    return row


@st.cache_data(ttl=3)
def probe_all_nodes():
    with ThreadPoolExecutor(max_workers=4) as ex:
        f_deb = ex.submit(probe_debian)
        f_omni = ex.submit(probe_omniroute)
        f_gw = ex.submit(probe_gateway)
        f_br = ex.submit(probe_bridge)
        return {
            "debian": f_deb.result(),
            "omniroute": f_omni.result(),
            "gateway": f_gw.result(),
            "bridge": f_br.result(),
        }


# ---------------------------------------------------------
# Load State & Config
# ---------------------------------------------------------
settings = load_settings()
swarm_state = load_state()
nodes = probe_all_nodes()
slots_info = get_debian_slots()
sessions_list = get_all_sessions()

# Target Project Resolution
env_target = os.environ.get("SWARM_TARGET_PROJECT")
active_project_path = env_target or settings.get("project_root")
is_standalone = not bool(active_project_path and Path(active_project_path).is_dir())

# ---------------------------------------------------------
# TOP BAR: Cockpit Header & Controls
# ---------------------------------------------------------
h_col1, h_col2, h_col3 = st.columns([4, 4, 3])

with h_col1:
    mode_badge = (
        '<span class="cockpit-badge badge-standalone">STANDALONE (АВТОНОМНЫЙ)</span>'
        if is_standalone
        else f'<span class="cockpit-badge badge-attached">ПРОЕКТ: {Path(active_project_path).name}</span>'
    )
    st.markdown(
        f"""
        <div style="display:flex; align-items:center; gap:10px; margin-top:4px;">
            <div style="font-size:18px; font-weight:800; color:#F8FAFC; letter-spacing:-0.02em;">
                ⚡ OpenCode Swarm Cockpit
            </div>
            {mode_badge}
        </div>
        <div style="font-size:11px; color:#64748B; margin-top:2px;">
            Порты: Bridge 39073 · Gateway 21476 · OmniRoute 20128 · Debian 100.111.80.64:7777
        </div>
    """,
        unsafe_allow_html=True,
    )

with h_col2:
    # Target Project Switcher
    allowed = settings.get("allowed_projects", [])
    project_options = ["⚡ Standalone (Автономная инфраструктура)"] + [p for p in allowed if p]
    current_idx = 0
    if not is_standalone and active_project_path in project_options:
        current_idx = project_options.index(active_project_path)

    chosen_proj = st.selectbox(
        "Целевой проект:",
        options=project_options,
        index=current_idx,
        label_visibility="collapsed",
        key="sel_target_proj",
    )

    if chosen_proj.startswith("⚡ Standalone"):
        if settings.get("project_root") is not None:
            settings["project_root"] = None
            save_settings(settings)
            st.rerun()
    else:
        if settings.get("project_root") != chosen_proj:
            settings["project_root"] = chosen_proj
            save_settings(settings)
            st.rerun()

with h_col3:
    c_btn1, c_btn2 = st.columns([1.5, 1])
    is_running = swarm_state.get("workers_status") == "RUNNING"
    with c_btn1:
        if is_running:
            if st.button("⏸️ Пауза воркеров", type="secondary", use_container_width=True):
                swarm_state["workers_status"] = "PAUSED"
                swarm_state["last_updated"] = now_iso()
                save_state(swarm_state)
                log_journal_event("WORKER_PAUSE", "FLEET", "operator", "Воркеры роя переведены в режим паузы", tag="[WORKER_PAUSE]")
                st.rerun()
        else:
            if st.button("🚀 Пуск воркеров", type="primary", use_container_width=True):
                swarm_state["workers_status"] = "RUNNING"
                swarm_state["last_updated"] = now_iso()
                save_state(swarm_state)
                log_journal_event("WORKER_START", "FLEET", "operator", "Запущен конвейер воркеров роя", tag="[WORKER_START]")
                st.rerun()
    with c_btn2:
        if st.button("🔄 Обновить", use_container_width=True):
            st.cache_data.clear()
            st.rerun()

st.markdown("<div style='height: 8px;'></div>", unsafe_allow_html=True)

# ---------------------------------------------------------
# COMPACT NODE STATUS CARDS (4 Columns)
# ---------------------------------------------------------
col_deb, col_omni, col_gw, col_br = st.columns(4)

deb = nodes["debian"]
omni = nodes["omniroute"]
gw = nodes["gateway"]
br = nodes["bridge"]

with col_deb:
    badge = '<span class="node-status-online">● ONLINE</span>' if deb["up"] else '<span class="node-status-offline">○ OFFLINE</span>'
    st.markdown(
        f"""
        <div class="node-card">
            <div class="node-head">
                <span class="node-title">🐧 Debian 13 Compute</span>
                {badge}
            </div>
            <div class="node-meta">{deb['ip']}:{deb['port']} · {deb['ms']}ms</div>
            <div class="node-val">CPU: {deb['cpu']}% ({deb['cores']} Cores)</div>
            <div class="node-sub">RAM: {deb['ram_avail_gb']} GB свободно / {deb['ram_total_gb']} GB</div>
            <div class="node-sub" style="margin-top:2px;">Диск: {deb['disk_free_gb']} GB своб. · Задач: {deb['tasks']}</div>
        </div>
    """,
        unsafe_allow_html=True,
    )

with col_omni:
    badge = '<span class="node-status-online">● READY</span>' if omni["up"] else '<span class="node-status-offline">○ OFFLINE</span>'
    st.markdown(
        f"""
        <div class="node-card">
            <div class="node-head">
                <span class="node-title">🔀 OmniRoute Router</span>
                {badge}
            </div>
            <div class="node-meta">{omni['url']} · {omni['ms']}ms</div>
            <div class="node-val">{omni['models']} Моделей в каталоге</div>
            <div class="node-sub">Маршруты: swarm-coder, scout, heavy</div>
            <div class="node-sub" style="margin-top:2px;">Статус: {omni['detail']}</div>
        </div>
    """,
        unsafe_allow_html=True,
    )

with col_gw:
    badge = '<span class="node-status-online">● UP 200</span>' if gw["up"] else '<span class="node-status-offline">○ OFFLINE</span>'
    st.markdown(
        f"""
        <div class="node-card">
            <div class="node-head">
                <span class="node-title">⚡ Task Gateway</span>
                {badge}
            </div>
            <div class="node-meta">{gw['url']} · {gw['ms']}ms</div>
            <div class="node-val">Hydrogen / Neon Pool</div>
            <div class="node-sub">Gemini Web Carbon Task Mode</div>
            <div class="node-sub" style="margin-top:2px;">Статус: {gw['detail']}</div>
        </div>
    """,
        unsafe_allow_html=True,
    )

with col_br:
    badge = '<span class="node-status-online">● SECURE</span>' if br["up"] else '<span class="node-status-offline">○ OFFLINE</span>'
    st.markdown(
        f"""
        <div class="node-card">
            <div class="node-head">
                <span class="node-title">🖥️ Windows Bridge</span>
                {badge}
            </div>
            <div class="node-meta">{br['url']} · {br['ms']}ms</div>
            <div class="node-val">Desktop CUA v3 Runtime</div>
            <div class="node-sub">Loopback Local Isolation</div>
            <div class="node-sub" style="margin-top:2px;">Статус: {br['detail']}</div>
        </div>
    """,
        unsafe_allow_html=True,
    )

# ---------------------------------------------------------
# DEBIAN 13 SLOTS & AI MODELS BANNER
# ---------------------------------------------------------
slot_pills_html = []
act_slots = slots_info.get("slots", {})
for i in range(1, 5):
    s_key = str(i)
    if s_key in act_slots:
        item = act_slots[s_key]
        slot_pills_html.append(
            f'<span class="slot-pill slot-busy">● Слот {i}: {item.get("task_name", "task")[:12]} ({item.get("session_id", "—")})</span>'
        )
    else:
        slot_pills_html.append(f'<span class="slot-pill slot-free">○ Слот {i}: Свободен</span>')

pills_str = "".join(slot_pills_html)

st.markdown(
    f"""
    <div class="slots-banner">
        <div>
            <div style="font-size:12px; font-weight:700; color:#E2E8F0; margin-bottom:5px;">
                🐧 Debian 13 Slots ({slots_info.get('used_slots', 0)}/4 Занято)
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
                {pills_str}
            </div>
        </div>
        <div>
            <div style="font-size:12px; font-weight:700; color:#E2E8F0; margin-bottom:5px;">
                🤖 Активные ИИ-инструменты Роя
            </div>
            <div class="model-strip">
                <span class="model-chip chip-claude">Claude Code CLI · claude.cmd</span>
                <span class="model-chip chip-hydrogen">Hydrogen / Neon · Gateway :21476</span>
                <span class="model-chip chip-omni">OmniRoute Combos · swarm-coder / scout / heavy</span>
            </div>
        </div>
    </div>
""",
    unsafe_allow_html=True,
)

# ---------------------------------------------------------
# MAIN CONTENT AREA: Journal & Workspace
# ---------------------------------------------------------
main_left, main_right = st.columns([3, 2])

with main_left:
    st.markdown(
        """
        <div style="font-size: 15px; font-weight: 700; color: #F8FAFC; margin-bottom: 8px; display:flex; align-items:center; gap:6px;">
            📜 Сквозной Журнал Роя <code>control-center/private/logs/swarm_journal.jsonl</code>
        </div>
    """,
        unsafe_allow_html=True,
    )

    f_col1, f_col2 = st.columns([3, 1])
    with f_col1:
        filter_tag = st.selectbox(
            "Фильтр событий:",
            options=["[ВСЕ СОБЫТИЯ]", "[DEBATE]", "[AUTO_OVERRIDE]", "[HUMAN_OVERRIDE]", "[WORKER]", "[TASK_START]", "[TASK_COMPLETE]", "[SESSION_INIT]"],
            index=0,
            key="j_filter",
        )
    with f_col2:
        journal_limit = st.selectbox("Количество:", options=[30, 60, 100], index=0, key="j_limit")

    records = get_journal_records(limit=journal_limit)
    if filter_tag != "[ВСЕ СОБЫТИЯ]":
        clean_tag = filter_tag.strip("[]")
        records = [r for r in records if clean_tag in r.get("tag", "") or clean_tag in r.get("event_type", "")]

    if not records:
        st.info("Пока нет записей в журнале роя по выбранному фильтру.")
    else:
        st.markdown('<div class="journal-box">', unsafe_allow_html=True)
        for r in records:
            tag = r.get("tag", "")
            item_class = "journal-item"
            if "[DEBATE]" in tag:
                item_class += " journal-item-debate"
            elif "[OVERRIDE]" in tag:
                item_class += " journal-item-override"
            elif "WORKER" in tag or "TASK" in tag:
                item_class += " journal-item-worker"

            ts = r.get("timestamp", "")[:19].replace("T", " ")
            task = r.get("task_id", "—")
            worker = r.get("worker", "swarm")
            sess = r.get("session_id", "")
            sess_label = f" | {sess}" if sess else ""
            summary = r.get("summary", "")
            details = r.get("details", "")

            st.markdown(
                f"""
                <div class="{item_class}">
                    <div class="journal-top">
                        <span><b>{tag}</b> · <code>{task}</code> ({worker}{sess_label})</span>
                        <span>{ts}</span>
                    </div>
                    <div class="journal-summary">{summary}</div>
                    {f'<div class="journal-details">{details[:300]}</div>' if details else ''}
                </div>
            """,
                unsafe_allow_html=True,
            )
        st.markdown("</div>", unsafe_allow_html=True)

    # Quick manual event insertion
    with st.expander("✍️ Добавить заметку оператора в сквозной журнал"):
        m_task = st.text_input("Task ID / Контекст:", value="ORCHESTRATOR", key="m_task")
        m_summary = st.text_input("Сообщение / Решение:", value="", key="m_summary")
        m_details = st.text_area("Детали (необязательно):", value="", key="m_details")
        if st.button("Зафиксировать в swarm_journal.jsonl", key="btn_add_log"):
            if m_summary.strip():
                log_journal_event("HUMAN_NOTE", m_task, "operator", m_summary.strip(), details=m_details.strip(), tag="[HUMAN_NOTE]")
                st.success("Событие зафиксировано!")
                st.cache_data.clear()
                st.rerun()

with main_right:
    tab_sessions, tab_project, tab_sandbox = st.tabs([
        "📁 Изолированные Сессии",
        "🎯 Проект",
        "🧪 ИИ-Стенд",
    ])

    with tab_sessions:
        # Session Selection & Creation
        session_names = [s.get("session_id", "unknown") for s in sessions_list]
        selected_session = None

        col_s1, col_s2 = st.columns([3.2, 1.8])
        with col_s1:
            if session_names:
                selected_sess_id = st.selectbox(
                    "Активная сессия:",
                    options=session_names,
                    key="sel_active_sess",
                )
                selected_session = next((s for s in sessions_list if s.get("session_id") == selected_sess_id), None)
            else:
                st.info("Нет активных сессий.")
        with col_s2:
            with st.popover("➕ Сессия"):
                new_sid = st.text_input("ID сессии:", value=f"session-{int(time.time()) % 10000}")
                new_proj = st.text_input("Проект (опционально):", value="")
                if st.button("Инициализировать", key="btn_init_sess"):
                    if swarm_session:
                        swarm_session.init_session(new_sid, target_project=new_proj or None)
                        st.success(f"Сессия {new_sid} создана!")
                        st.rerun()

        if selected_session:
            sid = selected_session.get("session_id", "")
            s_status = selected_session.get("status", "unknown")
            s_created = selected_session.get("created_at", "")[:19].replace("T", " ")
            s_tasks = selected_session.get("completed_tasks", [])

            st.markdown(
                f"""
                <div style="background:#0E131F; border:1px solid #1E293B; border-radius:8px; padding:10px 12px; margin-bottom:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <span style="font-weight:700; color:#38BDF8;">{sid}</span>
                        <span style="font-size:11px; font-weight:700; color:{'#34D399' if s_status == 'active' else '#94A3B8'};">
                            [{s_status.upper()}]
                        </span>
                    </div>
                    <div style="font-size:11px; color:#64748B; margin-top:2px;">
                        Создана: {s_created} · Выполнено задач: {len(s_tasks)}
                    </div>
                </div>
            """,
                unsafe_allow_html=True,
            )

            # Task Dispatch Box
            with st.expander("🚀 Отправить задачу в сессию", expanded=True):
                d_role = st.selectbox(
                    "Роль / Исполнитель:",
                    options=["coder", "scout", "claude", "hydrogen", "debian", "pipeline"],
                    index=0,
                    key="d_role",
                    help="scout (быстро), coder (Thinking 10k), claude (Claude Code CLI), hydrogen (Neon/Gateway), debian (Linux узел), pipeline (полный цикл)"
                )
                d_prompt = st.text_area("Промпт или команда:", value="", height=80, key="d_prompt")
                if st.button("Выполнить задачу", type="primary", use_container_width=True, key="btn_dispatch_task"):
                    if d_prompt.strip():
                        if swarm_session:
                            with st.spinner(f"Выполняется задача [{d_role}]..."):
                                try:
                                    res = swarm_session.dispatch_task(sid, d_role, d_prompt.strip())
                                    st.success(f"Задача завершена за {res['elapsed_sec']}s!")
                                    st.rerun()
                                except Exception as ex:
                                    st.error(f"Ошибка выполнения: {ex}")

            # Artifacts Viewer
            sess_dir = SESSIONS_DIR / sid
            art_dir = sess_dir / "artifacts"
            if art_dir.is_dir():
                artifacts = list(art_dir.glob("*.md"))
                if artifacts:
                    st.markdown("<div style='font-size:12px; font-weight:700; color:#F8FAFC; margin-top:8px;'>📄 Артефакты сессии:</div>", unsafe_allow_html=True)
                    art_names = [a.name for a in artifacts]
                    chosen_art = st.selectbox("Выбрать артефакт:", options=art_names, key="sel_art")
                    if chosen_art:
                        art_content = (art_dir / chosen_art).read_text(encoding="utf-8", errors="replace")
                        with st.expander(f"Просмотр: {chosen_art}", expanded=True):
                            st.markdown(art_content)

            # Session Stop Button
            if s_status == "active":
                if st.button("⏹️ Завершить сессию", type="secondary", key="btn_stop_sess"):
                    if swarm_session:
                        swarm_session.stop_session(sid)
                        st.info(f"Сессия {sid} остановлена.")
                        st.rerun()

    with tab_project:
        if is_standalone:
            st.markdown(
                """
                <div style="background:#0E131F; border:1px solid #1E293B; border-radius:8px; padding:16px;">
                    <div style="font-size:14px; font-weight:700; color:#38BDF8; margin-bottom:6px;">
                        ⚡ Standalone Режим Роя
                    </div>
                    <div style="font-size:12px; color:#94A3B8; line-height:1.5;">
                        Центр управления роем запущен в полностью автономном режиме без привязки к внешним продуктовым репозиториям.
                    </div>
                </div>
            """,
                unsafe_allow_html=True,
            )
        else:
            proj_dir = Path(active_project_path)
            tasks_file = proj_dir / "docs/product/tasks.json"
            if tasks_file.is_file():
                try:
                    tasks_data = json.loads(tasks_file.read_text(encoding="utf-8-sig"))
                    tasks_list = tasks_data.get("tasks", [])
                    st.markdown(f"**Проект:** `{proj_dir.name}` ({len(tasks_list)} задач)")
                    for t in tasks_list[:8]:
                        st.markdown(f"- **{t.get('key')}**: {t.get('title', '')}")
                except Exception as ex:
                    st.error(f"Ошибка чтения задач: {ex}")

    with tab_sandbox:
        st.markdown("<div style='font-size:13px; font-weight:700; color:#F8FAFC; margin-bottom:6px;'>🧪 Экспресс-тест компонентов роя</div>", unsafe_allow_html=True)

        t_col1, t_col2 = st.columns(2)
        with t_col1:
            if st.button("Проверить Swarm Scout", key="btn_test_scout", use_container_width=True):
                with st.spinner("Запрос к swarm-scout..."):
                    if swarm_session:
                        out = swarm_session.call_omniroute_combo("Ping", combo="swarm-scout")
                        st.success(f"Scout OK: {out[:60]}")
            if st.button("Проверить Swarm Coder", key="btn_test_coder", use_container_width=True):
                with st.spinner("Запрос к swarm-coder (Thinking 10k)..."):
                    if swarm_session:
                        out = swarm_session.call_omniroute_combo("Say OK", combo="swarm-coder")
                        st.success(f"Coder OK: {out[:60]}")

        with t_col2:
            if st.button("Проверить Claude Code CLI", key="btn_test_claude", use_container_width=True):
                with st.spinner("Вызов claude.cmd..."):
                    if swarm_session:
                        res = swarm_session.call_claude_cli("Respond with CLAUDE_OK")
                        if res["success"]:
                            st.success(f"Claude OK: {res['stdout'][:60]}")
                        else:
                            st.error(f"Claude Error: {res['stderr'][:100]}")
            if st.button("Проверить Debian Node", key="btn_test_deb", use_container_width=True):
                with st.spinner("Команда на Debian..."):
                    if swarm_session:
                        res = swarm_session.call_debian_compute("hostname", session_id="sandbox")
                        st.success(f"Debian OK: {res.get('stdout', '').strip()}")
