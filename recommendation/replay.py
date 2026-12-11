"""Run a dataset replay from a terminal or scheduler."""

import argparse
import logging
import os
from datetime import datetime
from pathlib import Path

from .pipeline import IST, run_replay
from .store import store_from_env


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=Path(os.getenv(
        "NXT24_DATASET_DIR", str(Path.home() / "Downloads" / "OneDrive_1_12-10-2026")
    )))
    parser.add_argument("--database", type=Path, default=None,
                        help="Save to this local SQLite file instead of the configured store "
                             "(default: NXT24_STORE, which is DynamoDB + S3 on AWS)")
    parser.add_argument("--as-of", type=datetime.fromisoformat)
    parser.add_argument("--audience", type=int, default=1000)
    args = parser.parse_args()
    if args.as_of and args.as_of.utcoffset() is None:
        parser.error("--as-of requires a time zone offset")
    if not 1 <= args.audience <= 1200000:
        parser.error("--audience must be between 1 and 1200000")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    as_of = args.as_of.astimezone(IST) if args.as_of else datetime.now(IST)
    store = args.database if args.database else store_from_env()
    result = run_replay(args.dataset, store, as_of, args.audience)
    print(f"Run {result['run_id']} saved {result['counts']['offers']} offer decisions.")


if __name__ == "__main__":
    main()
