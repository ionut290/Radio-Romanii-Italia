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
const museumWorks = [
  {id:383480,title:'Quando il vapore faceva immaginare ogni viaggio',text:'Intorno al 1830 Robert Seymour raffigurò il vapore come una forza capace di cambiare persino il modo di camminare e volare. La stampa era una satira sulle promesse della tecnologia.'},
  {id:271707,title:'La Torre Eiffel in una stampa degli anni 1890',text:'Una stampa all’albumina di autore sconosciuto mostra la Torre Eiffel poco dopo il completamento. La tecnica fotografica usava carta trattata con albume d’uovo.'},
  {id:269071,title:'Dalla lastra fotografica alla stampa',text:'Intorno al 1841 Fizeau sperimentò un modo per incidere direttamente la lastra di un dagherrotipo. Poteva così ricavarne più stampe, consumando l’immagine originale.'},
  {id:268267,title:'Un ponte trasportabile sul fiume James',text:'Questa fotografia del 1864 di Andrew Joseph Russell mostra un convoglio destinato a trasportare i materiali di un ponte di barche sul fiume James.'},
  {id:193609,title:'Un orologio rinascimentale che mostra il cielo',text:'Realizzato a Norimberga intorno al 1565–70, questo orologio incorpora un quadrante astronomico. L’astrolabio al centro rappresenta il cielo stellato.'},
];
const projects = [
  {repo:'obsproject/obs-studio',title:'OBS Studio',text:'Lo strumento open source per comporre scene, registrare lo schermo e trasmettere in diretta.'},
  {repo:'godotengine/godot',title:'Godot',text:'Un motore open source per realizzare giochi e applicazioni interattive in due e tre dimensioni.'},
  {repo:'localsend/localsend',title:'LocalSend',text:'Un progetto open source per trasferire file fra dispositivi connessi alla stessa rete locale.'},
  {repo:'audacity/audacity',title:'Audacity',text:'Un editor open source per registrare, tagliare ed elaborare l’audio.'},
];
export const liveSourceKeys = ['nasa','wiki','museum','release','exchange'];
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
  const museum = museumWorks[position % museumWorks.length];
  const release = projects[position % projects.length];
  const end = now.getTime() - 2 * dayMs;
  const start = end - 6 * dayMs;
  return {
    nasa, museum, release, wikiArticle, wikiTitle, wikiImage,
    nasaUrl: 'https://images-api.nasa.gov/search?nasa_id=' + encodeURIComponent(nasa.id),
    museumUrl: 'https://collectionapi.metmuseum.org/public/collection/v1/objects/' + museum.id,
    releaseUrl: 'https://api.github.com/repos/' + release.repo + '/releases/latest',
    exchangeUrl: 'https://data-api.ecb.europa.eu/service/data/EXR/D.RON.EUR.SP00.A?format=csvdata&detail=dataonly&lastNObservations=7',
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

export function museumSlide(work, data) {
  const photo = data?.primaryImageSmall || data?.primaryImage;
  if (data?.objectID !== work.id || data.isPublicDomain !== true ||
      typeof photo !== 'string' || !/^https:\/\/images\.metmuseum\.org\//i.test(photo)) return null;
  const creator = data.artistDisplayName && data.artistDisplayName !== 'Unknown'
    ? ' · ' + data.artistDisplayName : '';
  return {
    kind:'museum',label:'Tecnologia d’archivio',title:work.title,
    text:work.text,image:'retro',photo,photoCredit:'The Met · Open Access' + creator,
    source:'The Metropolitan Museum of Art',
  };
}

export function releaseSlide(project, data, now) {
  const published = Date.parse(data?.published_at || '');
  const version = data?.tag_name;
  if (data?.draft !== false || data.prerelease !== false ||
      !Number.isFinite(published) || published > now.getTime() || now.getTime() - published > 100 * dayMs ||
      typeof version !== 'string' || !/^[a-z0-9._+-]{1,28}$/i.test(version) ||
      typeof data.html_url !== 'string' || !data.html_url.startsWith('https://github.com/' + project.repo + '/releases/')) return null;
  return {
    kind:'release',label:'Radar open source',title:project.title,
    text:project.text,image:'analytics',value:version,
    period:'Rilascio stabile · ' + new Date(published).toLocaleDateString('it-IT',{timeZone:'Europe/Rome'}),
    source:'GitHub · ' + project.repo,
  };
}

export function exchangeSlide(csv, now) {
  const [header,...lines] = String(csv || '').replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  const columns = header.split(',');
  const dateIndex = columns.indexOf('TIME_PERIOD');
  const valueIndex = columns.indexOf('OBS_VALUE');
  const keyIndex = columns.indexOf('KEY');
  if (dateIndex < 0 || valueIndex < 0 || keyIndex < 0) return null;
  const observations = new Map();
  for (const line of lines) {
    const fields = line.split(',');
    const date = fields[dateIndex];
    const value = Number(fields[valueIndex]);
    if (fields[keyIndex] !== 'EXR.D.RON.EUR.SP00.A' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(value) || value <= 0 || date > now.toISOString().slice(0,10)) continue;
    observations.set(date,value);
  }
  const [day, rate] = [...observations].sort(([a],[b]) => a.localeCompare(b)).at(-1) || [];
  if (!day || now.getTime() - Date.parse(day) > 10 * dayMs) return null;
  return {
    kind:'exchange',label:'Italia e Romania in cifre',title:'Quanto vale un euro in lei',
    text:'Tasso di riferimento. Il cambio effettivo può variare in base all’operatore.',
    image:'city',value:new Intl.NumberFormat('it-IT',{minimumFractionDigits:4,maximumFractionDigits:4}).format(rate)+' RON',
    period:'1 EUR · Rilevazione ' + day.split('-').reverse().join('/'),
    source:'Banca centrale europea · EUR/RON',
  };
}

export async function freshLiveSources(now = new Date(), request = fetch, keys = liveSourceKeys) {
  const urls = liveSourceRequests(now);
  const requests = {
    nasa:[urls.nasaUrl, 'json', data => nasaSlide(urls.nasa, data)],
    wiki:[urls.wikiUrl, 'json', data => wikiSlide(urls, data)],
    museum:[urls.museumUrl, 'json', data => museumSlide(urls.museum, data)],
    release:[urls.releaseUrl, 'json', data => releaseSlide(urls.release, data, now)],
    exchange:[urls.exchangeUrl, 'text', data => exchangeSlide(data, now)],
  };
  const get = async ([url, format, parse]) => {
    try {
      const response = await request(url, {
        cache: 'no-store', signal: AbortSignal.timeout(6500),
      });
      if (response.ok) return parse(await response[format]());
    } catch (error) {
      console.warn('Fonte live RDI temporaneamente indisponibile', error.message);
    }
    return null;
  };
  return Object.fromEntries(await Promise.all(keys.map(async key => [key, await get(requests[key])])));
}
