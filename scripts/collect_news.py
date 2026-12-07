"""Collect recent news links for review without changing the public board."""

from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import json
import os
from pathlib import Path
from time import sleep
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
DATA_PREFIX = "window.STOVE_DATA = "
KOREA = timezone(timedelta(hours=9))


def board_players():
    snapshot = (ROOT / "board-data.js").read_text(encoding="utf-8").strip()
    if not snapshot.startswith(DATA_PREFIX) or not snapshot.endswith(";"):
        raise ValueError("Unexpected public board data format")
    return json.loads(snapshot[len(DATA_PREFIX):-1])["players"]


def recent_matches(query, cutoff, player_name=None):
    params = urllib.parse.urlencode({"q": f"{query} when:2d", "hl": "ko", "gl": "KR", "ceid": "KR:ko"})
    request = urllib.request.Request(
        f"https://news.google.com/rss/search?{params}",
        headers={"User-Agent": "Mozilla/5.0", "Accept": "application/rss+xml"},
    )
    with urllib.request.urlopen(request, timeout=12) as response:
        channel = ET.fromstring(response.read()).find("channel")
    if channel is None:
        raise ValueError("Missing RSS channel")
    for item in channel.findall("item"):
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        published = item.findtext("pubDate")
        if not title or not published or urllib.parse.urlsplit(link).netloc != "news.google.com":
            continue
        if player_name and player_name not in "".join(title.split()):
            continue
        try:
            timestamp = parsedate_to_datetime(published).astimezone(KOREA)
        except (TypeError, ValueError):
            continue
        if timestamp < cutoff:
            continue
        source = item.find("source")
        yield {
            "title": title,
            "search_result_url": link,
            "publisher": source.text if source is not None else None,
            "publisher_homepage": source.get("url") if source is not None else None,
            "published_at": timestamp.isoformat(),
        }


def collect_query(query, cutoff, name):
    for attempt in range(3):
        try:
            return list(recent_matches(query, cutoff, name))
        except (OSError, ET.ParseError) as error:
            permanent = isinstance(error, urllib.error.HTTPError) and error.code < 500 and error.code != 429
            if permanent or attempt == 2:
                raise
            sleep(2 ** attempt)


def main():
    now = datetime.now(KOREA)
    cutoff = now.replace(hour=15, minute=0, second=0, microsecond=0) - timedelta(days=1)
    queries = [("trade", "KBO 트레이드", None)]
    if os.getenv("CHECK_FA", "true") == "true":
        queries.extend(
            ("fa", f'{player["name"]} 프로야구 FA', player["name"])
            for player in board_players()
            if player["contract_status"] == "pending"
        )
    if os.getenv("CHECK_FOREIGN", "true") == "true":
        queries.extend([
            ("foreign", "KBO 외국인선수 계약", None),
            ("foreign", "KBO 아시아쿼터 계약", None),
        ])
    candidates = {}
    failures = []
    for category, query, name in queries:
        try:
            for article in collect_query(query, cutoff, name):
                key = (article["search_result_url"], category, name)
                candidates[key] = {**article, "category": category, "player": name}
        except (OSError, urllib.error.URLError, ET.ParseError, ValueError) as error:
            failures.append({"query": query, "error": str(error)})
            print(f"Search failed: {query} ({error})")

    report = {
        "checked_at": now.isoformat(),
        "published_since": cutoff.isoformat(),
        "query_count": len(queries),
        "candidates": sorted(candidates.values(), key=lambda article: article["published_at"], reverse=True),
        "failed_queries": failures,
    }
    (ROOT / "news-review.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(queries)} searches, {len(candidates)} review candidates, {len(failures)} failed searches")
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
