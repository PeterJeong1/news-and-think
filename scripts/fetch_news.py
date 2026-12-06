"""Collect recent news stories, or read one story's full text.

  python3 scripts/fetch_news.py list            # recent BBC / ABC stories not used yet
  python3 scripts/fetch_news.py read <url>      # full text of one article

Uses only the Python standard library.
"""

from __future__ import annotations

import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LESSONS_DIR = ROOT / "data" / "lessons"

FEEDS = {
    "BBC News": [
        "https://feeds.bbci.co.uk/news/world/rss.xml",
        "https://feeds.bbci.co.uk/news/world/asia/rss.xml",
        "https://feeds.bbci.co.uk/news/education/rss.xml",
        "https://feeds.bbci.co.uk/news/business/rss.xml",
        "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml",
        "https://feeds.bbci.co.uk/news/technology/rss.xml",
        "https://feeds.bbci.co.uk/news/health/rss.xml",
        "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml",
        "https://feeds.bbci.co.uk/sport/rss.xml",
    ],
    "ABC News": [
        "https://abcnews.go.com/abcnews/topstories",
        "https://abcnews.go.com/abcnews/internationalheadlines",
        "https://abcnews.go.com/abcnews/politicsheadlines",
        "https://abcnews.go.com/abcnews/moneyheadlines",
        "https://abcnews.go.com/abcnews/technologyheadlines",
        "https://abcnews.go.com/abcnews/healthheadlines",
        "https://abcnews.go.com/abcnews/entertainmentheadlines",
        "https://abcnews.go.com/abcnews/sportsheadlines",
    ],
}
SKIP = ("/videos/", "/video/", "/live/", "/av/", "/sounds/")
MAX_AGE_DAYS = 5
UA = "Mozilla/5.0 (compatible; news-and-think/1.0)"


def get(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as res:
        return res.read().decode("utf-8", errors="replace")


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", text))).strip()


def used_urls() -> set[str]:
    urls = set()
    for f in LESSONS_DIR.glob("*.json"):
        try:
            urls.add(json.loads(f.read_text(encoding="utf-8")).get("source_url", "").split("?")[0])
        except ValueError:
            pass
    return urls


def list_stories() -> None:
    cutoff = datetime.now(timezone.utc) - timedelta(days=MAX_AGE_DAYS)
    used, seen = used_urls(), set()
    for source, feeds in FEEDS.items():
        print(f"## {source}")
        for feed in feeds:
            try:
                root = ET.fromstring(get(feed))
            except Exception as err:
                print(f"(could not read {feed}: {err})")
                continue
            print(f"### {feed}")
            for item in root.iter("item"):
                url = (item.findtext("link") or "").strip().split("?")[0]
                if not url or url in seen or url in used or any(s in url for s in SKIP):
                    continue
                date = item.findtext("pubDate")
                try:
                    when = parsedate_to_datetime(date) if date else None
                except (TypeError, ValueError):
                    when = None
                if when and when < cutoff:
                    continue
                seen.add(url)
                day = when.strftime("%Y-%m-%d") if when else "?"
                print(f"- [{day}] {clean(item.findtext('title') or '')}\n  {url}\n  {clean(item.findtext('description') or '')}")
        print()


def read_story(url: str) -> None:
    page = get(url)
    title = re.search(r"<title[^>]*>(.*?)</title>", page, re.S)
    paras = [clean(p) for p in re.findall(r"<p[^>]*>(.*?)</p>", page, re.S)]
    seen, body = set(), []
    for p in paras:
        # Keep real sentences; drop menus, captions repeated in the page, and duplicates.
        if len(p) < 40 or p in seen:
            continue
        seen.add(p)
        body.append(p)
    print(f"TITLE: {clean(title.group(1)) if title else ''}\nURL: {url}\n")
    print("\n\n".join(body) if body else "(No article text found. Try another story.)")


if __name__ == "__main__":
    if len(sys.argv) == 2 and sys.argv[1] == "list":
        list_stories()
    elif len(sys.argv) == 3 and sys.argv[1] == "read":
        read_story(sys.argv[2])
    else:
        sys.exit(__doc__)
