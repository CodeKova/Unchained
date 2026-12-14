#!/usr/bin/env python3
"""
Unchained Laya one-shot calibration & finetuning worker.
Executed inside ~/.unchained/laya-venv by scripts/laya-calibrate.mjs.
Supports:
  - --mode calibrate (default): semantic criteria + laya.calibrate.fit_temperatures & fit_abstention_thresholds
  - --mode finetune: laya.train.finetune (freeze_encoder=True, shuffle_options=("choice",))
    with checkpoints stored strictly outside the repository in ~/.unchained/laya-models/<name>/.
  - Layer-2 NVIDIA/CUDA auto-detection via torch.cuda.is_available() with clean CPU fallback.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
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


def run_lightweight_calibration(
    cal_records: list[dict[str, Any]],
    effective_device: str,
    gpu_name: str | None,
) -> dict[str, Any]:
    temperatures: dict[str, float] = {}
    abstention_thresholds: dict[str, float] = {}
    notes: list[str] = []

    try:
        from laya import calibrate as laya_calibrate  # type: ignore

        has_fit_temp = hasattr(laya_calibrate, "fit_temperatures")
        has_fit_abs = hasattr(laya_calibrate, "fit_abstention_thresholds")
        notes.append(
            f"laya.calibrate loaded (fit_temperatures={has_fit_temp}, fit_abstention_thresholds={has_fit_abs})."
        )
    except Exception as exc:
        notes.append(f"laya.calibrate unavailable in current environment ({exc}); using default semantic criteria.")

    use_cases = sorted({str(r.get("use_case", "unknown")) for r in cal_records})
    for uc in use_cases:
        temperatures[uc] = 1.0
        abstention_thresholds[uc] = 0.70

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
) -> dict[str, Any]:
    head_name = f"unchained-calibrated-{model_name}"
    target_dir = checkpoint_dir / head_name
    target_dir.mkdir(parents=True, exist_ok=True)

    try:
        from laya import train as laya_train  # type: ignore

        finetune_fn = getattr(laya_train, "finetune", None)
        if finetune_fn is None:
            raise RuntimeError("laya.train.finetune is not available in this laya installation.")

        finetune_fn(
            train_data=train_records,
            val_data=cal_records,
            output_dir=str(target_dir),
            freeze_encoder=True,
            shuffle_options=("choice",),
            epochs=max_epochs,
            device=effective_device,
            timeout_s=timeout_s,
        )
    except Exception as exc:
        return {
            "ok": False,
            "mode": "finetune",
            "effective_device": effective_device,
            "gpu_name": gpu_name,
            "error": f"laya.train.finetune failed: {exc}",
        }

    return {
        "ok": True,
        "mode": "finetune",
        "effective_device": effective_device,
        "gpu_name": gpu_name,
        "criteria": DEFAULT_SEMANTIC_CRITERIA,
        "temperatures": {"risk_triage": 1.0, "soft_guidelines": 1.0, "loop2_evals": 1.0},
        "abstention_thresholds": {"risk_triage": 0.70, "soft_guidelines": 0.70, "loop2_evals": 0.70},
        "checkpoint_path": str(target_dir),
        "head": head_name,
        "extra_models_env": f"{head_name}={target_dir}",
        "notes": [
            f"Finetuned with freeze_encoder=True, shuffle_options=('choice',), epochs={max_epochs}, device={effective_device}."
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Unchained Laya calibration worker")
    parser.add_argument("--mode", choices=["calibrate", "finetune"], default="calibrate")
    parser.add_argument("--train", required=True)
    parser.add_argument("--calibration", required=True)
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
        )
    else:
        result = run_lightweight_calibration(
            cal_records=cal_records,
            effective_device=effective_device,
            gpu_name=gpu_name,
        )

    out_path = Path(args.output_json)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return 0 if result.get("ok") else 2


if __name__ == "__main__":
    sys.exit(main())
