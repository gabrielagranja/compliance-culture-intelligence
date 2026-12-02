"""Command line entry points.

    cci load --manifest <manifest.yaml> --data <file.csv> [--data-root data]
    cci validate --contract <manifest.yaml> --data <file.csv> [--output result.json]

``load`` stores an immutable raw copy and prints its load record.
``validate`` exits with 0 when validation passes and 1 when it is blocking.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from cci.contract import load_contract
from cci.ingest import load_raw
from cci.storage import DEFAULT_DATA_ROOT, DataLayout
from cci.validation import validate_csv


def _load(args: argparse.Namespace) -> int:
    result = load_raw(args.data, args.manifest, DataLayout(args.data_root), encoding=args.encoding)
    print(json.dumps(result.to_dict(), ensure_ascii=False, indent=2))
    print(f"Raw copy: {result.raw_path}")
    return 0


def _validate(args: argparse.Namespace) -> int:
    contract = load_contract(args.contract)
    result = validate_csv(args.data, contract, encoding=args.encoding)
    payload = json.dumps(result.to_dict(), ensure_ascii=False, indent=2)
    if args.output:
        Path(args.output).parent.mkdir(parents=True, exist_ok=True)
        Path(args.output).write_text(payload + "\n", encoding="utf-8")
    print(result.summary())
    if not args.output and result.blocking:
        print(payload)
    return 1 if result.blocking else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="cci")
    commands = parser.add_subparsers(dest="command", required=True)

    load = commands.add_parser("load", help="Store an immutable raw copy with its manifest.")
    load.add_argument("--manifest", type=Path, required=True)
    load.add_argument("--data", type=Path, required=True)
    load.add_argument("--data-root", type=Path, default=DEFAULT_DATA_ROOT)
    load.add_argument("--encoding", default="utf-8")
    load.set_defaults(handler=_load)

    validate = commands.add_parser("validate", help="Validate a CSV against a data contract.")
    validate.add_argument("--contract", type=Path, required=True)
    validate.add_argument("--data", type=Path, required=True)
    validate.add_argument("--encoding", default="utf-8")
    validate.add_argument("--output", type=Path)
    validate.set_defaults(handler=_validate)

    args = parser.parse_args(argv)
    return args.handler(args)


if __name__ == "__main__":
    sys.exit(main())
