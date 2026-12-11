import os
import unittest
from pathlib import Path
from datetime import date

os.environ["RECOMMENDATION_ENGINE"] = "local"  # keep tests off AWS
os.environ["NXT24_STORE"] = "sqlite"  # keep tests off AWS

from recommendation.pipeline import offer_window

from recommendation.dataset import read_pack
from recommendation.trigger_mapping import (
    DEFAULT_PATH, apply_trigger_mapping, read_trigger_mapping, resolve_mapped_trigger,
)

DATASET = Path.home() / "Downloads" / "OneDrive_1_12-10-2026"


class TriggerMappingTests(unittest.TestCase):
    def test_cc01_email_and_sms_describe_the_same_dates(self):
        expected = (date(2026, 12, 19), date(2026, 12, 20))
        for message in ("Earn 2X Beans on December 19 and 20.", "2X Beans on 19-20 Dec"):
            self.assertEqual(offer_window(message, 2026), expected)

    def test_conflicting_verified_mappings_require_review(self):
        rows = [{"trigger_mapping": {"status": "mapped", "trigger_id": key}} for key in ("T28", "T02")]
        self.assertEqual(resolve_mapped_trigger(rows), (None, "conflicting_signal_mappings"))

    @unittest.skipUnless(DEFAULT_PATH.is_file() and DATASET.is_dir(), "Challenge workbooks unavailable")
    def test_all_mapping_tabs_join_to_original_signal_ids(self):
        sheets, groups, _ = read_pack(DATASET)
        mapping, issues = read_trigger_mapping(DEFAULT_PATH, groups, sheets["brand", "4.2 Triggers"])
        self.assertEqual(len(mapping), 66)
        self.assertEqual(sum(item["status"] == "mapped" for item in mapping.values()), 64)
        self.assertEqual(sum(item["status"] == "no_trigger" for item in mapping.values()), 1)
        self.assertEqual([(issue["signal_id"], issue["status"]) for issue in issues],
                         [("WAM-002", "text_mismatch")])
        self.assertEqual(mapping["WAM-010"]["trigger_id"], "T28")
        apply_trigger_mapping(groups, mapping)
        self.assertEqual(resolve_mapped_trigger(groups["Cafe Coffee Day", "CC03"]), ("T28", "workbook"))
        self.assertEqual(resolve_mapped_trigger(groups["Chaayos", "CH02"]), ("T08", "workbook"))
