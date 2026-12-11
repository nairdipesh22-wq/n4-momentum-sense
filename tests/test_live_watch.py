import os
import json
import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

os.environ["RECOMMENDATION_ENGINE"] = "local"  # keep tests off AWS
os.environ["NXT24_STORE"] = "sqlite"  # keep tests off AWS

from recommendation.api import create_app
from recommendation.live_sources import is_promotion, run_live_watch


class LiveWatchTests(unittest.TestCase):
    def test_sources_are_independent_and_results_have_stable_ids(self):
        def fetch(url):
            if "grabon" in url:
                raise TimeoutError("source unavailable")
            if "products.json" in url:
                return json.dumps({"products": [{"handle": "coffee", "title": "Coffee",
                    "variants": [{"title": "250g", "price": "300", "compare_at_price": "400"},
                                 {"title": "500g", "price": "550", "compare_at_price": "600"}]}]})
            if "bsky" in url:
                return '{"posts":[]}'
            if "mastodon" in url:
                return "[]"
            return "<p>Starbucks offer: buy one get one coffee.</p><p>Starbucks offer: buy one get one coffee.</p>"

        first, second = run_live_watch(fetch), run_live_watch(fetch)
        self.assertEqual(len(first["sources"]), 7)
        self.assertEqual(sum(source["status"] == "unavailable" for source in first["sources"]), 1)
        self.assertEqual(len(first["findings"]), 2)
        self.assertEqual([item["signal_id"] for item in first["findings"]],
                         [item["signal_id"] for item in second["findings"]])
        product = first["findings"][1]
        self.assertEqual(product["text_kind"], "generated_summary")
        self.assertEqual(product["details"]["listed_price"], "300")
        self.assertEqual(len(product["details"]["variants"]), 2)
        self.assertTrue(all(item["status"] == "watch" and item["offer_start"] is None
                            for item in first["findings"]))

    def test_generic_headings_and_exclusions_are_not_findings(self):
        for text in ("Corporate Gift Card Sales", "Latest Starbucks Coupons & Promo Code For Dec 2026",
                     "This offer is not applicable to gift card reloads."):
            self.assertFalse(is_promotion(text))

    def test_social_tag_does_not_classify_an_unrelated_post(self):
        def fetch(url):
            if "mastodon" in url:
                return '[{"url":"https://mastodon.social/@tester/1","content":"<p>A discount offer for a different cafe today.</p>"}]'
            raise TimeoutError("source unavailable")

        self.assertEqual(run_live_watch(fetch)["findings"], [])

    def test_api_scan_is_restored_independently_of_replay(self):
        scan = {"sources": [{"source": "Storefront", "status": "ok"}], "findings": []}
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict("os.environ", {"NXT24_RUN_DB": str(Path(directory) / "runs.sqlite3")}):
                client = TestClient(create_app())
            self.assertEqual(client.get("/api/live-watch/latest").status_code, 404)
            with patch("recommendation.api.run_live_watch", return_value=scan):
                response = client.post("/api/live-watch")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(client.get("/api/live-watch/latest").json(), scan)
            self.assertEqual(client.get("/api/runs/latest").status_code, 404)
            page = client.get("/dashboard")
            self.assertIn("no-cache", page.headers["cache-control"])
            self.assertLess(page.text.index('id="decision-brief"'), page.text.index('id="live-watch"'))
            self.assertLess(page.text.index('id="live-comparison-panel"'), page.text.index('id="live-results"'))
