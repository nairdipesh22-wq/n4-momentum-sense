"""Public promotion discovery for PULSE. Findings remain under review."""

import hashlib
import html
import json
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen

LOG = logging.getLogger("uvicorn.error").getChild("nxt24.live")
BRANDS = ("Starbucks", "Blue Tokai")
PROMOTION = re.compile(
    r"\b(?:discount|coupon|promo(?:tion| code)?|bogo|deal|offer|voucher|bundle|"
    r"gift cards?|buy one get one|free(?: drink| coffee| delivery)|bonus stars|"
    r"\d+\s*%\s*off)\b", re.IGNORECASE
)
PRODUCT_HANDLE = re.compile(r"[a-z0-9][a-z0-9-]*")
SOCIAL_HANDLE = re.compile(r"[A-Za-z0-9.-]+")
SOCIAL_POST = re.compile(r"[A-Za-z0-9._~-]+")
NON_OFFER = re.compile(
    r"^(?:corporate gift card sales|latest .{0,65}(?:coupon|promo code)s?\b)|"
    r"\b(?:not applicable|not valid|excluded from)\b", re.I
)
NEWS = re.compile(r"\b(?:quarterly earnings|stock price|lawsuit|ipo|appoints)\b", re.I)


def compact(value):
    return " ".join(html.unescape(value or "").split())


def public_url(value):
    parts = urlsplit(value or "")
    return parts.scheme == "https" and bool(parts.hostname) and not parts.username and not parts.password


class PromotionText(HTMLParser):
    """Collect visible text from paragraphs, headings and list items."""

    blocks = {"p", "li", "h1", "h2", "h3", "h4"}

    def __init__(self):
        super().__init__()
        self.active = []
        self.text = []
        self.suppressed = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style"}:
            self.suppressed += 1
        if tag in self.blocks and not self.suppressed:
            self.active.append((tag, []))

    def handle_data(self, data):
        if not self.suppressed:
            for _, chunks in self.active:
                chunks.append(data)

    def handle_endtag(self, tag):
        if tag in {"script", "style"} and self.suppressed:
            self.suppressed -= 1
        if self.active and self.active[-1][0] == tag:
            _, chunks = self.active.pop()
            self.text.append(compact(" ".join(chunks)))


def fetch_public(url):
    request = Request(url, headers={"User-Agent": "NXT24-Momentum-Sense/1.0", "Accept": "text/html, application/json"})
    with urlopen(request, timeout=6) as response:
        data = response.read(2_000_001)
    if len(data) > 2_000_000:
        raise ValueError("Source exceeded response size limit")
    return data.decode("utf-8", errors="replace")


def finding(brand, source, tier, url, text, captured_at, *, text_kind="source_excerpt", details=None):
    normalized = compact(text)
    identity = "\n".join((brand.casefold(), url, normalized.casefold()))
    return {
        "signal_id": "live-" + hashlib.sha256(identity.encode()).hexdigest()[:20],
        "brand": brand, "source": source, "source_type": tier, "evidence_url": url,
        "evidence_text": normalized, "text_kind": text_kind, "captured_at": captured_at,
        "offer_start": None, "offer_end": None, "verified_markets": [],
        "status": "watch", "details": details or {},
    }


def is_promotion(text):
    return 18 <= len(text) <= 500 and bool(PROMOTION.search(text)) and not (NEWS.search(text) or NON_OFFER.search(text))


def storefront(raw, brand, source, tier, url, captured_at):
    parser = PromotionText()
    parser.feed(raw)
    for text in parser.text:
        if not is_promotion(text):
            continue
        if tier == "aggregator" and not re.search(r"starbucks|coffee|beverage", text, re.I):
            continue
        code = re.search(r"\b(?:code|coupon)\s*[: ]\s*([A-Z0-9]{5,15})\b", text)
        yield finding(brand, source, tier, url, text, captured_at,
                      details={"promo_code": code.group(1)} if code else {})


def shopify(raw, brand, source, tier, url, captured_at):
    for product in json.loads(raw).get("products", []):
        handle = str(product.get("handle") or "")
        title = compact(product.get("title"))
        if not title or not PRODUCT_HANDLE.fullmatch(handle):
            continue
        discounted = []
        for variant in product.get("variants") or []:
            price, compare = variant.get("price"), variant.get("compare_at_price")
            try:
                if not 0 < float(price) < float(compare) < float("inf"):
                    continue
            except (TypeError, ValueError):
                continue
            discounted.append({
                "variant_title": compact(variant.get("title")),
                "listed_price": str(price), "compare_at_price": str(compare),
            })
        if not discounted:
            continue
        cheapest = min(discounted, key=lambda item: float(item["listed_price"]))
        product_url = f"https://bluetokaicoffee.com/products/{handle}"
        text = (f"{title} · {len(discounted)} discounted "
                f"{'variant' if len(discounted) == 1 else 'variants'} · from ₹{cheapest['listed_price']}")
        yield finding(brand, source, tier, product_url, text, captured_at,
                      text_kind="generated_summary",
                      details={"product_title": title, **cheapest, "variants": discounted})


def social(raw, brand, source, tier, url, captured_at):
    payload = json.loads(raw)
    for post in payload.get("posts", []) if isinstance(payload, dict) else payload:
        if isinstance(payload, dict):
            author = str(post.get("author", {}).get("handle") or "")
            post_id = str(post.get("uri") or "").rsplit("/", 1)[-1]
            if not SOCIAL_HANDLE.fullmatch(author) or not SOCIAL_POST.fullmatch(post_id):
                continue
            post_url = f"https://bsky.app/profile/{author}/post/{post_id}"
            text = compact(post.get("record", {}).get("text"))
        else:
            post_url = post.get("url")
            parser = PromotionText()
            parser.feed(post.get("content") or "")
            text = compact(" ".join(parser.text))
        if public_url(post_url) and brand.casefold() in text.casefold() and is_promotion(text):
            yield finding(brand, source, tier, post_url, text, captured_at)


def sources():
    yield ("Starbucks", "Starbucks storefront", "brand_site",
           "https://www.starbucks.com/", storefront)
    yield ("Starbucks", "GrabOn India", "aggregator",
           "https://www.grabon.in/starbucks-coupons/", storefront)
    yield ("Blue Tokai", "Blue Tokai storefront", "brand_site",
           "https://bluetokaicoffee.com/collections/all/products.json?limit=250", shopify)
    for brand in BRANDS:
        query = urlencode({"q": f"{brand} (promo OR discount OR offer OR free)", "limit": 15, "sort": "latest"})
        yield (brand, "Bluesky", "social", f"https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?{query}", social)
        tag = quote(brand.lower().replace(" ", ""))
        yield (brand, "Mastodon", "social", f"https://mastodon.social/api/v1/timelines/tag/{tag}?limit=20", social)


def run_live_watch(fetch=fetch_public):
    """Fetch independent public sources concurrently and report partial failures."""
    captured_at = datetime.now(timezone.utc).isoformat()

    def collect(spec):
        brand, source, tier, url, parse = spec
        try:
            matches = []
            seen = set()
            for item in parse(fetch(url), brand, source, tier, url, captured_at):
                if item["signal_id"] in seen:
                    continue
                seen.add(item["signal_id"])
                matches.append(item)
                if len(matches) == 10:
                    break
            LOG.info("live_watch source=%s brand=%s status=ok count=%d", source, brand, len(matches))
            return {"source": source, "brand": brand, "status": "ok", "count": len(matches)}, matches
        except (OSError, ValueError, AttributeError, TypeError) as error:
            LOG.warning("live_watch source=%s brand=%s error=%s", source, brand, type(error).__name__)
            return {"source": source, "brand": brand, "status": "unavailable", "count": 0}, []

    diagnostics, findings = [], {}
    with ThreadPoolExecutor(max_workers=7) as pool:
        for status, items in pool.map(collect, sources()):
            diagnostics.append(status)
            for item in items:
                findings.setdefault(item["signal_id"], item)
    return {"captured_at": captured_at, "sources": diagnostics, "findings": list(findings.values())}
