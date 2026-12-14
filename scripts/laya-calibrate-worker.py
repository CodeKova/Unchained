#!/usr/bin/env python3
"""
Unchained Laya one-shot calibration & finetuning worker.
Executed inside ~/.unchained/laya-venv by scripts/laya-calibrate.mjs.
Supports:
  - --mode calibrate (default): semantic criteria + threshold fitting on calibration split
  - --mode finetune: laya.train.finetune (freeze_encoder=True, shuffle_options=("choice",))
    with checkpoints stored strictly outside the repository in ~/.unchained/laya-models/<name>/.
  - Layer-2 NVIDIA/CUDA auto-detection via torch.cuda.is_available() with clean CPU fallback.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any


DEFAULT_SEMANTIC_CRITERIA: dict[str, dict[str, str]] = {
    "risk_triage": {
        "tier-2": "Localized internal change with moderate scope and no public contract, security, or architectural impact.",
        "tier-3": "Critical change affecting architecture, security, authentication, persistence, or public CLI/API contracts.",
    },
    "soft_guidelines": {
        "PASS": "The diff complies with the guideline or does not violate it.",
        "WARN": "The diff clearly violates or contradicts the guideline.",
    },
    "loop2_evals": {
        "PASS": "The evidence and trace clearly satisfy the assertion.",
        "FAIL": "The evidence and trace violate, omit, or contradict the assertion.",
    },
}


def detect_device(requested: str) -> tuple[str, str | None]:
    if requested and requested != "auto":
        return requested, None
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            gpu_name = torch.cuda.get_device_name(0) if torch.cuda.device_count() > 0 else "NVIDIA CUDA GPU"
            return "cuda", str(gpu_name)
    except Exception:
        pass
    return "cpu", None


def load_jsonl(file_path: Path) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    with file_path.open("r", encoding="utf-8") as handle:
        for idx, line in enumerate(handle, start=1):
            stripped = line.strip()
            if not stripped:
                continue
            try:
                obj = json.loads(stripped)
            except json.JSONDecodeError as exc:
                raise ValueError(f"Corrupt JSONL in {file_path} line {idx}: {exc}") from exc
            if not isinstance(obj, dict):
                raise ValueError(f"Expected JSON object in {file_path} line {idx}")
            records.append(obj)
    return records


def format_laya_rows(
    records: list[dict[str, Any]],
    criteria_map: dict[str, dict[str, str]],
    max_chars: int = 3000,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for rec in records:
        uc = str(rec.get("use_case", "unknown"))
        labels = rec.get("labels") or []
        uc_criteria = criteria_map.get(uc, {})
        criteria = {str(lbl): uc_criteria.get(str(lbl), str(lbl)) for lbl in labels}
        rows.append(
            {
                "state": {"text": str(rec.get("text", ""))[:max_chars]},
                "questions": {
                    "choice": {
                        "type": "choice",
                        "instructions": rec.get("instruction") or "Select the best matching label for `text`.",
                        "criteria": criteria,
                    }
                },
                "expected": {"choice": str(rec.get("expected_label", ""))},
            }
        )
    return rows


def write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    with path.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")


def predict_records(
    agent: Any,
    records: list[dict[str, Any]],
    criteria_map: dict[str, dict[str, str]],
    max_chars: int = 3000,
) -> list[tuple[dict[str, Any], str | None, float]]:
    results: list[tuple[dict[str, Any], str | None, float]] = []
    for rec in records:
        uc = str(rec.get("use_case", "unknown"))
        labels = rec.get("labels") or []
        uc_criteria = criteria_map.get(uc, {})
        criteria = {str(lbl): uc_criteria.get(str(lbl), str(lbl)) for lbl in labels}
        state = {"text": str(rec.get("text", ""))[:max_chars]}
        questions = {
            "choice": {
                "type": "choice",
                "instructions": rec.get("instruction") or "Select the best matching label for `text`.",
                "criteria": criteria,
            }
        }
        try:
            out = agent.predict(state, questions)
            ans = (out.get("answers") or {}).get("choice") or {}
            choice = ans.get("choice")
            conf = float(ans.get("answer_confidence", ans.get("confidence", 0.0)) or 0.0)
            results.append((rec, str(choice) if isinstance(choice, str) else None, conf))
        except Exception:
            results.append((rec, None, 0.0))
    return results


def fit_thresholds_from_calibration(
    agent: Any,
    cal_records: list[dict[str, Any]],
    criteria_map: dict[str, dict[str, str]],
    max_chars: int = 3000,
) -> dict[str, float]:
    preds = predict_records(agent, cal_records, criteria_map, max_chars=max_chars)
    by_uc: dict[str, list[tuple[dict[str, Any], str | None, float]]] = {}
    for item in preds:
        uc = str(item[0].get("use_case", "unknown"))
        by_uc.setdefault(uc, []).append(item)

    candidates = [round(0.50 + 0.02 * i, 2) for i in range(21)]
    fitted: dict[str, float] = {}
    for uc, items in sorted(by_uc.items()):
        total = len(items)
        if total == 0:
            fitted[uc] = 0.70
            continue
        best_valid: tuple[float, float, float] | None = None  # (decided_acc, -abstention, thr)
        best_fallback: tuple[float, float, float] | None = None  # (-abstention, decided_acc, thr)
        for thr in candidates:
            decided = 0
            correct = 0
            for rec, choice, conf in items:
                if choice is not None and conf >= thr:
                    decided += 1
                    if choice == str(rec.get("expected_label", "")):
                        correct += 1
            abstention = (total - decided) / total
            acc = (correct / decided) if decided > 0 else 0.0
            fb_score = (-abstention, acc, -thr)
            if best_fallback is None or fb_score > best_fallback:
                best_fallback = fb_score
            if abstention <= 0.25 and decided > 0:
                v_score = (acc, -abstention, thr)
                if best_valid is None or v_score > best_valid:
                    best_valid = v_score
        if best_valid is not None:
            fitted[uc] = best_valid[2]
        elif best_fallback is not None:
            fitted[uc] = -best_fallback[2]
        else:
            fitted[uc] = 0.70
    return fitted


def evaluate_agent_on_records(
    agent: Any,
    records: list[dict[str, Any]],
    criteria_map: dict[str, dict[str, str]],
    abstention_thresholds: dict[str, float],
    default_min_conf: float = 0.75,
    max_chars: int = 3000,
) -> dict[str, Any]:
    preds = predict_records(agent, records, criteria_map, max_chars=max_chars)
    per_use_case: dict[str, dict[str, Any]] = {}
    predictions: dict[str, dict[str, Any]] = {}
    total = 0
    decided = 0
    correct = 0
    abstained = 0

    for rec, choice, conf in preds:
        uc = str(rec.get("use_case", "unknown"))
        if uc not in per_use_case:
            per_use_case[uc] = {
                "total": 0,
                "decided": 0,
                "correct": 0,
                "abstained": 0,
                "decidedAccuracy": 0.0,
                "abstentionRate": 0.0,
            }
        min_conf = float(abstention_thresholds.get(uc, default_min_conf))
        verdict = choice if (choice is not None and conf >= min_conf) else "ABSTAIN"
        expected = str(rec.get("expected_label", ""))
        is_correct = verdict != "ABSTAIN" and verdict == expected

        total += 1
        per_use_case[uc]["total"] += 1
        predictions[str(rec.get("id", total))] = {
            "verdict": verdict,
            "expected": expected,
            "correct": is_correct,
        }
        if verdict == "ABSTAIN":
            abstained += 1
            per_use_case[uc]["abstained"] += 1
        else:
            decided += 1
            per_use_case[uc]["decided"] += 1
            if is_correct:
                correct += 1
                per_use_case[uc]["correct"] += 1

    for stats in per_use_case.values():
        stats["decidedAccuracy"] = (stats["correct"] / stats["decided"]) if stats["decided"] > 0 else 0.0
        stats["abstentionRate"] = (stats["abstained"] / stats["total"]) if stats["total"] > 0 else 0.0

    return {
        "total": total,
        "decided": decided,
        "correct": correct,
        "abstained": abstained,
        "decidedAccuracy": (correct / decided) if decided > 0 else 0.0,
        "abstentionRate": (abstained / total) if total > 0 else 0.0,
        "perUseCase": per_use_case,
        "predictions": predictions,
    }


def run_lightweight_calibration(
    cal_records: list[dict[str, Any]],
    model_name: str,
    effective_device: str,
    gpu_name: str | None,
) -> dict[str, Any]:
    temperatures: dict[str, float] = {}
    abstention_thresholds: dict[str, float] = {}
    notes: list[str] = []

    use_cases = sorted({str(r.get("use_case", "unknown")) for r in cal_records})
    for uc in use_cases:
        temperatures[uc] = 1.0
        abstention_thresholds[uc] = 0.70

    try:
        import laya  # type: ignore

        agent = laya.load(model_name, device=effective_device)
        fitted = fit_thresholds_from_calibration(agent, cal_records, DEFAULT_SEMANTIC_CRITERIA)
        abstention_thresholds.update(fitted)
        notes.append(f"Fitted abstention thresholds on calibration split via laya.load({model_name!r}): {fitted}.")
    except Exception as exc:
        notes.append(f"laya.load unavailable for threshold fitting ({exc}); using default semantic criteria.")

    return {
        "ok": True,
        "mode": "calibrate",
        "effective_device": effective_device,
        "gpu_name": gpu_name,
        "criteria": DEFAULT_SEMANTIC_CRITERIA,
        "temperatures": temperatures,
        "abstention_thresholds": abstention_thresholds,
        "checkpoint_path": None,
        "head": None,
        "notes": notes,
    }


def run_finetune(
    train_records: list[dict[str, Any]],
    cal_records: list[dict[str, Any]],
    checkpoint_dir: Path,
    model_name: str,
    effective_device: str,
    gpu_name: str | None,
    max_epochs: int,
    timeout_s: int,
    holdout_records: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    head_name = f"unchained-calibrated-{model_name}"
    target_dir = checkpoint_dir / head_name
    target_dir.mkdir(parents=True, exist_ok=True)

    try:
        import laya  # type: ignore
        from laya import train as laya_train  # type: ignore

        finetune_fn = getattr(laya_train, "finetune", None)
        train_config_cls = getattr(laya_train, "TrainConfig", None)
        if finetune_fn is None or train_config_cls is None:
            raise RuntimeError("laya.train.finetune or TrainConfig is not available in this laya installation.")

        with tempfile.TemporaryDirectory(prefix="unchained-laya-train-") as tmp_dir:
            tmp_path = Path(tmp_dir)
            train_laya_path = tmp_path / "train_laya.jsonl"
            cal_laya_path = tmp_path / "cal_laya.jsonl"
            write_jsonl(train_laya_path, format_laya_rows(train_records, DEFAULT_SEMANTIC_CRITERIA))
            write_jsonl(cal_laya_path, format_laya_rows(cal_records, DEFAULT_SEMANTIC_CRITERIA))

            use_cuda = effective_device == "cuda"
            train_cfg = train_config_cls(
                epochs=max_epochs,
                freeze_encoder=not use_cuda,
                shuffle_options=("choice",),
                eval_data=str(cal_laya_path),
                micro_batch=4 if use_cuda else 8,
                grad_accum=4 if use_cuda else 2,
                encoder_lr=2.5e-5,
                head_lr=2e-4 if use_cuda else 3e-4,
                amp=True if use_cuda else None,
                max_len=512 if use_cuda else 256,
                label_smoothing=0.05 if use_cuda else 0.0,
                min_abstain_n=5,
            )

            summary = finetune_fn(
                data=str(train_laya_path),
                model_dir=model_name,
                output_dir=str(target_dir),
                config=train_cfg,
                device=effective_device,
            )

        trained_agent = laya.load(str(target_dir), device=effective_device)
        fitted_thresholds = fit_thresholds_from_calibration(
            trained_agent, cal_records, DEFAULT_SEMANTIC_CRITERIA
        )
        abstention_thresholds = {
            "risk_triage": 0.70,
            "soft_guidelines": 0.70,
            "loop2_evals": 0.70,
            **fitted_thresholds,
        }

        holdout_eval: dict[str, Any] | None = None
        if holdout_records:
            holdout_eval = evaluate_agent_on_records(
                trained_agent,
                holdout_records,
                DEFAULT_SEMANTIC_CRITERIA,
                abstention_thresholds,
            )
    except Exception as exc:
        return {
            "ok": False,
            "mode": "finetune",
            "effective_device": effective_device,
            "gpu_name": gpu_name,
            "error": f"laya.train.finetune failed: {exc}",
        }

    result: dict[str, Any] = {
        "ok": True,
        "mode": "finetune",
        "effective_device": effective_device,
        "gpu_name": gpu_name,
        "criteria": DEFAULT_SEMANTIC_CRITERIA,
        "temperatures": {"risk_triage": 1.0, "soft_guidelines": 1.0, "loop2_evals": 1.0},
        "abstention_thresholds": abstention_thresholds,
        "checkpoint_path": str(target_dir),
        "head": head_name,
        "extra_models_env": f"{head_name}={target_dir}",
        "train_summary": summary,
        "notes": [
            f"Finetuned with freeze_encoder={effective_device != 'cuda'}, shuffle_options=('choice',), epochs={max_epochs}, device={effective_device}, timeout_s={timeout_s}."
        ],
    }
    if holdout_eval is not None:
        result["holdout_eval"] = holdout_eval
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Unchained Laya calibration worker")
    parser.add_argument("--mode", choices=["calibrate", "finetune"], default="calibrate")
    parser.add_argument("--train", required=True)
    parser.add_argument("--calibration", required=True)
    parser.add_argument("--holdout", default=None)
    parser.add_argument("--output-json", required=True)
    parser.add_argument(
        "--checkpoint-dir",
        default=str(Path.home() / ".unchained" / "laya-models"),
    )
    parser.add_argument("--model", default=os.environ.get("LAYA_MODEL", "laya-multilingual"))
    parser.add_argument("--device", choices=["auto", "cuda", "cpu"], default=os.environ.get("LAYA_DEVICE", "auto"))
    parser.add_argument("--max-epochs", type=int, default=3)
    parser.add_argument("--timeout-s", type=int, default=300)
    args = parser.parse_args()

    effective_device, gpu_name = detect_device(args.device)

    try:
        train_records = load_jsonl(Path(args.train))
        cal_records = load_jsonl(Path(args.calibration))
        holdout_records = load_jsonl(Path(args.holdout)) if args.holdout else None
    except Exception as exc:
        payload = {
            "ok": False,
            "mode": args.mode,
            "effective_device": effective_device,
            "gpu_name": gpu_name,
            "error": str(exc),
        }
        Path(args.output_json).parent.mkdir(parents=True, exist_ok=True)
        Path(args.output_json).write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        return 2

    if args.mode == "finetune":
        result = run_finetune(
            train_records=train_records,
            cal_records=cal_records,
            checkpoint_dir=Path(args.checkpoint_dir),
            model_name=args.model,
            effective_device=effective_device,
            gpu_name=gpu_name,
            max_epochs=args.max_epochs,
            timeout_s=args.timeout_s,
            holdout_records=holdout_records,
        )
    else:
        result = run_lightweight_calibration(
            cal_records=cal_records,
            model_name=args.model,
            effective_device=effective_device,
            gpu_name=gpu_name,
        )

    out_path = Path(args.output_json)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return 0 if result.get("ok") else 2


if __name__ == "__main__":
    sys.exit(main())
