"""Bounded check of known vulnerabilities in the locked Python dependencies.

Reads every package pinned in ``uv.lock`` (all platforms and Python versions,
not only the current environment's) and asks ``pip-audit`` about each exact
version, against the PyPI advisory data and against OSV. Nothing is installed.

Usage: ``uv run python scripts/audit_python_deps.py`` (needs network access).
Exit code 0 when no known vulnerability is found, 1 otherwise.

Coverage limits are documented in ``docs/development-dependency-review.md``.
"""

import subprocess
import sys
import tempfile
import tomllib
from pathlib import Path

PIP_AUDIT = "pip-audit==2.9.0"
SERVICES = ("pypi", "osv")
ROOT = Path(__file__).resolve().parents[1]


def locked_pins(lock: Path) -> list[tuple[str, str]]:
    """Every registry package and version in the lock file; the project itself is skipped."""
    data = tomllib.loads(lock.read_text(encoding="utf-8"))
    pins = set()
    for package in data.get("package", []):
        if "registry" in package.get("source", {}):
            pins.add((package["name"], package["version"]))
    return sorted(pins)


def batches(pins: list[tuple[str, str]]) -> list[list[tuple[str, str]]]:
    """pip-audit refuses two versions of one package in a file: split them across files."""
    result: list[list[tuple[str, str]]] = []
    for name, version in pins:
        target = next((b for b in result if all(n != name for n, _ in b)), None)
        if target is None:
            target = []
            result.append(target)
        target.append((name, version))
    return result


def main() -> int:
    pins = locked_pins(ROOT / "uv.lock")
    failed = False
    with tempfile.TemporaryDirectory() as folder:
        for index, batch in enumerate(batches(pins)):
            requirements = Path(folder) / f"requirements-{index}.txt"
            requirements.write_text("".join(f"{n}=={v}\n" for n, v in batch), encoding="utf-8")
            for service in SERVICES:
                command = [
                    "uvx", PIP_AUDIT, "--requirement", str(requirements), "--no-deps", "--disable-pip",
                    "--strict", "--progress-spinner", "off", "--vulnerability-service", service,
                ]
                print(f"[{service}] {len(batch)} paquetes (lote {index + 1})", flush=True)
                failed |= subprocess.run(command, check=False).returncode != 0
    print(f"{len(pins)} versiones fijadas auditadas en {', '.join(SERVICES)}.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
