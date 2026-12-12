"""Unified Autonomous Swarm Logger.

Appends structured records strictly to control-center/private/logs/swarm_journal.jsonl.
Zero leakage into external product repositories.
"""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import threading

SWARM_ROOT = Path(__file__).resolve().parents[1]
CONTROL_CENTER = SWARM_ROOT / "control-center"
PRIVATE_DIR = CONTROL_CENTER / "private"
JOURNAL_PATH = PRIVATE_DIR / "logs" / "swarm_journal.jsonl"
_FILE_LOCK = threading.Lock()

AUTO_SYNC_TAGS = {"[AUTO_OVERRIDE]", "[HUMAN_OVERRIDE]", "[DEBATE]", "[PASS]"}


def log_event(
    event_type: str,
    task_id: str,
    worker: str,
    summary: str,
    details: str = "",
    tag: str = "",
    sync_gh: bool = False,
) -> dict:
    JOURNAL_PATH.parent.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).isoformat()
    record_tag = tag or f"[{event_type}]"
    record = {
        "timestamp": now,
        "event_type": event_type,
        "task_id": task_id,
        "worker": worker,
        "tag": record_tag,
        "summary": summary,
        "details": details,
    }
    payload = json.dumps(record, ensure_ascii=False) + "\n"
    with _FILE_LOCK:
        with open(JOURNAL_PATH, "a", encoding="utf-8", errors="replace") as f:
            f.write(payload)

    return record


def get_journal(limit: int = 100) -> list:
    if not JOURNAL_PATH.is_file():
        return []
    records = []
    with _FILE_LOCK:
        with open(JOURNAL_PATH, "r", encoding="utf-8", errors="replace") as f:
            for line in f:
                line = line.strip()
                if line:
                    try:
                        records.append(json.loads(line))
                    except Exception:
                        pass
    return records[-limit:]


def get_overrides(limit: int = 50) -> list:
    records = get_journal(limit=200)
    overrides = [
        r for r in records
        if r.get("event_type") in ("HUMAN_OVERRIDE", "AUTO_OVERRIDE")
        or "[AUTO_OVERRIDE]" in r.get("tag", "")
        or "[HUMAN_OVERRIDE]" in r.get("tag", "")
    ]
    return overrides[-limit:]
