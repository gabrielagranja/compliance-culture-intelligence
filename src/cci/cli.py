"""Command line entry points.

    cci load --manifest <manifest.yaml> --data <file.csv> [--data-root data]
    cci validate --contract <manifest.yaml> --data <file.csv> [--output result.json]
    cci indicator --manifest <manifest.yaml> --data <file.csv> --evaluation <evaluation.yaml>
    cci eda --manifest <manifest.yaml> --data <file.csv|file.sav> [--out data/eda]
    cci train --config models/harassment-v1.yaml --manifest <manifest.yaml> --data <file.sav> --evaluation <evaluation.yaml>
    cci pulse [--seed N] [--dont-know separate_over_received|hidden] [--dimension-method pooled|mean_of_questions]
    cci ask "<question>" [--policies policies] [--threshold N]
    cci assistant-eval [--cases evaluation/policy-assistant/cases.yaml] [--threshold N]
    cci serve [--port 8787] [--generator extractive|ollama|claude|openai]
    cci hypotheses-eval --generator claude --model claude-sonnet-5-5 [--limit 6] [--max-cost-usd 0.5] [--judge]
    cci export-panel [--out shared/panel]

``load`` stores an immutable raw copy and prints its load record.
``validate`` exits with 0 when validation passes and 1 when it is blocking.
``indicator`` loads, builds the validated layer and writes one traceable
report per indicator declared in the manifest; it exits with 1 when the
source is not approved or validation blocks.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from cci.contract import load_contract
from cci.evaluation import IntegrityError, load_evaluation
from cci.indicators import IndicatorError
from cci.ingest import load_raw
from cci.report import build_indicator_report, source_participation, write_indicator_report
from cci.storage import DEFAULT_DATA_ROOT, DataLayout
from cci.transform import build_validated
from cci.validation import ValidationFailed, validate_csv


def _load(args: argparse.Namespace) -> int:
    evaluation = load_evaluation(args.evaluation)
    result = load_raw(args.data, args.manifest, DataLayout(args.data_root), encoding=args.encoding, evaluation=evaluation)
    print(json.dumps(result.to_dict(), ensure_ascii=False, indent=2))
    _print_integrity(evaluation, result.raw_sha256)
    print(f"Raw copy: {result.raw_path}")
    return 0


def _print_integrity(evaluation, sha256: str) -> None:
    if evaluation.approved_file_sha256:
        print(f"Integrity: SHA-256 {sha256} matches the evaluated file.")
    else:
        print("Integrity: the evaluation declares no file hash (candidate source).")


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


def _indicator(args: argparse.Namespace) -> int:
    layout = DataLayout(args.data_root)
    evaluation = load_evaluation(args.evaluation)
    load = load_raw(args.data, args.manifest, layout, encoding=args.encoding, evaluation=evaluation)
    _print_integrity(evaluation, load.raw_sha256)
    try:
        dataset = build_validated(load, layout, encoding=args.encoding)
    except ValidationFailed as exc:
        print(f"Validation blocks the calculation: {exc.result.summary()}")
        return 1
    if not dataset.manifest.indicators:
        print("The manifest declares no indicators.")
        return 1
    print(f"Validated data: {dataset.reference} ({dataset.validation.rows_valid} records)")
    print(f"Source participation: {source_participation(dataset).message}")
    for definition in dataset.manifest.indicators:
        try:
            report = build_indicator_report(dataset, definition, evaluation)
        except IndicatorError as exc:
            print(f"Indicator '{definition.indicator_id}' not calculated: {exc}")
            return 1
        path = write_indicator_report(report, layout)
        print(f"{definition.indicator_id}: {report['indicator']['summary']}")
        print(f"  Report: {path}")
    return 0


def _eda(args: argparse.Namespace) -> int:
    from cci.eda import DEFAULT_EDA_ROOT, run_eda  # lazy: matplotlib is only needed here

    layout = DataLayout(args.data_root)
    load = load_raw(args.data, args.manifest, layout, encoding=args.encoding)
    try:
        dataset = build_validated(load, layout, encoding=args.encoding)
    except ValidationFailed as exc:
        print(f"Validation blocks the analysis: {exc.result.summary()}")
        return 1
    path = run_eda(dataset, args.out or DEFAULT_EDA_ROOT)
    print(f"EDA report: {path}")
    return 0


def _pulse(args: argparse.Namespace) -> int:
    from cci.pulse import DimensionMethod, DontKnowMode, PulseConfig, run_pulse

    config = PulseConfig(DontKnowMode(args.dont_know), DimensionMethod(args.dimension_method))
    run = run_pulse(seed=args.seed, config=config, layout=DataLayout(args.data_root))
    company = run.output["company"]
    print(f"Simulated Pulse responses: {run.extra['responses']} ({run.output['questionnaire_version']})")
    if company["status"] == "published":
        print(f"Company participation: {company['participation_percent']:.1f} %")
    for area in run.output["areas"]:
        detail = f"{area['participation_percent']:.1f} % participation" if area["status"] == "published" else area["reason"]
        print(f"  {area['label']}: {area['status']} ({detail})")
    print(f"Panel output: {run.output_path}")
    if args.export:
        Path(args.export).parent.mkdir(parents=True, exist_ok=True)
        Path(args.export).write_text(
            json.dumps(run.output, ensure_ascii=False, indent=2, default=float) + "\n", encoding="utf-8", newline="\n"
        )
        print(f"Exported for the frontend: {args.export}")
    return 0


def _train(args: argparse.Namespace) -> int:
    from cci.model import DEFAULT_MODEL_ROOT, ModelError, load_model_config, run_training  # lazy: scikit-learn

    config = load_model_config(args.config)
    evaluation = load_evaluation(args.evaluation)
    layout = DataLayout(args.data_root)
    load = load_raw(args.data, args.manifest, layout, encoding=args.encoding, evaluation=evaluation)
    try:
        dataset = build_validated(load, layout, encoding=args.encoding)
        result = run_training(dataset, evaluation, config, args.out or DEFAULT_MODEL_ROOT)
    except ValidationFailed as exc:
        print(f"Validation blocks the training: {exc.result.summary()}")
        return 1
    except ModelError as exc:
        print(f"Training not run: {exc}")
        return 1
    test = result.test
    print(f"Selected model: {result.selected} (threshold {result.threshold:.3f})")
    print(f"Test PR-AUC {test['pr_auc']:.3f} vs baseline {test['baseline_pr_auc']:.3f}; ROC-AUC {test['roc_auc']:.3f}")
    print(f"Report: {result.directory / 'report.md'}")
    return 0


def _model_notices(args: argparse.Namespace) -> int:
    from cci.model_report import backfill_notices  # lazy: matplotlib and scikit-learn

    calibration = backfill_notices(args.run, args.train_positives)
    print(f"Brier {calibration['brier']:.4f} vs reference {calibration['brier_reference']:.4f} "
          f"(skill score {calibration['brier_skill_score']:.2f}); mean probability {calibration['mean_probability']:.3f} "
          f"vs observed {calibration['observed_rate']:.3f}. Discrimination metrics unchanged; now run `cci export-panel`.")
    return 0


def _export_panel(args: argparse.Namespace) -> int:
    from cci.panel import PanelError, export_panel

    try:
        paths = export_panel(args.out, args.data_root, args.sources)
    except PanelError as exc:
        print(f"Panel not exported: {exc}")
        return 1
    for path in paths:
        print(f"Exported for the frontend: {path}")
    return 0


def _generator(args: argparse.Namespace):
    """None for the extractive baseline; a checked local model otherwise."""
    if args.generator == "extractive":
        return None
    if args.generator == "claude":
        from cci.llm_claude import ClaudeGenerator as Generator
    elif args.generator == "openai":
        from cci.llm_openai import OpenAIGenerator as Generator
    else:
        from cci.llm import OllamaGenerator as Generator
    generator = Generator(model=args.model)
    generator.check()
    return generator


def _ask(args: argparse.Namespace) -> int:
    from cci.assistant import Assistant, AssistantError
    from cci.llm import OllamaError

    try:
        reply = Assistant.default(args.policies, args.threshold, _generator(args)).ask(args.question)
    except (AssistantError, OllamaError) as exc:
        print(f"Question not processed: {exc}")
        return 1
    print(json.dumps(reply, ensure_ascii=False, indent=2))
    return 0


def _assistant_eval(args: argparse.Namespace) -> int:
    from cci.assistant_eval import run_evaluation
    from cci.llm import OllamaError

    try:
        generator = _generator(args)
    except OllamaError as exc:
        print(f"Evaluation not run: {exc}")
        return 1
    run = run_evaluation(args.cases, args.policies, args.threshold, args.out, generator)
    summary, versions = run.report["summary"], run.report["versions"]
    print(f"Threshold {versions['threshold']:g} ({'calibrated' if versions['threshold_calibrated_on_non_reserved_cases'] else 'given'})")
    for name in ("all", "calibration", "reserved"):
        s = summary[name]
        print(f"  {name}: {s['correct']}/{s['cases']} correct · unsupported answers {s['unsupported_answers']} · wrong citations {s['wrong_citations']}")
    print(f"Report: {run.directory / 'report.md'}")
    return 0


def _hypotheses_eval(args: argparse.Namespace) -> int:
    from cci.hypotheses_eval import estimate_cost, run_evaluation, write_report
    from cci.llm import LLMError

    model = None if args.generator == "ollama" else (args.model or {"claude": "claude-sonnet-5-5"}.get(args.generator))
    calls = args.limit * (2 if args.judge else 1)
    estimate = estimate_cost(model, calls)
    if estimate is None:
        print(f"Evaluation not run: no published price for {model!r}, so the cost cannot be bounded.")
        return 1
    print(f"Upper cost estimate: {estimate:.4f} USD for {calls} calls (limit {args.max_cost_usd} USD)")
    if estimate > args.max_cost_usd:
        print("Evaluation not run: the estimate exceeds --max-cost-usd.")
        return 1
    try:
        generator = _generator(argparse.Namespace(generator=args.generator, model=model or args.model))
    except LLMError as exc:
        print(f"Evaluation not run (no authorised credentials or model): {exc}")
        return 1
    report = run_evaluation(generator, args.limit, judge=generator if args.judge else None, kind="REAL")
    folder = write_report(report, args.out)
    s = report["summary"]
    print(f"{s['accepted']}/{s['claims']} claims accepted · {s['drafts_created']} drafts · cost {s['cost_usd']} USD")
    print(f"Report: {folder / 'report.md'}")
    return 0


def _serve(args: argparse.Namespace) -> int:
    from cci.assistant import Assistant
    from cci.llm import LLMError
    from cci.server import API_PATH, make_server

    try:
        assistant = Assistant.default(args.policies, args.threshold, _generator(args))
    except LLMError as exc:
        print(f"Server not started: {exc}")
        return 1
    server = make_server(assistant, args.host, args.port)
    print(f"Documentary assistant ({assistant.generator.name}) on http://{args.host}:{args.port}{API_PATH}")
    print("Questions and answers are not logged. Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


def _pilot_database(args: argparse.Namespace) -> Path:
    from cci.pilot import default_database_path, load_scenario

    if args.db:
        return Path(args.db)
    scenario = load_scenario(args.scenario)
    return default_database_path(DataLayout(args.data_root), scenario["version"], args.seed or scenario["seed"])


def _pilot(args: argparse.Namespace) -> int:
    from cci.pilot import generate

    result = generate(_pilot_database(args), args.scenario, args.seed)
    print(f"Synthetic pilot database: {result.path}")
    print(f"Scenario {result.scenario_version} · seed {result.seed} · {result.generator_version} · sha256 {result.digest[:12]}")
    return 0


def _api(args: argparse.Namespace) -> int:
    import uvicorn

    from cci.api import API_PREFIX, create_app
    from cci.llm import LLMError
    from cci.pilot import PilotError

    generator = judge = None
    if args.hypotheses_generator != "none":
        try:
            generator = _generator(argparse.Namespace(generator=args.hypotheses_generator, model=args.hypotheses_model))
            judge = generator if args.judge else None
        except LLMError as exc:
            print(f"Model hypotheses disabled, deterministic hypotheses kept: {exc}")
    try:
        copilot_generator = None
        if args.copilot_generator != "extractive":
            try:
                copilot_generator = _generator(argparse.Namespace(generator=args.copilot_generator, model=args.copilot_model))
            except LLMError as exc:
                print(f"Copilot model disabled, extractive mode kept: {exc}")
        app = create_app(_pilot_database(args), generator=generator, judge=judge, copilot_generator=copilot_generator)
    except PilotError as exc:
        print(f"API not started: {exc}")
        return 1
    print(f"Consultancy API (demo identity, synthetic data) on http://{args.host}:{args.port}{API_PREFIX}")
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="cci")
    commands = parser.add_subparsers(dest="command", required=True)

    load = commands.add_parser("load", help="Store an immutable raw copy with its manifest.")
    load.add_argument("--manifest", type=Path, required=True)
    load.add_argument("--data", type=Path, required=True)
    load.add_argument("--evaluation", type=Path, required=True, help="The file must be the one this evaluation reviewed")
    load.add_argument("--data-root", type=Path, default=DEFAULT_DATA_ROOT)
    load.add_argument("--encoding", default="utf-8")
    load.set_defaults(handler=_load)

    validate = commands.add_parser("validate", help="Validate a CSV against a data contract.")
    validate.add_argument("--contract", type=Path, required=True)
    validate.add_argument("--data", type=Path, required=True)
    validate.add_argument("--encoding", default="utf-8")
    validate.add_argument("--output", type=Path)
    validate.set_defaults(handler=_validate)

    indicator = commands.add_parser("indicator", help="Compute the manifest indicators with full traceability.")
    indicator.add_argument("--manifest", type=Path, required=True)
    indicator.add_argument("--data", type=Path, required=True)
    indicator.add_argument("--evaluation", type=Path, required=True)
    indicator.add_argument("--data-root", type=Path, default=DEFAULT_DATA_ROOT)
    indicator.add_argument("--encoding", default="utf-8")
    indicator.set_defaults(handler=_indicator)

    eda = commands.add_parser("eda", help="Write the exploratory analysis report of a source.")
    eda.add_argument("--manifest", type=Path, required=True)
    eda.add_argument("--data", type=Path, required=True)
    eda.add_argument("--data-root", type=Path, default=DEFAULT_DATA_ROOT)
    eda.add_argument("--out", type=Path, help="Report root (default: data/eda)")
    eda.add_argument("--encoding", default="utf-8")
    eda.set_defaults(handler=_eda)

    pulse = commands.add_parser("pulse", help="Simulate the Pulse demo responses and write the panel output.")
    pulse.add_argument("--seed", type=int, default=20261203)
    pulse.add_argument("--dont-know", default="separate_over_received", choices=["separate_over_received", "hidden"])
    pulse.add_argument("--dimension-method", default="pooled", choices=["pooled", "mean_of_questions"])
    pulse.add_argument("--data-root", type=Path, default=DEFAULT_DATA_ROOT)
    pulse.add_argument("--export", type=Path, help="Also write the aggregated output here (e.g. shared/pulse/demo-aggregated.json)")
    pulse.set_defaults(handler=_pulse)

    from cci.assistant import DEFAULT_POLICIES_DIR, DEFAULT_THRESHOLD
    from cci.assistant_eval import DEFAULT_CASES, DEFAULT_EVAL_ROOT

    ask = commands.add_parser("ask", help="Ask the documentary assistant about the sample policies.")
    ask.add_argument("question")
    ask.add_argument("--policies", type=Path, default=DEFAULT_POLICIES_DIR)
    ask.add_argument("--threshold", type=float, default=DEFAULT_THRESHOLD)
    ask.add_argument("--generator", choices=["extractive", "ollama", "claude", "openai"], default="extractive")
    ask.add_argument("--model", help="Model id (defaults: CCI_OLLAMA_MODEL, CCI_CLAUDE_MODEL or CCI_OPENAI_MODEL)")
    ask.set_defaults(handler=_ask)

    assistant_eval = commands.add_parser("assistant-eval", help="Evaluate the documentary assistant.")
    assistant_eval.add_argument("--cases", type=Path, default=DEFAULT_CASES)
    assistant_eval.add_argument("--policies", type=Path, default=DEFAULT_POLICIES_DIR)
    assistant_eval.add_argument("--threshold", type=float, help="Fixed threshold (default: calibrate on non-reserved cases)")
    assistant_eval.add_argument("--out", type=Path, default=DEFAULT_EVAL_ROOT)
    assistant_eval.add_argument("--generator", choices=["extractive", "ollama", "claude", "openai"], default="extractive")
    assistant_eval.add_argument("--model", help="Model id (defaults: CCI_OLLAMA_MODEL, CCI_CLAUDE_MODEL or CCI_OPENAI_MODEL)")
    assistant_eval.set_defaults(handler=_assistant_eval)

    from cci.hypotheses_eval import DEFAULT_OUT

    hypotheses_eval = commands.add_parser("hypotheses-eval", help="Bounded evaluation of model hypotheses on synthetic data.")
    hypotheses_eval.add_argument("--generator", choices=["ollama", "claude", "openai"], default="claude")
    hypotheses_eval.add_argument("--model", help="Model id (claude default: claude-sonnet-5-5)")
    hypotheses_eval.add_argument("--limit", type=int, default=6, help="Insights to evaluate (one call each)")
    hypotheses_eval.add_argument("--judge", action="store_true", help="Also run the support judge (one more call each)")
    hypotheses_eval.add_argument("--max-cost-usd", type=float, default=0.5)
    hypotheses_eval.add_argument("--out", type=Path, default=DEFAULT_OUT)
    hypotheses_eval.set_defaults(handler=_hypotheses_eval)

    serve = commands.add_parser("serve", help="Serve the documentary assistant API for the frontend.")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8787)
    serve.add_argument("--policies", type=Path, default=DEFAULT_POLICIES_DIR)
    serve.add_argument("--threshold", type=float, default=DEFAULT_THRESHOLD)
    serve.add_argument("--generator", choices=["extractive", "ollama", "claude", "openai"], default="extractive")
    serve.add_argument("--model", help="Model id (defaults: CCI_OLLAMA_MODEL, CCI_CLAUDE_MODEL or CCI_OPENAI_MODEL)")
    serve.set_defaults(handler=_serve)

    from cci.pilot import SCENARIO_PATH

    for name, handler, text in (
        ("pilot", _pilot, "Generate the synthetic consultancy pilot database (SQLite)."),
        ("api", _api, "Serve the consultancy API over the pilot database (demo identity)."),
    ):
        command = commands.add_parser(name, help=text)
        command.add_argument("--scenario", type=Path, default=SCENARIO_PATH)
        command.add_argument("--seed", type=int, help="Default: the scenario seed")
        command.add_argument("--data-root", type=Path, default=DEFAULT_DATA_ROOT)
        command.add_argument("--db", type=Path, help="Database file (default: under data/pulse_simulated/pilot)")
        if name == "api":
            command.add_argument("--host", default="127.0.0.1")
            command.add_argument("--port", type=int, default=8788)
            command.add_argument("--hypotheses-generator", choices=["none", "ollama", "claude", "openai"], default="none",
                                 help="Model for proposed hypotheses (task 4.3); none keeps the deterministic ones")
            command.add_argument("--hypotheses-model", help="Model id for the hypotheses generator")
            command.add_argument("--judge", action="store_true", help="Also ask the model to check each claim's support")
            command.add_argument("--copilot-generator", choices=["extractive", "ollama", "claude", "openai"],
                                 default="extractive", help="Model for the copilot's policy answers (7.1)")
            command.add_argument("--copilot-model", help="Model id for the copilot (ollama default: qwen2.5:7b-instruct)")
        command.set_defaults(handler=handler)

    train = commands.add_parser("train", help="Train and evaluate the harassment factor model.")
    train.add_argument("--config", type=Path, required=True)
    train.add_argument("--manifest", type=Path, required=True)
    train.add_argument("--data", type=Path, required=True)
    train.add_argument("--evaluation", type=Path, required=True)
    train.add_argument("--data-root", type=Path, default=DEFAULT_DATA_ROOT)
    train.add_argument("--out", type=Path, help="Model runs root (default: data/models)")
    train.add_argument("--encoding", default="utf-8")
    train.set_defaults(handler=_train)

    notices = commands.add_parser("model-notices", help="Add calibration and sample-size notices to a model run without retraining.")
    notices.add_argument("--run", type=Path, required=True, help="Model run directory (data/models/<run_id>)")
    notices.add_argument("--train-positives", type=int, required=True,
                         help="Positives in the training split (aggregate count; see docs/model/harassment-v1-evaluacion.md)")
    notices.set_defaults(handler=_model_notices)

    from cci.panel import PANEL_DIR, SOURCES_DIR

    export = commands.add_parser("export-panel", help="Export aggregated public indicators and the model summary for the frontend.")
    export.add_argument("--data-root", type=Path, default=DEFAULT_DATA_ROOT)
    export.add_argument("--sources", type=Path, default=SOURCES_DIR)
    export.add_argument("--out", type=Path, default=PANEL_DIR)
    export.set_defaults(handler=_export_panel)

    args = parser.parse_args(argv)
    try:
        return args.handler(args)
    except IntegrityError as exc:
        print(f"Integrity check failed, nothing was written: {exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
