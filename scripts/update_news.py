#!/usr/bin/env python3
"""Generate a balanced Romanian/Italian/diaspora news feed for GitHub Pages."""
import datetime as dt
import email.utils
import json
import html
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from zoneinfo import ZoneInfo

# Public RSS feeds. We link to original articles and do not reproduce full texts.
# use_publisher_images=False: generate RDI editorial artwork instead of copying photos.
DIRECT_FEEDS = [
    ("România", "https://www.digi24.ro/rss/Stiri/Digi24/", "Digi24", True),
    ("România", "https://hotnews.ro/feed", "HotNews", False),
    ("România", "https://www.g4media.ro/feed", "G4Media", False),
    ("România", "https://www.libertatea.ro/feed", "Libertatea", False),
    ("Italia", "https://www.ansa.it/sito/ansait_rss.xml", "ANSA", True),
    ("Italia", "https://it.euronews.com/rss?format=mrss&level=theme&name=european-union", "Euronews", False),
    ("Diaspora", "https://www.gazetaromaneasca.com/feed/", "Gazeta Românească", False),
]

QUERIES = [
    ("România", "România știri actualitate politică economie sănătate when:2d", "ro", "RO"),
    ("Italia", "Italia notizie cronaca economia lavoro attualità when:2d", "it", "IT"),
    ("Diaspora", "români în Italia diaspora comunitate muncă consulat when:7d", "ro", "RO"),
    ("Drepturile muncitorilor", "\"romeni in Italia\" drepturi munca pensii patronato sindicat when:7d", "ro", "RO"),
    ("Știri consulare", '"Ambasada României" Italia consulat when:3d', "ro", "RO"),
    ("Știri consulare", '"Consulatul General al României" Italia when:3d', "ro", "RO"),
    ("Drepturile muncitorilor", "site:inps.it lavoratori stranieri pensione assegno unico NASpI when:7d", "it", "IT"),
    ("Drepturile muncitorilor", "site:lavoro.gov.it OR site:ispettorato.gov.it diritti lavoratori stranieri when:7d", "it", "IT"),
    ("Drepturile muncitorilor", "site:inail.it sicurezza lavoro stranieri infortuni when:7d", "it", "IT"),
    ("Diaspora", "site:agenziaentrate.gov.it cittadini UE residenza fiscale tasse when:7d", "it", "IT"),
    ("Diaspora", "romeni Italia scuola figli sanità pensioni cittadinanza when:5d", "it", "IT"),
    ("Diaspora", "comunitatea românească Italia asociație festival eveniment when:5d", "ro", "RO"),
    ("Diaspora", "romeni Bologna Milano Torino Roma Napoli Firenze Padova Verona evenimente when:5d", "ro", "RO"),
    ("Știri consulare", "site:mae.ro Italia consulat români documente programări when:7d", "ro", "RO"),
    ("Știri consulare", "site:econsulat.ro servicii consulare Italia when:14d", "ro", "RO"),
    ("Diaspora", "site:rotalianul.com români Italia when:3d", "ro", "RO"),
    ("Diaspora", "site:gazetaromaneasca.com români Italia when:3d", "ro", "RO"),
    ("Diaspora", "site:stiridiaspora.ro români Italia when:3d", "ro", "RO"),
    ("Diaspora", "site:roma.mae.ro OR site:milano.mae.ro OR site:torino.mae.ro OR site:bologna.mae.ro români when:7d", "ro", "RO"),
]
# One city is scanned at each run: all ten are covered in roughly 100 minutes,
# without flooding Google News or letting a single city dominate the bulletin.
RADAR_CITIES = ("Roma", "Milano", "Torino", "Bologna", "Padova", "Verona", "Firenze", "Napoli", "Genova", "Venezia")
radar_now = dt.datetime.now(dt.timezone.utc)
radar_city = RADAR_CITIES[(radar_now.hour * 6 + radar_now.minute // 10) % len(RADAR_CITIES)]
QUERIES.append(("Diaspora", f'"români" {radar_city} comunitate muncă asociație eveniment when:7d', "ro", "RO"))
WORKER_TERMS = ("român", "români", "românilor", "romania", "romania", "romeno", "romeni", "rumeno", "rumeni", "rumeni", "române", "romane", "moldoven", "diaspora")
WORKER_ITALY_TERMS = ("italia", "italy", "italian", "italien", "inps", "patronato", "cgil", "naspi", "permesso di soggiorno", "contract de muncă", "contracte de muncă", "lavoro")
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; RadioRomaniiItalia/1.1)"}
LIMIT = 18
MAX_PER_CATEGORY = 35
CATEGORY_LIMITS = {"Mondo": 180}  # Subject to the overall feed and per-source limits.
MAX_PER_SOURCE = 18  # Prevent one newsroom from crowding out the others.
MAX_TOTAL = 180
ITALY_CONTEXT = ("italia", "italy", "italian", "romeni", "români", "diaspora", "roma", "milano", "torino", "bologna", "napoli", "sicilia", "trentino", "veneto", "inps", "consulat", "ambasada", "patronato", "permesso", "lavoro")
CONSULAR_CONTEXT = ("românia", "româniei", "român", "romeni", "romeno", "rumeno", "ambasada", "consulat", "econsulat")
items = []
seen = set()
now = radar_now

for category, query, lang, country in QUERIES:
    params = urllib.parse.urlencode({
        "q": query, "hl": f"{lang}-{country}", "gl": country, "ceid": f"{country}:{lang}"
    })
    try:
        request = urllib.request.Request("https://news.google.com/rss/search?" + params, headers=HEADERS)
        with urllib.request.urlopen(request, timeout=6) as response:
            root = ET.fromstring(response.read(2_000_000))
        count = 0
        for entry in root.findall("./channel/item"):
            title = (entry.findtext("title") or "").strip()
            link = (entry.findtext("link") or "").strip()
            source = (entry.findtext("source") or "Google News").strip()
            raw_date = (entry.findtext("pubDate") or "").strip()
            if not title or not link.startswith("https://") or link in seen:
                continue
            try:
                date = email.utils.parsedate_to_datetime(raw_date).astimezone(dt.timezone.utc)
            except (ValueError, TypeError, OverflowError):
                continue
            if date > now + dt.timedelta(hours=1) or now - date > dt.timedelta(days=14 if category == "Știri consulare" else 7):
                continue
            if category in ("Diaspora", "Știri consulare"):
                context = html.unescape(title + " " + (entry.findtext("description") or "")).casefold()
                terms = CONSULAR_CONTEXT if category == "Știri consulare" else ITALY_CONTEXT
                if not any(term in context for term in terms):
                    continue
            if category == "Drepturile muncitorilor":
                context = (title + " " + (entry.findtext("description") or "")).casefold()
                if "site:" not in query and (not any(term in context for term in WORKER_TERMS) or not any(term in context for term in WORKER_ITALY_TERMS)):
                    continue
            seen.add(link)
            description = re.sub(r"<[^>]+>", " ", entry.findtext("description") or "")
            description = html.unescape(re.sub(r"\s+", " ", description)).strip()
            if description.lower().startswith(title.lower()[:35]):
                description = ""
            items.append({
                "category": category, "title": title[:240], "url": link,
                "source": source[:90], "published": date.isoformat(),
                "summary": description, "image": ""
            })
            count += 1
            if count >= LIMIT:
                break
        print(f"{category}: {count} articole")
    except Exception as exc:
        print(f"Nu s-au putut prelua știrile {category}: {exc}")

# Dedicated consular queries: Google News indexes institutional releases inconsistently.
# Keep only official Romanian diplomatic pages or AGERPRES embassy communiques.
CONSULAR_QUERIES = [
    '"Ambasada României în Italia" site:agerpres.ro/comunicate/ when:3d',
    'site:roma.mae.ro "comunicat" when:3d',
    'site:bologna.mae.ro "consulat" when:3d',
    '"Consulatul General al României" Italia site:agerpres.ro/comunicate/ when:3d',
]
for query in CONSULAR_QUERIES:
    params = urllib.parse.urlencode({"q": query, "hl": "ro-RO", "gl": "RO", "ceid": "RO:ro"})
    try:
        request = urllib.request.Request("https://news.google.com/rss/search?" + params, headers=HEADERS)
        with urllib.request.urlopen(request, timeout=6) as response:
            root = ET.fromstring(response.read(2_000_000))
        for entry in root.findall("./channel/item")[:15]:
            title = (entry.findtext("title") or "").strip()
            link = (entry.findtext("link") or "").strip()
            source = (entry.findtext("source") or "").strip()
            try:
                date = email.utils.parsedate_to_datetime(entry.findtext("pubDate") or "").astimezone(dt.timezone.utc)
            except (ValueError, TypeError, OverflowError):
                continue
            if not title or not link.startswith("https://") or link in seen or date > now + dt.timedelta(hours=1) or now - date > dt.timedelta(days=30):
                continue
            # Google News RSS links point to news.google.com, not to the publisher.
            # Validate the publisher field and title instead of testing the redirect URL.
            publisher = source.casefold()
            headline = title.casefold()
            official = any(host in publisher for host in ("mae.ro", "agerpres"))
            diplomatic = any(word in headline for word in (
                "ambasada româniei", "ambasadei româniei",
                "consulatul româniei", "consulatului româniei",
                "consulatul general", "consulatului general",
                "ambasadorul româniei", "ambasadoarea româniei",
                "gabriela dancău", "servicii consulare", "misiunea diplomatică"
            ))
            if not (official and diplomatic):
                continue
            seen.add(link)
            raw = entry.findtext("description") or ""
            summary = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", raw))).strip()
            items.append({"category": "Știri consulare", "title": title[:240], "url": link,
                          "source": source[:90] or "Comunicat oficial", "published": date.isoformat(),
                          "summary": summary, "image": ""})
    except Exception as exc:
        print(f"Sursa consulară indisponibilă ({query}): {exc}")

# Direct publisher feeds may provide genuine summaries and image metadata.
# Only RSS excerpts are displayed; full articles remain at the publisher.
for category, feed_url, publisher, use_publisher_images in DIRECT_FEEDS:
    try:
        request = urllib.request.Request(feed_url, headers=HEADERS)
        with urllib.request.urlopen(request, timeout=6) as response:
            root = ET.fromstring(response.read(2_000_000))
        fresh = []
        for entry in root.findall("./channel/item")[:25]:
            title = (entry.findtext("title") or "").strip()
            link = (entry.findtext("link") or "").strip()
            if not title or not link.startswith("https://") or link in seen:
                continue
            try:
                published = email.utils.parsedate_to_datetime(entry.findtext("pubDate") or "").astimezone(dt.timezone.utc)
            except (ValueError, TypeError, OverflowError):
                continue
            if published > now + dt.timedelta(hours=1) or now - published > dt.timedelta(days=7):
                continue
            raw = entry.findtext("description") or ""
            summary = html.unescape(re.sub(r"<[^>]+>", " ", raw))
            summary = re.sub(r"\s+", " ", summary).strip()
            image = ""
            if use_publisher_images:
                for child in entry.iter():
                    local = child.tag.split("}")[-1].lower()
                    candidate = child.attrib.get("url", "")
                    if local in ("thumbnail", "content", "enclosure") and candidate.startswith("https://"):
                        mime = child.attrib.get("type", "")
                        if mime.startswith("image/") or local == "thumbnail" or re.search(r"\.(jpg|jpeg|png|webp)(\?|$)", candidate, re.I):
                            image = candidate
                            break
                if not image:
                    match = re.search(r'<img[^>]+src=["\'](https://[^"\']+)', raw, re.I)
                    if match:
                        image = html.unescape(match.group(1))
            # Publisher text is only a brief excerpt; link stays with the original.
            summary = summary[:360]
            fresh.append({"category": category, "title": title[:240], "url": link,
                          "source": publisher, "published": published.isoformat(),
                          "summary": summary, "image": image})
            seen.add(link)
        # Add direct RSS without removing other publishers in the category.
        if fresh:
            items.extend(fresh[:LIMIT])
        print(f"{publisher}: {len(fresh)} știri RSS")
    except Exception as exc:
        print(f"{publisher} RSS indisponibil: {exc}")

# Independent institutional desk: authenticated EU, NATO and public-service bulletins.
# A missing institutional feed must never block regular RDI news updates.
from institutional_news import get_official_items
institutional = get_official_items(now, seen, HEADERS)
items.extend(institutional)
print(f"Comunicazioni istituzionali importate: {len(institutional)}")

# Additional direct, verified publishers imported concurrently to limit runtime.
from expanded_news import collect_extra_news
extra = collect_extra_news(now, seen, HEADERS)
items.extend(extra)
print(f"Altri titoli raccolti da fonti verificate: {len(extra)}")

# Dedicated culture, science and daily-life topics, balanced by language.
# Existing diaspora and public-service reporting remains intact.
from topic_news import TOPIC_SEARCHES, collect_italian_technology, collect_topic_news, topic_limit
CATEGORY_LIMITS.update({category: topic_limit(category) for category, _, _ in TOPIC_SEARCHES})
italian_technology = collect_italian_technology(now, HEADERS)
topic_items = collect_topic_news(now, seen, HEADERS, italian_technology=italian_technology)
items.extend(topic_items)
print(f"Nuovi titoli tematici raccolti: {len(topic_items)}")

output = Path("news.json")
if not items:
    if output.exists():
        print("Sursele indisponibile; păstrez ultima versiune.")
        raise SystemExit(0)
    raise SystemExit("Nu există știri și nici versiune anterioară.")
# Preserve verified, editorially written consular stories across automatic refreshes.
# Keep source URLs as stable IDs and retain only the last 45 days.
if output.exists():
    try:
        previous = json.loads(output.read_text(encoding="utf-8")).get("items", [])
        current_urls = {item["url"] for item in items}
        for item in previous:
            if item.get("category") != "Știri consulare" or not item.get("editorial_verified"):
                continue
            try:
                published = dt.datetime.fromisoformat(item["published"].replace("Z", "+00:00"))
            except (KeyError, TypeError, ValueError):
                continue
            if item.get("url") not in current_urls and now - published <= dt.timedelta(days=45):
                items.append(item)
                current_urls.add(item["url"])
    except (OSError, ValueError, TypeError) as exc:
        print(f"Arhiva consulară nu poate fi citită: {exc}")
# If an RSS endpoint temporarily returns no items, do not erase valid recent
# reporting from the last published feed. Articles are still removed after 48h.
previous_live_tech = []
if output.exists():
    try:
        previous_feed = json.loads(output.read_text(encoding="utf-8"))
        previous_items = previous_feed.get("items", [])
        previous_live_tech = previous_feed.get("live_tech_items", [])
        current_urls = {str(article.get("url", "")).strip() for article in items}
        restored = 0
        for old in previous_items:
            if not isinstance(old, dict):
                continue
            old_url = str(old.get("url", "")).strip()
            if old_url and old_url not in current_urls and old.get("title") and old.get("published"):
                items.append(old)
                current_urls.add(old_url)
                restored += 1
        print(f"Articoli recenti conservati dal ciclo precedente: {restored}")
    except (OSError, ValueError, TypeError) as exc:
        print(f"Archivio precedente non disponibile: {exc}")

# Keep the public feed strictly limited to the last 48 hours, including
# previously verified consular stories. Invalid timestamps are discarded.
cutoff = now - dt.timedelta(hours=48)
today_italy = now.astimezone(ZoneInfo("Europe/Rome")).date()
def is_recent(item):
    try:
        date = dt.datetime.fromisoformat(item["published"].replace("Z", "+00:00"))
        return cutoff <= date.astimezone(dt.timezone.utc) <= now + dt.timedelta(hours=1)
    except (KeyError, TypeError, ValueError, AttributeError):
        return False

items = [item for item in items if is_recent(item)]
# RSS country identifies the publisher, not necessarily where a story occurs.
# Require an unambiguous geographic cue for country sections.
# Mixed or unclear references stay in Mondo, with no country-specific video.
_GEO_CUES = {
    "Italia": r"italia|italiei|italy|italian[oaie]|italien[ei]|roma|rome|milano|milan|napoli|naples|torino|turin|bologna|venezia|venice|firenze|sicilia|sardegna|sardinia|lombardia|toscana|quirinale",
    "România": r"românia|româniei|romania|romaniei|bucharest|bucurești|bucuresti|bucureșt[ie]|sighișoara|sighisoara|cluj|timișoara|timisoara|constanța|constanta|craiova|iași|iasi|brașov|brasov|marmația",
    "Mondo": r"ucraina|ucrain[aei]|ukraine|kyiv|kiev|rusia|rusiei|russia|moscova|moscow|belarus|moldova|israel|gaza|palestina|germania|germaniei|germany|berlin|franța|franta|france|paris|spania|spaniei|spagna|spain|madrid|cuba|serbia|bulgaria|polonia|poland|china|beijing|japonia|giappone|japan|turcia|turchia|turkey|istanbul|sua|stati uniti|stati uniti d'america|united states|washington|regatul unit|regno unito|londra|london|iran|irak|iraq|ormuz",
}
_GEO_PATTERNS = {key: re.compile(r"(?<!\w)(?:" + pattern + r")(?!\w)", re.IGNORECASE) for key, pattern in _GEO_CUES.items()}
def geographic_category(item):
    title = str(item.get("title") or "")
    matches = {key for key, pattern in _GEO_PATTERNS.items() if pattern.search(title)}
    if not matches:
        summary = str(item.get("summary") or "")
        matches = {key for key, pattern in _GEO_PATTERNS.items() if pattern.search(summary)}
    return next(iter(matches)) if len(matches) == 1 else "Mondo"

for item in items:
    if item.get("category") in ("Italia", "România"):
        item["category"] = geographic_category(item)

# Păstrăm doar știrile din ultimele 48 de ore, fără eliminare pe baza zilei calendaristice.
items.sort(key=lambda x: x["published"], reverse=True)
# Consular stories must concern Romania's missions or travel guidance for Italy.
# Also avoid repeated reports of the same Italy transport protests under different headlines.
filtered = []
seen_consular_events = set()
for item in items:
    if item.get("category") == "Știri consulare" and not item.get("editorial_verified"):
        headline = item.get("title", "").casefold()
        italian_relevance = any(term in headline for term in ("italia", "italiei", "italy", "italiano", "roma", "milano", "torino", "bologna", "napoli", "sicilia", "consulatul româniei", "consulatul general al româniei", "ambasada româniei în italia"))
        consular_relevance = any(term in headline for term in ("mae", "consulat", "ambasad", "atenționare de călătorie", "avertisment pentru români", "servicii consulare"))
        if not italian_relevance or not consular_relevance:
            continue
        event_key = None
        if any(term in headline for term in ("transportator", "camion", "tir-uri")) and any(term in headline for term in ("protest", "blocaj", "blocat", "trafic")):
            event_key = "italia-proteste-transportatori"
        if event_key and event_key in seen_consular_events:
            continue
        if event_key:
            seen_consular_events.add(event_key)
    filtered.append(item)
items = filtered

# Remove repeat headlines carried by different syndication links.
deduped = []
seen_titles = set()
for item in items:
    title_key = re.sub(r"[^\w]+", " ", item.get("title", "").rsplit(" - ", 1)[0].casefold()).strip()
    if title_key and title_key in seen_titles:
        continue
    if title_key:
        seen_titles.add(title_key)
    deduped.append(item)
items = deduped
# Rotate across categories to prevent a high-volume feed from hiding
# diaspora, consular and NATO reporting. Keep newest first within each section.
from collections import defaultdict, deque
queues = defaultdict(deque)
for article in items:
    queues[article["category"]].append(article)
category_order = list(queues)
per_category = {}
per_source = {}
balanced = []
while category_order and len(balanced) < MAX_TOTAL:
    next_order = []
    for category in category_order:
        if len(balanced) >= MAX_TOTAL:
            break
        if per_category.get(category, 0) >= CATEGORY_LIMITS.get(category, MAX_PER_CATEGORY):
            continue
        group = queues[category]
        while group:
            article = group.popleft()
            publisher = article.get("source", "").casefold().strip() or "sconosciuta"
            if per_source.get(publisher, 0) >= MAX_PER_SOURCE:
                continue
            balanced.append(article)
            per_category[category] = per_category.get(category, 0) + 1
            per_source[publisher] = per_source.get(publisher, 0) + 1
            break
        if group and per_category.get(category, 0) < CATEGORY_LIMITS.get(category, MAX_PER_CATEGORY):
            next_order.append(category)
    category_order = next_order
items = sorted(balanced, key=lambda x: x["published"], reverse=True)
print("Categorie pubblicate: " + ", ".join(
    f"{category}: {count}" for category, count in sorted(per_category.items())
))
print("Fonti pubblicate: " + ", ".join(
    f"{publisher}: {count}" for publisher, count in sorted(per_source.items())
))

# Transparent provenance lets the desk give precedence to institutions and
# identify community reporting without treating it as an official notice.
OFFICIAL_SOURCES = ("mae.ro", "econsulat", "inps", "inail", "lavoro.gov.it", "ispettorato", "agenziaentrate", "agerpres", "commissione europea", "parlamento europeo", "consiglio dell\u0027ue", "nato", "onu", "ministero degli esteri")
COMMUNITY_SOURCES = ("rotalianul", "gazeta românească", "gazetaromaneasca", "știri diaspora", "stiridiaspora")
for item in items:
    provenance = f"{item.get('source', '')} {item.get('url', '')}".casefold()
    item["source_tier"] = (
        "official" if item.get("source_type") == "comunicato_istituzionale" or item.get("source_tier") == "official" or any(name in provenance for name in OFFICIAL_SOURCES)
        else "community" if any(name in provenance for name in COMMUNITY_SOURCES)
        else "news"
    )

from news_details import enrich_items
enrich_items(items)
from news_illustrations import fill_missing_images
# Preserve publisher imagery; otherwise draw a distinct cover from the categorized photo bank,
# with a unique SVG fallback when no relevant unused photo remains.
fill_missing_images(items)
public_by_url = {item["url"]: item for item in items}
live_tech_items = []
live_urls = set()
live_titles = set()
for item in sorted(italian_technology + previous_live_tech, key=lambda x: x["published"], reverse=True):
    if not is_recent(item):
        continue
    url = item["url"].rstrip("/")
    title = re.sub(r"[^\w]+", " ", item["title"].casefold()).strip()
    if url in live_urls or title in live_titles:
        continue
    live_urls.add(url)
    live_titles.add(title)
    live_tech_items.append(public_by_url.get(item["url"], item))
enrich_items(live_tech_items)
output.write_text(json.dumps({
    "updated_at": now.isoformat(), "items": items, "live_tech_items": live_tech_items
}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"Publicate {len(items)} știri.")
print(f"RDI live: {len(live_tech_items)} notizie tech italiane.")

