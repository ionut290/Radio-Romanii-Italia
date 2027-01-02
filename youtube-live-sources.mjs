const archive = [
  {
    id: 'NHQ202211080003', title: 'Un’eclissi lunare sopra Artemis I',
    text: 'L’8 novembre 2022 la Luna eclissata era visibile sopra il razzo SLS e la capsula Orion, sulla rampa del Kennedy Space Center.',
    credit: 'NASA / Joel Kowsky',
  },
  {
    id: 'GSFC_20171208_Archive_e001788', title: 'La Terra vista da sei orbite',
    text: 'Questa Blue Marble dell’emisfero orientale unisce immagini raccolte dal satellite Suomi NPP in sei orbite il 23 gennaio 2012.',
    credit: 'NASA / Goddard Space Flight Center',
  },
  {
    id: 'as17-137-20979', title: 'Il rover di Apollo 17 a Taurus–Littrow',
    text: 'La fotografia del 12 dicembre 1972 mostra il veicolo lunare e la riparazione improvvisata del parafango, usata per contenere la polvere.',
    credit: 'NASA / Johnson Space Center',
  },
  {
    id: 'PIA24542', title: 'Perseverance e Ingenuity su Marte',
    text: 'Il ritratto del rover con il piccolo elicottero è composto da 62 immagini della camera WATSON, scattate il 6 aprile 2021.',
    credit: 'NASA / JPL-Caltech / MSSS',
  },
  {
    id: 'GRC-2025-C-01604', title: 'La Luna durante l’eclissi di marzo 2025',
    text: 'La Luna appare rossastra durante l’eclissi del 14 marzo 2025, fotografata dalla struttura di prova Armstrong a Sandusky, in Ohio.',
    credit: 'NASA / Sara Lowthian-Hanna',
  },
];
const articles = [
  ['Intelligenza_artificiale', 'Intelligenza artificiale', 'analytics'],
  ['Sistema_solare', 'Sistema solare', 'city'],
  ['Robotica', 'Robotica', 'robotics'],
  ['Smartphone', 'Smartphone', 'phone'],
  ['Fotografia_digitale', 'Fotografia digitale', 'camera'],
  ['Software_libero', 'Software libero', 'analytics'],
  ['Energia_solare', 'Energia solare', 'solar'],
];
const dayMs = 86400000;
const dayKey = date => date.toISOString().slice(0, 10).replace(/-/g, '');
const italyDay = new Intl.DateTimeFormat('fr-CA', {
  timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
});
const dateLabel = day => day.slice(6, 8) + '/' + day.slice(4, 6);
const number = new Intl.NumberFormat('it-IT');

export function liveSourceRequests(now = new Date()) {
  const localDay = italyDay.format(now);
  const position = Math.floor(Date.parse(localDay + 'T00:00:00Z') / dayMs);
  const nasa = archive[position % archive.length];
  const [wikiArticle, wikiTitle, wikiImage] = articles[position % articles.length];
  const end = now.getTime() - 2 * dayMs;
  const start = end - 6 * dayMs;
  return {
    nasa, wikiArticle, wikiTitle, wikiImage,
    nasaUrl: 'https://images-api.nasa.gov/search?nasa_id=' + encodeURIComponent(nasa.id),
    wikiUrl: 'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/it.wikipedia.org/all-access/user/' +
      encodeURIComponent(wikiArticle) + '/daily/' + dayKey(new Date(start)) + '/' + dayKey(new Date(end)),
  };
}

export function nasaSlide(request, payload) {
  const match = payload?.collection?.items?.find(item => item.data?.some(data => data.nasa_id === request.id));
  const links = Array.isArray(match?.links) ? match.links : [];
  const photo = links.find(link => link.rel === 'preview')?.href || links[0]?.href;
  if (typeof photo !== 'string' || !/^https:\/\/images-assets\.nasa\.gov\/image\//i.test(photo)) return null;
  return {
    kind: 'nasa', label: 'Foto dallo spazio', title: request.title,
    text: request.text, image: 'evening', photo, photoCredit: request.credit,
    source: 'NASA Image and Video Library',
  };
}

export function wikiSlide(request, payload) {
  const rows = new Map();
  if (!Array.isArray(payload?.items)) return null;
  for (const item of payload.items) {
    if (item.article !== request.wikiArticle || !/^\d{10}$/.test(item.timestamp) ||
        !Number.isSafeInteger(item.views) || item.views < 0) continue;
    rows.set(item.timestamp.slice(0, 8), item.views);
  }
  const days = [...rows].sort(([a],[b]) => a.localeCompare(b));
  if (days.length !== 7) return null;
  const total = days.reduce((sum, [,views]) => sum + views, 0);
  return {
    kind: 'wiki', label: 'Tech in numeri', title: request.wikiTitle,
    text: 'Visualizzazioni della voce su Wikipedia in italiano.',
    image: request.wikiImage, value: number.format(total),
    period: 'Dal ' + dateLabel(days[0][0]) + ' al ' + dateLabel(days[6][0]) + '/' + days[6][0].slice(0, 4),
    bars: days.map(([date, views]) => ({label: dateLabel(date), views})),
    source: 'Wikimedia Analytics',
  };
}

export async function freshLiveSources(now = new Date(), request = fetch) {
  const urls = liveSourceRequests(now);
  const get = async (url, parse) => {
    try {
      const response = await request(url, {
        cache: 'no-store', signal: AbortSignal.timeout(6500),
      });
      if (response.ok) return parse(await response.json());
    } catch (error) {
      console.warn('Fonte live RDI temporaneamente indisponibile', error.message);
    }
    return null;
  };
  const [nasa, wiki] = await Promise.all([
    get(urls.nasaUrl, data => nasaSlide(urls.nasa, data)),
    get(urls.wikiUrl, data => wikiSlide(urls, data)),
  ]);
  return {nasa, wiki};
}
