"""Command line entry points.

    python -m cci.cli validate --contract <contract.yaml> --data <file.csv> [--output result.json]

Exit code is 0 when validation passes and 1 when it is blocking.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from cci.contract import load_contract
from cci.validation import validate_csv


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
