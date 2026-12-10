import argparse
import json
from pathlib import Path

from .workflow import build_recommendation_graph

parser = argparse.ArgumentParser(description="Choose from pre-costed, policy-checked actions.")
parser.add_argument("packet", type=Path)
args = parser.parse_args()
packet = json.loads(args.packet.read_text(encoding="utf-8"))
result = build_recommendation_graph().invoke({"recommendation_input": packet})
print(json.dumps(result["recommendation"], indent=2, ensure_ascii=False))
