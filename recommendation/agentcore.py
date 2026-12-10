"""Amazon Bedrock AgentCore Runtime entrypoint for the recommendation stage.

AgentCore Runtime runs this container on ARM64 and expects an HTTP server on
port 8080 with two routes:

- ``GET /ping`` returns the health status.
- ``POST /invocations`` receives the JSON payload sent to InvokeAgentRuntime.

The payload is the same pre-costed, rule-checked packet that
``POST /api/recommendations/evaluate`` accepts. The runtime is stateless: it
does not write the SQLite review record that the local dashboard keeps.

Set ``BEDROCK_MODEL_ID`` to let a Bedrock chat model choose among the allowed
candidates. Without it, the engine uses deterministic selection.
Set ``REASONING_MODEL_ID`` to add a short analyst note to every decision
(see ``reasoning.py``).
"""

import logging
import os
from typing import Any

from fastapi import FastAPI, HTTPException
from pydantic import ValidationError

from .agent import Selector
from .reasoning import Reasoner, reasoner_from_env
from .schemas import RecommendationInput, RecommendationOutput
from .workflow import build_recommendation_graph

logger = logging.getLogger("nxt24.agentcore")


def bedrock_selector_from_env() -> Selector | None:
    model_id = os.getenv("BEDROCK_MODEL_ID", "").strip()
    if not model_id:
        logger.info("BEDROCK_MODEL_ID not set; using deterministic selection")
        return None
    from langchain_aws import ChatBedrockConverse

    from .model import build_model_selector

    chat_model = ChatBedrockConverse(
        model=model_id,
        region_name=os.getenv("BEDROCK_REGION") or os.getenv("AWS_REGION"),
        temperature=0,
        max_tokens=1024,
    )
    logger.info("Using Bedrock model %s for candidate selection", model_id)
    return build_model_selector(chat_model)


def create_agentcore_app(selector: Selector | None = None, reasoner: Reasoner | None = None) -> FastAPI:
    workflow = build_recommendation_graph(selector, reasoner)
    app = FastAPI(title="NXT24 Recommendation · AgentCore", docs_url=None, redoc_url=None)

    @app.get("/ping")
    def ping() -> dict[str, str]:
        return {"status": "Healthy"}

    @app.post("/invocations", response_model=RecommendationOutput)
    def invocations(payload: dict[str, Any]) -> dict:
        # Accept the packet directly or wrapped as {"recommendation_input": {...}}.
        raw = payload.get("recommendation_input", payload)
        try:
            packet = RecommendationInput.model_validate(raw).model_dump()
            return workflow.invoke({"recommendation_input": packet})["recommendation"]
        except ValidationError as error:
            raise HTTPException(status_code=422, detail=error.errors(include_url=False)) from error
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

    return app


def main() -> None:
    import uvicorn

    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
    uvicorn.run(
        create_agentcore_app(bedrock_selector_from_env(), reasoner_from_env()),
        host="0.0.0.0",  # noqa: S104 - required inside the AgentCore microVM
        port=int(os.getenv("PORT", "8080")),
        log_level=os.getenv("LOG_LEVEL", "info").lower(),
    )


if __name__ == "__main__":
    main()
