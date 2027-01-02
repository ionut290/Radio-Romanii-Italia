#!/usr/bin/env python3
"""Bilancio tematico RDI: titoli recenti in italiano e romeno da Google News RSS.

Mostra soltanto titolo, editore, data e link originale/Google News.
Nessun testo integrale di terzi e nessuna notizia generata dall'IA.
"""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
import datetime as dt
import email.utils
import html
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

# A category has two distinct, language-aware search queries.
# Keep these useful alongside the existing Romanian, Italian and diaspora news.
TOPIC_SEARCHES = (
    ("Muzică", "musica concerti cantanti nuovi album festival when:2d", "muzică artiști concerte albume festivaluri when:2d"),
    ("Cinema și seriale", "cinema film serie tv uscite festival when:2d", "filme cinema seriale actori premiere when:2d"),
    ("Tehnologie", "tecnologia smartphone software cybersecurity innovazione when:2d", "tehnologie telefoane software securitate cibernetică when:2d"),
    ("Inteligență artificială", '"intelligenza artificiale" modelli AI aziende ricerca when:2d', '"inteligența artificială" modele AI cercetare when:2d'),
    ("Robotică", "robotica robot umanoidi automazione when:2d", "robotică roboți automatizare when:2d"),
    ("Spațiu și astronomie", "spazio astronomia NASA ESA telescopi when:2d", "spațiu astronomie NASA ESA telescoape when:2d"),
    ("Securitate cibernetică", "cybersicurezza vulnerabilità sicurezza informatica when:2d", "securitate cibernetică vulnerabilități when:2d"),
    ("Educație", "scuola università istruzione formazione studenti when:2d", "educație școală universitate elevi studenți when:2d"),
    ("Știință", "scienza ricerca spazio astronomia scoperte when:2d", "știință cercetare descoperiri spațiu when:2d"),
    ("Sănătate", "salute medicina prevenzione ricerca sanitaria when:2d", "sănătate medicină prevenție cercetare when:2d"),
    ("Mediu și climă", "ambiente clima biodiversità energie rinnovabili when:2d", "mediu climă natură energie regenerabilă when:2d"),
    ("Sport", "sport calcio tennis ciclismo campionati when:2d", "sport fotbal tenis competiții campionate when:2d"),
    ("Cultură și cărți", "cultura libri arte musei teatro mostre when:2d", "cultură cărți literatură artă teatru when:2d"),
    ("Călătorii", "viaggi turismo itinerari destinazioni trasporti when:2d", "călătorii turism destinații trasee when:2d"),
    ("Economie și consumatori", "consumatori prezzi risparmio economia famiglie when:2d", "consumatori prețuri economii familie when:2d"),
)
MAX_PER_TOPIC = 4
TOPIC_LIMITS = {"Tehnologie": 24, "Inteligență artificială": 15, "Știință": 15, "Robotică": 10, "Spațiu și astronomie": 10, "Securitate cibernetică": 10}

def topic_limit(category):
    return TOPIC_LIMITS.get(category, MAX_PER_TOPIC)


# Independent verified RSS as fallback when the generic news search is sparse.
# Only headlines, publish dates and links are reused, not full article bodies.
TECHNOLOGY_FEEDS = (
    ("Tehnologie", "TechCrunch Hardware", "https://techcrunch.com/category/hardware/feed/", "techcrunch.com"),
    ("Tehnologie", "The Verge", "https://www.theverge.com/rss/index.xml", "theverge.com"),
    ("Tehnologie", "Ars Technica Gadgets", "https://feeds.arstechnica.com/arstechnica/gadgets", "arstechnica.com"),
)
ITALIAN_TECHNOLOGY_FEEDS = (
    ("Tehnologie", "HDblog", "https://www.hdblog.it/feed/", "hdblog.it"),
    ("Tehnologie", "Hardware Upgrade", "https://feeds.hwupgrade.it/rss_news.xml", "hwupgrade.it"),
    ("Tehnologie", "IlSoftware.it", "https://www.ilsoftware.it/feed/", "ilsoftware.it"),
    ("Tehnologie", "DDay.it", "https://www.dday.it/rss", "dday.it"),
    ("Tehnologie", "SmartWorld", "https://www.smartworld.it/feed", "smartworld.it"),
    ("Tehnologie", "Tom's Hardware Italia", "https://www.tomshw.it/feed/hardware/no-offerte", "tomshw.it"),
    ("Tehnologie", "Tom's Hardware Italia", "https://www.tomshw.it/feed/smartphone/no-offerte", "tomshw.it"),
    ("Tehnologie", "Tom's Hardware Italia", "https://www.tomshw.it/feed/aioperator/no-offerte", "tomshw.it"),
    ("Tehnologie", "Macitynet", "https://www.macitynet.it/feed/", "macitynet.it"),
    ("Tehnologie", "TuttoAndroid", "https://www.tuttoandroid.net/feed/", "tuttoandroid.net"),
    ("Tehnologie", "Agenda Digitale", "https://www.agendadigitale.eu/feed/", "agendadigitale.eu"),
    ("Tehnologie", "Cybersecurity360", "https://www.cybersecurity360.it/feed/", "cybersecurity360.it"),
    ("Tehnologie", "Il Post Tecnologia", "https://www.ilpost.it/tecnologia/feed/", "ilpost.it"),
)


def collect_italian_technology(now, headers):
    """Fetch Italian publishers independently so the live can use every recent brief."""
    from expanded_news import _fetch_one

    articles = []
    with ThreadPoolExecutor(max_workers=10, thread_name_prefix="rdi-tech-it") as pool:
        futures = [
            pool.submit(_fetch_one, spec, now, headers, tech_language="it", item_limit=30)
            for spec in ITALIAN_TECHNOLOGY_FEEDS
        ]
        for future in as_completed(futures):
            publisher, items, error = future.result()
            if error:
                print(f"RDI tecnologia italiana ({publisher}): {error}")
            articles.extend(items)
    return articles


def _fetch_topic(category, query, lang, now, headers):
    params = urllib.parse.urlencode({
        "q": query, "hl": f"{lang}-{'IT' if lang == 'it' else 'RO'}",
        "gl": "IT" if lang == "it" else "RO",
        "ceid": f"{'IT' if lang == 'it' else 'RO'}:{lang}",
    })
    url = "https://news.google.com/rss/search?" + params
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=7) as response:
        root = ET.fromstring(response.read(1_300_000))

    found = []
    for entry in root.findall("./channel/item")[:25]:
        title = html.unescape(entry.findtext("title") or "").strip()
        link = (entry.findtext("link") or "").strip()
        source = html.unescape(entry.findtext("source") or "").strip()
        if not title or not link.startswith("https://") or not source:
            continue
        # Google News often appends the publication after " - ".
        if title.endswith(" - " + source):
            title = title[:-(len(source) + 3)]
        try:
            published = email.utils.parsedate_to_datetime(entry.findtext("pubDate") or "")
            if published.tzinfo is None:
                published = published.replace(tzinfo=dt.timezone.utc)
            published = published.astimezone(dt.timezone.utc)
        except (ValueError, TypeError, OverflowError):
            continue
        if not now - dt.timedelta(hours=48) <= published <= now + dt.timedelta(hours=1):
            continue
        raw_summary = entry.findtext("description") or ""
        summary_text = html.unescape(re.sub(r"<[^>]+>", " ", raw_summary))
        summary_text = re.sub(r"\s+", " ", summary_text).strip()
        if summary_text.casefold().startswith(title.casefold()):
            summary_text = summary_text[len(title):].lstrip(" –-:|")
        if source and summary_text.endswith(" - " + source):
            summary_text = summary_text[:-(len(source) + 3)].strip()
        summary = ""
        if category in {"Tehnologie", "Inteligență artificială", "Robotică", "Securitate cibernetică"}:
            # Keep a short RSS summary for the live card, never a full article excerpt.
            summary = " ".join(summary_text.split()[:22])
        found.append({
            "category": category,
            "language": lang,
            "title": re.sub(r"\s+", " ", title)[:240],
            "url": link,
            "source": source[:90],
            "published": published.isoformat(),
            "summary": summary,
            "image": "",
        })
        if len(found) >= topic_limit(category):
            break
    return found


def collect_topic_news(now, seen_urls, headers, *, italian_technology=None):
    """Fetch topics concurrently; keep a small balanced IT/RO selection per topic."""
    results = defaultdict(lambda: {"it": [], "ro": []})
    with ThreadPoolExecutor(max_workers=6, thread_name_prefix="rdi-topic") as pool:
        futures = {
            pool.submit(_fetch_topic, category, query, lang, now, headers): (category, lang)
            for category, italian, romanian in TOPIC_SEARCHES
            for lang, query in (("it", italian), ("ro", romanian))
        }
        for future in as_completed(futures):
            category, lang = futures[future]
            try:
                results[category][lang] = sorted(
                    future.result(), key=lambda article: article["published"], reverse=True
                )
            except Exception as exc:
                print(f"RDI topic {category} ({lang}): RSS indisponibile ({exc})")

    output = []
    technology_candidates = []
    seen_titles = set()
    for category, _, _ in TOPIC_SEARCHES:
        accepted = 0
        # Alternating outlets/languages prevents a single geography dominating.
        ro, it = results[category]["ro"], results[category]["it"]
        limit = topic_limit(category)
        for index in range(max(len(ro), len(it))):
            for bucket in (ro, it):
                if index >= len(bucket) or accepted >= limit:
                    continue
                article = bucket[index]
                title_key = re.sub(r"[^\w]+", " ", article["title"].casefold()).strip()
                if article["url"] in seen_urls or title_key in seen_titles:
                    continue
                seen_urls.add(article["url"])
                seen_titles.add(title_key)
                if category == "Tehnologie":
                    technology_candidates.append(article)
                else:
                    output.append(article)
                accepted += 1
            if accepted >= limit:
                break
        if category == "Tehnologie":
            # Tech outlets continue to provide reliable dated headlines when
            # the broad Google News technology query produces zero entries.
            from expanded_news import _fetch_one
            fallbacks = (
                collect_italian_technology(now, headers)
                if italian_technology is None else list(italian_technology)
            )
            with ThreadPoolExecutor(max_workers=3, thread_name_prefix="rdi-tech") as pool:
                futures = [pool.submit(_fetch_one, spec, now, headers) for spec in TECHNOLOGY_FEEDS]
                for future in as_completed(futures):
                    try:
                        _publisher, articles, error = future.result()
                        if error:
                            print(f"RDI technology backup: {error}")
                        else:
                            fallbacks.extend(articles)
                    except Exception as exc:
                        print(f"RDI technology backup unavailable: {exc}")
            for article in sorted(fallbacks, key=lambda item: (item["published"], item["url"]), reverse=True):
                title_key = re.sub(r"[^\w]+", " ", article["title"].casefold()).strip()
                if article["url"] in seen_urls or title_key in seen_titles:
                    continue
                seen_urls.add(article["url"])
                seen_titles.add(title_key)
                technology_candidates.append(article)
                accepted += 1
        print(f"RDI topic {category}: {accepted} titoli")
    # Prefer records with a real RSS description, while keeping the published
    # topic capped at its configured limit. The on-screen page filters out
    # title-only cards.
    technology_candidates.sort(
        key=lambda item: (
            len(str(item.get("summary") or "").split()) >= 8,
            item["published"],
        ),
        reverse=True,
    )
    # Reserve room for Italian stories with a brief, which the live can show
    # immediately. Keep space for the existing bilingual news selection.
    live_italian = [
        item for item in technology_candidates
        if item.get("language") == "it" and len(str(item.get("summary") or "").split()) >= 8
    ][:18]
    live_urls = {item["url"] for item in live_italian}
    remaining = [item for item in technology_candidates if item["url"] not in live_urls]
    remaining.sort(key=lambda item: item.get("language") == "it")
    output.extend(live_italian + remaining[:topic_limit("Tehnologie") - len(live_italian)])
    return output
