"""Usage: python -m cdss_worker.training fixture.json [--output result.json]."""

import argparse
import json
import sys
from pathlib import Path

from .core import TrainingInputError, train


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fixture", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    try:
        result = train(json.loads(args.fixture.read_text(encoding="utf-8")))
    except (TrainingInputError, ValueError, OSError) as error:
        print(
            json.dumps({"error": {"code": "TRAINING_INPUT_ERROR", "message": str(error)}}),
            file=sys.stderr,
        )
        return 2
    serialized = json.dumps(result, indent=2, allow_nan=False) + "\n"
    if args.output:
        args.output.write_text(serialized, encoding="utf-8")
    else:
        print(serialized, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
