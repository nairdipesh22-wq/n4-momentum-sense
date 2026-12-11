import unittest

from recommendation.playbook import (action_item, action_points, estimate_return, margin_pct,
                                     resolve_playbook, return_context)


def sheets(history, economics=None):
    library = [
        {"action_id": "A06", "name": "Daypart points boost", "description": "", "restrictions": "",
         "primary_kpi": "visit_lift_pct", "min_lead_time_hours": 24, "fixed_cost_inr": 10000,
         "send_cost_per_1000_inr": 0, "reward_cost_per_participant_inr": 0,
         "participation_low_pct": 0, "participation_high_pct": 0},
        {"action_id": "A13", "name": "Service notice", "description": "", "restrictions": "",
         "primary_kpi": "support_ticket_deflection_pct", "min_lead_time_hours": 2, "fixed_cost_inr": 5000,
         "send_cost_per_1000_inr": 0, "reward_cost_per_participant_inr": 0,
         "participation_low_pct": 0, "participation_high_pct": 0},
        {"action_id": "A00", "name": "Monitor", "description": "", "restrictions": "", "primary_kpi": "n/a",
         "min_lead_time_hours": 0, "fixed_cost_inr": 0, "send_cost_per_1000_inr": 0,
         "reward_cost_per_participant_inr": 0, "participation_low_pct": 0, "participation_high_pct": 0},
    ]
    triggers = [{"trigger_id": "T1", "name": "t", "default_action_id": "A06", "alternative_action_id": "A13"},
                {"trigger_id": "T2", "name": "t", "default_action_id": "A00", "alternative_action_id": None}]
    data = {("brand", "4.1 Action_Library"): library, ("brand", "4.2 Triggers"): triggers,
            ("brand", "3.3 Campaign_History"): history}
    if economics is not None:
        data["brand", "2.6 Economics"] = economics
    return data


HISTORY = [
    {"campaign_id": f"PP-{n}", "action_id": "A06", "revenue_per_cost_rupee": ratio}
    for n, ratio in enumerate([1.0, 2.0, 3.0, 4.0, 5.0])
] + [{"campaign_id": "PP-9", "action_id": "A13", "revenue_per_cost_rupee": None},
     {"campaign_id": "BP-1", "action_id": None, "revenue_per_cost_rupee": None}]
ECONOMICS = [{"metric": "Incremental margin assumption on promo visits", "value": "30%", "note": "Used for ROI estimates"}]


class ReturnEstimateTests(unittest.TestCase):
    def items(self, trigger="T1", history=HISTORY, economics=ECONOMICS):
        _, options = resolve_playbook(sheets(history, economics), trigger)
        return [action_item(role, action, 1000, "conditional") for role, action in options]

    def test_margin_comes_from_the_economics_sheet(self):
        self.assertEqual(margin_pct(sheets([], ECONOMICS)), 30.0)
        self.assertEqual(margin_pct(sheets([], [{"metric": "Incremental margin for ROI", "value": "25 %", "note": ""}])), 25.0)
        self.assertEqual(margin_pct(sheets([])), 30.0)  # workbook default when the sheet is missing

    def test_roi_uses_past_revenue_per_rupee_and_the_margin(self):
        estimate = self.items()[0]["return_estimate"]  # A06: spend 10,000; ratios 1..5
        self.assertEqual(estimate["status"], "estimated")
        self.assertEqual(estimate["past_plays"], 5)
        self.assertEqual(estimate["revenue_per_cost"], {"low": 2.0, "expected": 3.0, "high": 4.0})
        self.assertEqual(estimate["incremental_revenue_inr"], {"low": 20000, "expected": 30000, "high": 40000})
        self.assertEqual(estimate["incremental_margin_inr"], {"low": 6000, "expected": 9000, "high": 12000})
        self.assertEqual(estimate["net_return_inr"], {"low": -4000, "expected": -1000, "high": 2000})
        self.assertEqual(estimate["roi_pct"], {"low": -40.0, "expected": -10.0, "high": 20.0})
        self.assertEqual(estimate["break_even_revenue_per_cost"], 3.33)
        self.assertEqual(estimate["confidence"], "medium")
        self.assertIn("5 past plays", estimate["basis"])

    def test_actions_without_revenue_evidence_explain_why(self):
        a13 = self.items()[1]["return_estimate"]
        self.assertEqual(a13["status"], "not_applicable")
        self.assertIn("support_ticket_deflection_pct", a13["reason"])
        a00 = self.items("T2")[0]["return_estimate"]
        self.assertEqual((a00["status"], a00["reason"]), ("not_applicable", "No spend, so there is no return to estimate."))
        unplayed = self.items(history=[])[0]["return_estimate"]
        self.assertIn("no past plays", unplayed["reason"])

    def test_single_play_and_thin_evidence(self):
        estimate = self.items(history=[{"campaign_id": "PP-1", "action_id": "A06", "revenue_per_cost_rupee": 4.0}])[0]["return_estimate"]
        self.assertEqual(estimate["revenue_per_cost"], {"low": 4.0, "expected": 4.0, "high": 4.0})
        self.assertEqual(estimate["roi_pct"]["expected"], 20.0)
        self.assertEqual(estimate["confidence"], "low")

    def test_without_attached_history_there_is_no_estimate(self):
        self.assertIsNone(estimate_return({"action_id": "A06"}, 1000))

    def test_history_points_and_model_context_carry_the_return(self):
        items = self.items()
        points = action_points(items)
        self.assertEqual((points[0]["expected_roi_pct"], points[0]["expected_net_return_inr"]), (-10.0, -1000))
        self.assertNotIn("expected_roi_pct", points[1])
        context = return_context(items[0])
        self.assertEqual((context["return_status"], context["roi_pct"]["expected"]), ("estimated", -10.0))
        self.assertEqual(return_context(items[1])["reason"], items[1]["return_estimate"]["reason"])
        self.assertNotIn("_returns", items[0])


if __name__ == "__main__":
    unittest.main()
