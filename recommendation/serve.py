"""Start the dashboard and API with a chosen recommendation engine.

    python3 -m recommendation.serve                  # AgentCore (default)
    python3 -m recommendation.serve --engine local   # in-process
    python3 -m recommendation.serve --engine local --reasoning off
    python3 -m recommendation.serve --store sqlite   # keep state in runtime/nxt24.sqlite3

With --engine agentcore, the deployed runtime's own settings decide the
reasoning model (Terraform: reasoning_model_id).
"""

import argparse
import os

import uvicorn

from .reasoning import DEFAULT_REASONING_MODEL_ID
from .store import STORES
from .workflow import ENGINES


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the Nxt24 dashboard and API.")
    parser.add_argument("--engine", choices=ENGINES,
                        default=os.getenv("RECOMMENDATION_ENGINE", "").strip().lower() or "agentcore",
                        help="where recommendation decisions run (default: agentcore)")
    parser.add_argument("--reasoning", choices=("on", "off"), default="on",
                        help="local engine only: add an LLM analyst note to each decision (default: on)")
    parser.add_argument("--store", choices=STORES,
                        default=os.getenv("NXT24_STORE", "").strip().lower() or "dynamodb",
                        help="where reviews, runs and signals are kept (default: dynamodb, with runs in S3)")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8088)
    parser.add_argument("--reload", action="store_true", help="restart on code changes")
    args = parser.parse_args()

    # Set before the app module is imported so create_app() sees it (and so --reload workers inherit it).
    os.environ["RECOMMENDATION_ENGINE"] = args.engine
    os.environ["NXT24_STORE"] = args.store
    if args.reasoning == "off":
        os.environ["REASONING_MODEL_ID"] = "off"
    else:
        os.environ.setdefault("REASONING_MODEL_ID", DEFAULT_REASONING_MODEL_ID)
    reasoning = ("runtime settings" if args.engine == "agentcore"
                 else os.environ["REASONING_MODEL_ID"])
    print(f"Recommendation engine: {args.engine} · reasoning: {reasoning} · store: {args.store} · "
          f"dashboard: http://{args.host}:{args.port}/dashboard")
    uvicorn.run("recommendation.api:app", host=args.host, port=args.port, reload=args.reload)


if __name__ == "__main__":
    main()
