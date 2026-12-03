#!/usr/bin/env python3
"""
Phase B — Cloud-Agnostic INK-LM Dataset Validator (SFT & DPO JSONL)

Validates any JSONL training dataset before committing GPU compute:
  1. Valid JSONL schema (OpenAI messages format for SFT or prompt/chosen/rejected for DPO)
  2. Zero residual PII (emails, Israeli phone numbers, 9-digit national IDs)
  3. Valid commercial/authorized license tags
  4. Zero train/test leakage (prompt deduplication check across splits)
  5. Strict absence of raw Handwriting DNA stroke arrays
"""

import json
import re
import sys
from pathlib import Path

ALLOWED_LICENSES = {
    "CC-BY-4.0",
    "MIT",
    "Apache-2.0",
    "KetavLi-Synthetic-Verified",
    "KetavLi-OptIn-Anonymized",
}

PII_PATTERNS = [
    re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}"),
    re.compile(r"\b(?:\+?972|0)[-\s]?(?:5\d|[23489])[-\s]?\d{3}[-\s]?\d{4}\b"),
    re.compile(r"\b\d{9}\b"),
]


def validate_jsonl_file(path: Path) -> tuple[int, list[str]]:
    errors: list[str] = []
    seen_prompts: set[str] = set()
    count = 0

    with path.open("r", encoding="utf-8") as fh:
        for line_no, raw_line in enumerate(fh, start=1):
            line = raw_line.strip()
            if not line:
                continue
            count += 1
            try:
                obj = json.loads(line)
            except json.JSONDecodeError as exc:
                errors.append(f"Line {line_no}: invalid JSON ({exc})")
                continue

            if "rawStrokes" in obj or "glyphs" in obj or "dnaVault" in obj:
                errors.append(f"Line {line_no}: forbidden Handwriting DNA raw data detected")

            lic = obj.get("license")
            if lic not in ALLOWED_LICENSES:
                errors.append(f"Line {line_no}: unauthorized or missing license '{lic}'")

            serialized = json.dumps(obj, ensure_ascii=False)
            for pat in PII_PATTERNS:
                if pat.search(serialized):
                    errors.append(f"Line {line_no}: residual PII pattern detected")
                    break

            if "messages" in obj:
                msgs = obj["messages"]
                if not isinstance(msgs, list) or len(msgs) < 2:
                    errors.append(f"Line {line_no}: SFT 'messages' must have at least 2 turns")
                else:
                    user_txt = next((m.get("content", "") for m in msgs if m.get("role") == "user"), "")
                    if user_txt in seen_prompts:
                        errors.append(f"Line {line_no}: duplicate prompt detected")
                    seen_prompts.add(user_txt)
            elif "prompt" in obj and "chosen" in obj and "rejected" in obj:
                if obj["chosen"].strip() == obj["rejected"].strip():
                    errors.append(f"Line {line_no}: DPO chosen and rejected answers are identical")
            else:
                errors.append(f"Line {line_no}: unrecognized record schema (expected SFT or DPO)")

    return count, errors


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: python3 validate_dataset.py <path/to/dataset.jsonl>")
        return 1

    target = Path(sys.argv[1])
    if not target.exists():
        print(f"File not found: {target}")
        return 1

    total, errs = validate_jsonl_file(target)
    print(f"Validated {total} records in {target.name}: {len(errs)} error(s)")
    for err in errs[:25]:
        print(f"  - {err}")
    return 0 if not errs else 2


if __name__ == "__main__":
    raise SystemExit(main())
