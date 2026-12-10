"""Start the FastAPI app on ECS.

The Excel workbooks and posters are client data, so they are not baked into the
image. When NXT24_DATASET_S3_URI is set (s3://bucket/prefix/), every object under
that prefix is copied into NXT24_DATASET_DIR before the server starts.
"""

import logging
import os
from pathlib import Path

import uvicorn

LOG = logging.getLogger("nxt24.entrypoint")


def sync_dataset(uri: str, dest: Path) -> int:
    import boto3

    if not uri.startswith("s3://"):
        raise ValueError(f"NXT24_DATASET_S3_URI must start with s3://, got {uri!r}")
    bucket, _, prefix = uri[len("s3://"):].partition("/")
    root = dest.resolve()
    s3 = boto3.client("s3")
    count = 0
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
        for item in page.get("Contents", []):
            relative = item["Key"][len(prefix):].lstrip("/")
            if not relative or relative.endswith("/"):
                continue
            target = (root / relative).resolve()
            if not target.is_relative_to(root):
                LOG.warning("Skipping %s: outside the dataset directory", item["Key"])
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            s3.download_file(bucket, item["Key"], str(target))
            count += 1
    return count


def main() -> None:
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
    uri = os.getenv("NXT24_DATASET_S3_URI")
    if uri:
        dest = Path(os.getenv("NXT24_DATASET_DIR", "/tmp/dataset"))
        dest.mkdir(parents=True, exist_ok=True)
        count = sync_dataset(uri, dest)
        LOG.info("Dataset: %d files from %s into %s", count, uri, dest)
        if count == 0:
            LOG.warning("Dataset prefix is empty; replay endpoints will return 503 until it is uploaded")
    uvicorn.run(
        "recommendation.api:app",
        host="0.0.0.0",
        port=int(os.getenv("PORT", "8080")),
        proxy_headers=True,
        forwarded_allow_ips="*",
        # Longer than the load balancer's 120 s idle timeout, so the ALB closes first.
        timeout_keep_alive=130,
        log_level=os.getenv("LOG_LEVEL", "info").lower(),
    )


if __name__ == "__main__":
    main()
