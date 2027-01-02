"""Offline regression tests for the bilingual topical RDI news collector."""
import datetime as dt
import email.utils
import io
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from topic_news import TOPIC_SEARCHES, _fetch_topic, collect_topic_news, MAX_PER_TOPIC, topic_limit
from news_illustrations import make_svg, topic_for
import xml.etree.ElementTree as ET


class _Response(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


class TopicNewsTests(unittest.TestCase):
    NOW = dt.datetime(2026, 11, 19, 12, 0, tzinfo=dt.timezone.utc)

    def test_user_requested_categories_are_present(self):
        categories = {row[0] for row in TOPIC_SEARCHES}
        self.assertTrue({
            "Muzică", "Cinema și seriale", "Tehnologie",
            "Inteligență artificială", "Educație"
        }.issubset(categories))
        self.assertEqual(len(categories), len(TOPIC_SEARCHES))

    def test_each_topic_has_a_valid_original_illustration(self):
        for category, _, _ in TOPIC_SEARCHES:
            with self.subTest(category=category):
                item = {"category": category, "title": "Articol de exemplu", "summary": ""}
                self.assertNotEqual(topic_for(item), "general")
                root = ET.fromstring(make_svg(item))
                self.assertTrue(root.tag.endswith("svg"))

    def test_technology_has_verified_publisher_fallback(self):
        def empty_query(category, query, lang, now, headers):
            return []
        def tech_publisher(spec, now, headers, *, tech_language="en", item_limit=6):
            category, publisher, _rss, _host = spec
            articles = [
                {"category": category, "title": f"{publisher} gadget {i}",
                 "url": f"https://example.com/{publisher.replace(' ', '-')}/{i}",
                 "source": publisher, "published": self.NOW.isoformat(),
                 "summary": "Un riassunto italiano che aggiunge dettagli alla notizia." if tech_language == "it" else "",
                 "language": tech_language, "image": ""}
                for i in range(8)
            ]
            return publisher, articles, None
        with patch("topic_news._fetch_topic", side_effect=empty_query), \
             patch("expanded_news._fetch_one", side_effect=tech_publisher):
            articles = collect_topic_news(self.NOW, set(), {})
        technology = [item for item in articles if item["category"] == "Tehnologie"]
        self.assertEqual(len(technology), topic_limit("Tehnologie"))
        self.assertEqual(sum(item["language"] == "it" for item in technology[:18]), 18)
        self.assertTrue(any(item["language"] == "en" for item in technology))
        self.assertEqual(len({item["url"] for item in technology}), topic_limit("Tehnologie"))

    def test_rss_requires_source_https_and_fresh_date(self):
        recent = email.utils.format_datetime(self.NOW - dt.timedelta(hours=1))
        stale = email.utils.format_datetime(self.NOW - dt.timedelta(hours=50))
        xml = f"""<?xml version="1.0"?>
        <rss><channel>
          <item><title>Concert nou - Publicație</title>
          <link>https://news.google.com/rss/articles/1</link>
          <source>Publicație</source><pubDate>{recent}</pubDate></item>
          <item><title>Prea veche</title>
          <link>https://news.google.com/rss/articles/2</link>
          <source>Ziar</source><pubDate>{stale}</pubDate></item>
          <item><title>Fără sursă</title>
          <link>https://news.google.com/rss/articles/3</link>
          <pubDate>{recent}</pubDate></item>
          <item><title>Link nesigur</title>
          <link>http://example.com/article</link>
          <source>Ziar</source><pubDate>{recent}</pubDate></item>
        </channel></rss>"""
        with patch("topic_news.urllib.request.urlopen", return_value=_Response(xml.encode("utf-8"))):
            items = _fetch_topic("Muzică", "concerti when:2d", "it", self.NOW, {})
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["title"], "Concert nou")
        self.assertEqual(items[0]["source"], "Publicație")
        self.assertEqual(items[0]["category"], "Muzică")
        self.assertEqual(items[0]["summary"], "")

    def test_collector_balances_languages_and_preserves_seen_links(self):
        def fake_fetch(category, query, lang, now, headers):
            return [
                {"category": category, "title": f"{category} {lang} {i}",
                 "url": f"https://news.google.com/{category}/{lang}/{i}",
                 "source": "Ziar", "published": self.NOW.isoformat(),
                 "summary": "", "image": ""}
                for i in range(8)
            ]
        already_seen = {"https://news.google.com/Muzică/ro/0"}
        with patch("topic_news._fetch_topic", side_effect=fake_fetch), \
             patch("expanded_news._fetch_one", return_value=("mock", [], None)):
            items = collect_topic_news(self.NOW, already_seen, {})
        for category, _, _ in TOPIC_SEARCHES:
            group = [article for article in items if article["category"] == category]
            self.assertLessEqual(len(group), topic_limit(category))
            self.assertTrue(any("/it/" in article["url"] for article in group))
            self.assertTrue(any("/ro/" in article["url"] for article in group))
        self.assertEqual(len(items), len({item["url"] for item in items}))
        self.assertNotIn("https://news.google.com/Muzică/ro/0", {a["url"] for a in items})


if __name__ == "__main__":
    unittest.main()
