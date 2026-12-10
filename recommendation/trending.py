"""Collect India search trends and recent coverage for café keywords."""

import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from hashlib import sha256
from urllib.parse import urlencode, urlsplit
from xml.etree import ElementTree

from .live_comparison import describe_trigger, infer_trigger
from .live_sources import BRANDS, fetch_public
from .playbook import DEFAULT_PLANNING_AUDIENCE, action_item, resolve_playbook

TRENDS_URL = "https://trends.google.com/trending/rss?geo=IN"
GOOGLE_NAMESPACE = "{https://trends.google.com/trending/rss}"
KEYWORDS = ("café", "coffee", "breakfast", "latte", "cappuccino", "Coffee Bite")
KEYWORD_PATTERN = re.compile(
    r"\b(?:coffee[\s-]*bites?|caf[eé]s?|coffees?|breakfast|lattes?|cappuccinos?)\b", re.IGNORECASE
)
UNRELATED = re.compile(r"\bCAFE\s*(?:[234]\b|rules\b|norms\b|standards\b)|\bcoffee[ -]table\b", re.I)
VENUE = re.compile(r"\b(?:caf[eé]s?|coffee shops?|outlets?|stores?)\b", re.I)
OPENING = re.compile(r"\b(?:opens?|opened|opening|inaugurates?|launch(?:es|ed)|steps? into (?:the )?caf[eé] business|enters? (?:the )?caf[eé] business)\b", re.I)
CLOSING = re.compile(r"\b(?:closes?|closed|closing|shuts? down|closure)\b", re.I)
CLOSURE_UNCERTAIN = re.compile(r"\b(?:temporar\w+|until|licen[cs]e|hygiene|renovat\w+|maintenance|may|could|plans?|proposed)\b", re.I)
PRICE_INCREASE = re.compile(r"\b(?:price (?:increase|hike)|raises? prices|increases? prices)\b", re.I)
SEASONAL_LAUNCH = re.compile(r"\b(?:launch(?:es|ed)|introduces?|unveils?)\b.{0,70}\b(?:seasonal|festive|winter|summer|limited[- ]edition)\b.{0,55}\b(?:coffee|latte|cappuccino|drink|beverage)\b", re.I)
NEWS_URL = "https://news.google.com/rss/search?" + urlencode({
    "q": '(cafe OR café OR coffee OR breakfast OR latte OR cappuccino OR "coffee bite") when:7d',
    "hl": "en-IN", "gl": "IN", "ceid": "IN:en",
})


def read_feed(fetch, url, is_trend):
    document = fetch(url)
    if "<!DOCTYPE" in document or "<!ENTITY" in document:
        raise ValueError("Unexpected RSS document declarations")
    try:
        channel = ElementTree.fromstring(document).find("channel")
    except ElementTree.ParseError as error:
        raise ValueError("Invalid Google RSS") from error
    if channel is None:
        raise ValueError("Google RSS has no channel")
    items = []
    seen = set()
    for entry in channel.findall("item"):
        title = " ".join(entry.findtext("title", "").split())
        match = KEYWORD_PATTERN.search(title)
        if not match or UNRELATED.search(title) or title.casefold() in seen:
            continue
        link = entry.findtext("link", "").strip()
        if is_trend:
            link = "https://trends.google.com/trends/explore?" + urlencode({"geo": "IN", "date": "now 7-d", "q": title})
        elif urlsplit(link).scheme != "https" or urlsplit(link).hostname != "news.google.com":
            continue
        seen.add(title.casefold())
        try:
            published = parsedate_to_datetime(entry.findtext("pubDate", "")).isoformat()
        except (TypeError, ValueError, OverflowError):
            published = None
        items.append({
            "title": title, "url": link, "keyword": match.group(0),
            "source": "Google Trends" if is_trend else "Google News",
            "approx_traffic": entry.findtext(GOOGLE_NAMESPACE + "approx_traffic") or None if is_trend else None,
            "published_at": published,
        })
    return items[:20]


def read_search_trends(fetch=fetch_public):
    sources = (("Google Trends", TRENDS_URL, True), ("Google News", NEWS_URL, False))
    items, unavailable = [], []
    with ThreadPoolExecutor(max_workers=len(sources)) as pool:
        requests = [(name, pool.submit(read_feed, fetch, url, is_trend)) for name, url, is_trend in sources]
        for name, request in requests:
            try:
                items.extend(request.result())
            except (OSError, ValueError):
                unavailable.append(name)
    if len(unavailable) == len(sources):
        raise ValueError("Google feeds are unavailable")
    return {
        "market": "India", "keywords": KEYWORDS, "unavailable": unavailable,
        "captured_at": datetime.now(timezone.utc).isoformat(), "items": items,
    }


def map_trending_signals(snapshot, sheets):
    brands = set(BRANDS) | {
        row["brand"].removesuffix(" India")
        for row in sheets["reference", "1_Brands"]
        if row.get("brand")
    }
    brand_pattern = re.compile(r"(?<!\w)(?:" + "|".join(map(re.escape, sorted(brands))) + r")(?!\w)", re.I)
    markets = {row["metro"]: row["metro"] for row in sheets["brand", "1.3 Metros"] if row["metro"]}
    if "Delhi NCR" in markets:
        markets.update({"Gurugram": "Delhi NCR", "Gurgaon": "Delhi NCR", "New Delhi": "Delhi NCR",
                        "Delhi": "Delhi NCR", "Noida": "Delhi NCR"})
    markets.update({alias: metro for alias, metro in (("Bangalore", "Bengaluru"), ("Bombay", "Mumbai"))
                    if metro in markets})
    metro_pattern = re.compile(r"\b(?:" + "|".join(map(re.escape, sorted(markets, key=len, reverse=True))) + r")\b", re.I)
    market_by_name = {name.casefold(): metro for name, metro in markets.items()}
    definitions = {row["trigger_id"]: row for row in sheets["brand", "4.2 Triggers"]}
    items = []
    for item in snapshot["items"]:
        title = item["title"]
        if UNRELATED.search(title):
            continue
        tracked = bool(brand_pattern.search(title))
        market = metro_pattern.search(title)
        trigger_id = None
        basis = "No supported competitor event is established by the headline."
        verification = None
        if item["source"] == "Google News" and market and VENUE.search(title) and (
            OPENING.search(title) or (tracked and CLOSING.search(title) and not CLOSURE_UNCERTAIN.search(title))
        ):
            trigger_id = "T04"
            metro = market_by_name[market.group(0).casefold()]
            basis = f"The headline reports a café or store opening or closure in {metro}."
            verification = "Confirm the opening or closure date, store catchment overlap and source evidence tier."
            if not tracked:
                verification += " Verify the new entrant's competitive overlap with Roast Republic."
        elif tracked:
            trigger_id, basis = infer_trigger({"evidence_text": title})
            if not trigger_id and item["source"] == "Google News":
                if PRICE_INCREASE.search(title):
                    trigger_id, basis = "T20", "The headline reports a competitor price increase."
                    verification = "Verify the affected products, markets, old and new prices, and effective date."
                elif SEASONAL_LAUNCH.search(title):
                    trigger_id, basis = "T22", "The headline reports a tracked competitor launching a seasonal beverage."
                    verification = "Verify the launch and whether Roast Republic has an equivalent menu item."
        signal_id = "trend-" + sha256((item["source"] + "\n" + item["url"] + "\n" + title).encode()).hexdigest()[:20]
        mapping = describe_trigger(trigger_id, basis, signal_id, definitions)
        if verification and mapping["id"]:
            mapping["verification_note"] = verification
        _, actions = resolve_playbook(sheets, mapping["id"]) if mapping["id"] else (None, [])
        items.append({**item, "signal_id": signal_id, "trigger_mapping": mapping, "action_preview": [
            action_item(role, action, DEFAULT_PLANNING_AUDIENCE, "conditional") for role, action in actions
        ]})
    items.sort(key=lambda item: item["trigger_mapping"]["id"] is None)
    return {**snapshot, "items": items}


def summarize_trending_scan(snapshot, day):
    """Count the latest observed results for each source, preserving unavailable sources."""
    counts = {source: {} for source in ("Google News", "Google Trends")}
    for item in snapshot["items"]:
        if UNRELATED.search(item["title"]):
            continue
        source_counts = counts[item["source"]]
        key = item["keyword"].lower().replace("é", "e")
        if key in {"cafes", "coffees", "lattes", "cappuccinos", "coffee bites"}:
            key = key[:-1]
        key = re.sub(r"^coffee[- ]*bite$", "coffee bite", key)
        source_counts[key] = source_counts.get(key, 0) + 1
    return {
        "day": day,
        "news": None if "Google News" in snapshot["unavailable"] else counts["Google News"],
        "search": None if "Google Trends" in snapshot["unavailable"] else counts["Google Trends"],
    }
