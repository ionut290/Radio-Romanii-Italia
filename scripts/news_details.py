"""Attach reviewed original reporting to RSS entries without synthesizing facts."""
import json
from pathlib import Path


def _read_items(path):
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
        return data.get('items') if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def enrich_items(items, path=Path('data/news-summaries.json'), *,
                 tech_path=Path('data/news-tech-articles.json')):
    records = _read_items(path)
    if not isinstance(records, dict):
        records = {}
    tech = _read_items(tech_path)
    by_url = {
        row['url'].rstrip('/'): row for row in tech
        if isinstance(row, dict) and isinstance(row.get('url'), str)
    } if isinstance(tech, list) else {}
    for item in items:
        url = str(item.get('url') or '')
        detail = records.get(str(item.get('id') or url), records.get(url))
        if detail is None and not item.get('extended_summary'):
            detail = by_url.get(url.rstrip('/'))
        if not isinstance(detail, dict):
            continue
        body = detail.get('body')
        sources = detail.get('source_urls')
        if not (isinstance(body, str) and body.strip() and isinstance(sources, list)
                and any(isinstance(url, str) and url.startswith('https://') for url in sources)):
            continue
        item.update(body=body.strip(), extended_summary=True,
                    content_language=detail.get('content_language', detail.get('language', '')),
                    source_urls=sources)
    return items
