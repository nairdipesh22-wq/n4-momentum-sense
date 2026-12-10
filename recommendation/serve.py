"""Start the dashboard and API with a chosen recommendation engine.

    python3 -m recommendation.serve                  # AgentCore (default)
    python3 -m recommendation.serve --engine local   # in-process
"""

import argparse
import os

import uvicorn

from .workflow import ENGINES


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the Nxt24 dashboard and API.")
    parser.add_argument("--engine", choices=ENGINES,
                        default=os.getenv("RECOMMENDATION_ENGINE", "").strip().lower() or "agentcore",
                        help="where recommendation decisions run (default: agentcore)")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8088)
    parser.add_argument("--reload", action="store_true", help="restart on code changes")
    args = parser.parse_args()

    # Set before the app module is imported so create_app() sees it (and so --reload workers inherit it).
    os.environ["RECOMMENDATION_ENGINE"] = args.engine
    print(f"Recommendation engine: {args.engine} · dashboard: http://{args.host}:{args.port}/dashboard")
    uvicorn.run("recommendation.api:app", host=args.host, port=args.port, reload=args.reload)


if __name__ == "__main__":
    main()
