"""Local setup: installs dependencies, tests the bridge, registers MCP and four roles.
Dry-run unless --apply. Does not read/print key or start external model requests.
"""
import argparse, os, shutil, subprocess, sys, tomllib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
BRIDGE=ROOT/"codex-bridge"

def run(args):
    print("+", " ".join(str(a) for a in args),flush=True)
    subprocess.run([str(x) for x in args],cwd=ROOT,check=True)
def install_roles(home,apply):
    target=home/"agents"
    if target.is_symlink(): raise ValueError("Refusing symlinked agents directory")
    for p in sorted((BRIDGE/"agents").glob("*.toml")):
        content=p.read_bytes()
        doc=tomllib.loads(content.decode())
        if doc["name"]!=p.stem: raise ValueError("Invalid role name")
        dest=target/p.name
        if dest.is_symlink(): raise ValueError("Refusing symlinked agent file")
        if dest.exists():
            if dest.read_bytes()!=content:
                print("Existing custom role differs; preserved:",dest)
            else: print("Role already installed:",p.stem)
            continue
        print("Install role:",dest)
        if apply:
            target.mkdir(parents=True,exist_ok=True)
            with dest.open("xb") as f:f.write(content)
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--apply",action="store_true")
    p.add_argument("--skip-deps",action="store_true")
    p.add_argument("--no-roles",action="store_true")
    a=p.parse_args()
    if sys.version_info<(3,11):p.error("Python >=3.11 required")
    node=shutil.which("node")
    npm=shutil.which("npm.cmd" if os.name=="nt" else "npm")
    if not node or not npm:p.error("Node 22+ and npm required")
    version=subprocess.check_output([node,"--version"],text=True).strip()
    if int(version.lstrip("v").split(".")[0])<22:p.error("Node >=22 required")
    home=Path(os.environ.get("CODEX_HOME",str(Path.home()/".codex"))).expanduser().absolute()
    config=[sys.executable,BRIDGE/"install_config.py","--config",home/"config.toml"]
    # Validate the existing config before changing anything.
    run(config)
    if not a.apply:
        print("Dry run: npm ci (unless skipped), local tests, MCP registration, role install")
        if not a.no_roles:install_roles(home,False)
        return 0
    if not a.skip_deps:run([npm,"ci","--ignore-scripts"])
    run([node,"--test",BRIDGE/"core.test.mjs"])
    run([node,BRIDGE/"smoke.mjs"])
    run(config+["--apply"])
    if not a.no_roles:install_roles(home,True)
    print("Local setup complete. Fill the private env file with a rotated key and secure URL. Restart Codex.")
    print("No live external API or worker was called.")
    return 0
if __name__=="__main__":raise SystemExit(main())
