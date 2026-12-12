"""Verify Debian 13 4-slot limit enforcement."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "control-center"))
import swarm_session

def test_four_slot_limit():
    print("=== Test: Debian 13 4-Slot Concurrency Limit ===")
    slot_mgr = swarm_session.DebianSlotManager()
    
    # Clean any stale test slots
    slot_mgr.save_slots({"max_slots": 4, "active_slots": {}})

    slots_acquired = []
    try:
        # Acquire 4 slots
        for i in range(1, 5):
            slot_num = slot_mgr.acquire_slot(f"session-{i}", f"task-{i}", f"job-{i}")
            slots_acquired.append(slot_num)
            print(f"Acquired slot {slot_num}")

        status = slot_mgr.status()
        print(f"Status after 4 acquires: {status['used_slots']}/{status['max_slots']}")
        assert status["used_slots"] == 4, f"Expected 4 active slots, got {status['used_slots']}"

        # Try to acquire a 5th slot - must fail after timeout!
        print("Attempting to acquire 5th slot (must timeout and raise)...")
        blocked = False
        try:
            slot_mgr.acquire_slot("session-5", "task-5", "job-5", wait_timeout=1.0)
        except RuntimeError as e:
            blocked = True
            print(f"Correctly blocked: {e}")

        assert blocked, "5th slot acquisition should have failed!"

    finally:
        # Release all acquired slots
        for s in slots_acquired:
            slot_mgr.release_slot(s)
            print(f"Released slot {s}")

    status_final = slot_mgr.status()
    print(f"Final status: {status_final['used_slots']}/{status_final['max_slots']}")
    assert status_final["used_slots"] == 0, "All slots must be freed"
    print("=== 4-SLOT CONCURRENCY TEST PASSED ===")

if __name__ == "__main__":
    test_four_slot_limit()
