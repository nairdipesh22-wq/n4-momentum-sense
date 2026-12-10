# AgentCore Runtime requires a linux/arm64 image that serves HTTP on port 8080.
# Build from the repository root:
#   docker buildx build --platform linux/arm64 -f infra/docker/Dockerfile .
FROM public.ecr.aws/docker/library/python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY infra/docker/requirements.txt ./requirements.txt
RUN pip install -r requirements.txt

COPY recommendation/ ./recommendation/

RUN useradd --create-home --uid 1000 agent
USER agent

EXPOSE 8080
CMD ["python", "-m", "recommendation.agentcore"]
