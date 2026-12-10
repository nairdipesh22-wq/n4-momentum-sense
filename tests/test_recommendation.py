import json
import unittest
from pathlib import Path

from recommendation import decide, recommendation_node


class RecommendationTests(unittest.TestCase):
    def setUp(self):
        self.packet = json.loads(
            (Path(__file__).parents[1] / "examples" / "ccd-weekend.json").read_text()
        )

    def test_blocked_actions_leave_monitor_with_rule_reasons(self):
        output = recommendation_node({"recommendation_input": self.packet})["recommendation"]
        self.assertEqual(output["action_id"], "A00")
        self.assertEqual(output["total_cost_inr"], 0)
        self.assertIn("R29", output["justification"])
        self.assertIn("R30", output["justification"])

    def test_allowed_alternative_preserves_cost_and_approval(self):
        self.packet["candidates"][1].update(
            status="allowed", checks=[], required_approver="Loyalty Marketing Manager"
        )
        result = decide(self.packet)
        self.assertEqual(result["action_id"], "A11")
        self.assertEqual(result["total_cost_inr"], 215000)
        self.assertEqual(result["approval_status"], "pending")

    def test_valid_model_selection_can_prefer_monitoring(self):
        self.packet["candidates"][0].update(status="allowed", checks=[])
        result = decide(self.packet, lambda _: {
            "candidate_id": "monitor-A00", "justification": "Monitor for a broader competitive response."
        })
        self.assertEqual(result["action_id"], "A00")
        self.assertEqual(result["selection_mode"], "ai")

    def test_model_cannot_select_blocked_action_or_override_cost(self):
        self.packet["candidates"][0].update(status="allowed", checks=[])
        result = decide(self.packet, lambda _: {
            "candidate_id": "alternative-A11", "justification": "Use the blocked action.", "total_cost_inr": 0
        })
        self.assertEqual(result["action_id"], "A06")
        self.assertEqual(result["total_cost_inr"], 180000)
        self.assertEqual(result["selection_mode"], "fallback")

    def test_timeout_falls_back(self):
        self.packet["candidates"][0].update(status="allowed", checks=[])

        def unavailable(_):
            raise TimeoutError("Model timed out")

        self.assertEqual(decide(self.packet, unavailable)["selection_mode"], "fallback")

    def test_duplicate_candidate_ids_are_rejected(self):
        self.packet["candidates"][1]["candidate_id"] = "default-A06"
        with self.assertRaisesRegex(ValueError, "unique"):
            decide(self.packet)
