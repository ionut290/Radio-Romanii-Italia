#!/usr/bin/env python3
"""Read-only public and Oracle checks for the RDI live control room."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import time
from urllib.request import Request, urlopen

PUBLIC = "https://radioromanii.duckdns.org/"
AZURACAST = "https://radio-romanii-italia.duckdns.org/api/nowplaying/radio-romanii-italia"
IMAGE_ROOT = "images/rdi-programme/"


@dataclass(frozen=True)
class Result:
    label: str
    status: str
    detail: str


def fetch(url, limit=1_000_000, verify_again=False):
    if verify_again:
        url += ("&" if "?" in url else "?") + "regia=" + str(time.time_ns())
    req = Request(url, headers={"User-Agent": "RDI Regia Agent/1.0", "Cache-Control": "no-cache"})
    with urlopen(req, timeout=9) as response:
        return response.read(limit)


def read_json(path, verify_again):
    url = path if path.startswith("https://") else PUBLIC + path
    return json.loads(fetch(url, verify_again=verify_again))


def verify(label, probe):
    for attempt in range(2):
        try:
            return Result(label, "OK", probe(bool(attempt)))
        except (OSError, ValueError, TypeError, UnicodeError, KeyError) as error:
            if attempt == 1:
                return Result(label, "Da verificare", str(error))
            time.sleep(2)


def need(condition, detail):
    if not condition:
        raise ValueError(detail)


def page(retry):
    build = read_json("data/youtube-build.json", retry)["build"]
    html = fetch(PUBLIC + "youtube-news.html", verify_again=retry).decode("utf-8")
    need(isinstance(build, str) and build and f"RDI_YOUTUBE_BUILD='{build}'" in html,
         "Il codice della pagina pubblica non coincide con la versione del palinsesto.")
    need("youtube-programme.mjs" in html, "Il modulo della regia manca nella pagina.")
    return "Pagina e versione del palinsesto coincidono."


def news(retry):
    feed = read_json("news.json", retry)
    updated = datetime.fromisoformat(feed["updated_at"].replace("Z", "+00:00"))
    minutes = (datetime.now(timezone.utc) - updated).total_seconds() / 60
    stories = feed.get("live_tech_items")
    need(isinstance(stories, list) and bool(stories), "Il feed tech non contiene notizie.")
    need(-15 <= minutes <= 90, f"Data del feed tech fuori finestra ({round(minutes)} min).")
    briefs = read_json("data/youtube-tech-briefs.json", retry).get("items")
    need(isinstance(briefs, list) and bool(briefs), "Le schede tech verificate non sono disponibili.")
    return f"{len(stories)} notizie tech nel feed, {len(briefs)} schede con approfondimento."


def editorial(retry):
    catalog = read_json("data/youtube-programme.json", retry)
    slots, breaks = catalog["slots"], catalog["breaks"]
    need(isinstance(slots, list) and bool(slots), "Nessuna fascia programmata.")
    need(isinstance(breaks, list) and any(
        isinstance(card, dict) and card.get("title") and card.get("text") and card.get("image")
        and not card.get("provider") for card in breaks
    ), "Nessuna rubrica locale utilizzabile durante un guasto esterno.")
    fallback = fetch(PUBLIC + IMAGE_ROOT + "evening.webp", limit=12, verify_again=retry)
    need(fallback.startswith(b"RIFF") and fallback.endswith(b"WEBP"),
         "Immagine di riserva non utilizzabile.")
    gadgets = read_json("data/youtube-gadgets.json", retry).get("items")
    need(isinstance(gadgets, list) and bool(gadgets), "Il catalogo dei gadget è vuoto.")
    discoveries = catalog.get("discoveries", [])
    need(isinstance(discoveries, list), "Il catalogo delle scoperte ha un formato inatteso.")
    for card in discoveries:
        need(isinstance(card, dict), "Una scheda delle scoperte non è valida.")
        choices, correct = card.get("choices"), card.get("correct")
        need(isinstance(choices, list) and len(choices) in (2,3) and type(correct) is int
             and 0 <= correct < len(choices) and bool(card.get("explanation"))
             and str(card.get("source_url", "")).startswith("https://"),
             "Una scoperta non ha opzioni, soluzione o fonte valida.")
    return f"{len(slots)} fasce, {len(discoveries)} scoperte e {len(gadgets)} gadget. Riserva raggiungibile."


def audio(retry):
    payload = read_json(AZURACAST, retry)
    need(payload.get("is_online") is True, "AzuraCast non indica la stazione come online.")
    return "Stazione online secondo AzuraCast."


def oracle(path):
    if not path or not path.is_file():
        return Result("Server Oracle", "Non verificato", "Controllo dei processi non disponibile.")
    fields = dict(line.split("=", 1) for line in path.read_text().splitlines() if "=" in line)
    if any(fields.get(key) not in {"on", "off"} for key in ("encoder", "browser")):
        return Result("Server Oracle", "Non verificato", "Il controllo remoto non ha restituito entrambi gli stati.")
    encoder = fields["encoder"] == "on"
    browser = fields["browser"] == "on"
    detail = f"FFmpeg {'rilevato' if encoder else 'assente'}, Chromium {'rilevato' if browser else 'assente'}."
    return Result("Server Oracle", "OK" if encoder and browser else "Da verificare", detail)


def render(results):
    rows = ["## RDI · Controllo della regia", "", "| Controllo | Stato | Esito |", "| --- | --- | --- |"]
    for result in results:
        detail = " ".join(result.detail.split()).replace("|", "·")
        rows.append(f"| {result.label} | {result.status} | {detail} |")
    rows += ["", "Rilevazione in sola lettura. I processi attivi sul server non certificano la ricezione su YouTube.", ""]
    return "\n".join(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--oracle-status", type=Path)
    args = parser.parse_args()
    checks = [
        ("Pagina live", page), ("Notizie e schede", news),
        ("Palinsesto e riserva", editorial), ("Audio AzuraCast", audio),
    ]
    with ThreadPoolExecutor(max_workers=len(checks)) as pool:
        results = list(pool.map(lambda check: verify(*check), checks))
    results.append(oracle(args.oracle_status))
    report = render(results)
    print(report)
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        Path(summary).write_text(report, encoding="utf-8")
    return int(any(result.status == "Da verificare" for result in results))


if __name__ == "__main__":
    raise SystemExit(main())
