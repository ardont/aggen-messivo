"""Test dual session parallel dispatch and slot concurrency."""
import sys
import time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "control-center"))
import swarm_session

def main():
    print("=== Test: Dual Session Parallel Dispatch ===")
    
    # 1. Initialize sessions
    sA = swarm_session.init_session("test-session-A")
    sB = swarm_session.init_session("test-session-B")
    print(f"Initialized: {sA['session_id']} and {sB['session_id']}")

    # 2. Concurrently dispatch tasks
    def run_A():
        t0 = time.time()
        res1 = swarm_session.dispatch_task(
            "test-session-A",
            "claude",
            "Summarize the value of autonomous multi-agent systems in 1 short sentence."
        )
        res2 = swarm_session.dispatch_task(
            "test-session-A",
            "debian",
            "echo TEST_A_DEBIAN_OK && uname -n"
        )
        return ("A", time.time() - t0, res1, res2)

    def run_B():
        t0 = time.time()
        res1 = swarm_session.dispatch_task(
            "test-session-B",
            "coder",
            "Write a python one-liner to check if a string is a palindrome."
        )
        res2 = swarm_session.dispatch_task(
            "test-session-B",
            "debian",
            "echo TEST_B_DEBIAN_OK && date -u"
        )
        return ("B", time.time() - t0, res1, res2)

    t_all = time.time()
    with ThreadPoolExecutor(max_workers=2) as pool:
        fA = pool.submit(run_A)
        fB = pool.submit(run_B)
        outA = fA.result()
        outB = fB.result()
    total_sec = time.time() - t_all

    print(f"Parallel execution completed in {total_sec:.2f}s total.")
    print(f"  Session A: {outA[1]:.2f}s | Claude output: {outA[2]['result'][:70]}...")
    print(f"  Session B: {outB[1]:.2f}s | Coder output:  {outB[2]['result'][:70]}...")
    print(f"  Session A Debian: {outA[3]['result'].strip()}")
    print(f"  Session B Debian: {outB[3]['result'].strip()}")

    # 3. Verify session states
    stA = swarm_session.get_session_state("test-session-A")
    stB = swarm_session.get_session_state("test-session-B")
    assert len(stA["completed_tasks"]) == 2, f"Expected 2 tasks in A, got {len(stA['completed_tasks'])}"
    assert len(stB["completed_tasks"]) == 2, f"Expected 2 tasks in B, got {len(stB['completed_tasks'])}"

    # 4. Verify slot manager state
    slot_stat = swarm_session.DebianSlotManager().status()
    print(f"Debian Slot Status: {slot_stat['used_slots']}/{slot_stat['max_slots']} slots active (all freed cleanly).")
    assert slot_stat["used_slots"] == 0, f"Expected 0 active slots, got {slot_stat['used_slots']}"

    print("=== DUAL SESSION TEST PASSED ===")

if __name__ == "__main__":
    main()
