import {freshLiveSources, liveSourceKeys} from './youtube-live-sources.mjs?v=2';


const storageKey = 'rdi-programme-rotation-v2';
const revealDelay = 12000;
const busyFlags = [
  'rdiSpotActive', 'rdiGeoActive', 'rdiTgActive', 'rdiWeatherActive',
  'rdiDjPromoActive', 'rdiPhilosophyActive', 'rdiStoriaActive', 'rdiTop3Active',
  'rdiCameraActive', 'rdiLandscapeActive', 'rdiLicensedVideoActive',
  'rdiListenerMediaActive', 'rdiListenerMessageActive', 'rdiGadgetActive',
];

export function shuffle(items, random = Math.random) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function draw(items, saved, random) {
  const pending = Array.isArray(saved?.pending) ? saved.pending.filter(key => items.has(key)) : [];
  const order = pending.length ? pending : shuffle(items.keys(), random);
  if (order.length > 1 && order[0] === saved?.last) order.push(order.shift());
  const [key, ...remaining] = order;
  return {key, state: {pending: remaining, last: key}};
}

function programmeGroups(catalog, stories, sources) {
  const groups = new Map();
  for (const rubric of catalog.slots) {
    if (rubric.headlines) {
      const headlines = stories.filter(story => story.reviewedTech && story.title && story.summary)
        .sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
        .slice(0, 3).map(story => ({
          title: story.title, text: story.summary, image: rubric.image,
          photo: story.image, credit: story.source,
        }));
      if (headlines.length) groups.set(rubric.id, {label: rubric.title, headlines});
      continue;
    }
    const editions = (rubric.editions || []).map(slide => ({image: rubric.image, ...slide}));
    if (editions.length) groups.set(rubric.id, {label: rubric.title, editions});
  }
  for (const entry of catalog.breaks) {
    const slide = entry.provider ? sources[entry.provider] : entry;
    if (!slide?.title || !slide.label) continue;
    const key = entry.provider ? 'source:' + entry.provider : 'break:' + slide.label;
    if (!groups.has(key)) groups.set(key, {label: slide.label, editions: []});
    groups.get(key).editions.push(slide);
  }
  const discoveries = (catalog.discoveries || []).filter(item =>
    Array.isArray(item?.choices) && item.choices[item.correct] && item.explanation && item.source);
  if (discoveries.length) {
    groups.set('discoveries', {
      editions: discoveries.map(item => ({...item, kind: 'discovery'})),
    });
  }
  return groups;
}

export function chooseProgramme(now, catalog, saved, stories = [], sources = {}, random = Math.random) {
  if (now.getTime() < (saved.nextAt || 0)) return null;
  const groups = programmeGroups(catalog, stories, sources);
  if (!groups.size) return null;
  const {key, state: rubrics} = draw(groups, saved.rubrics, random);
  const group = groups.get(key);
  const playedEditions = {...saved.playedEditions};
  let slides = group.headlines;
  if (!slides) {
    const editions = new Map(group.editions.map(slide => [slide.title, slide]));
    const pick = draw(editions, playedEditions[key], random);
    playedEditions[key] = pick.state;
    slides = [editions.get(pick.key)];
  }
  return {
    label: group.label || slides[0].label,
    slides,
    state: {rubrics, playedEditions, nextAt: now.getTime() + 90000 + Math.floor(random() * 90000)},
  };
}

export function createInterludeRotation(rubrics, random = Math.random) {
  let remaining = [];
  let previous;
  return function start(next, stories) {
    if (!remaining.length) remaining = shuffle(rubrics, random);
    const candidates = [...remaining, ...shuffle(rubrics.filter(rubric => !remaining.includes(rubric)), random)];
    if (candidates.length > 1 && candidates.includes(previous)) {
      candidates.splice(candidates.indexOf(previous), 1);
      candidates.push(previous);
    }
    const started = candidates.find(rubric => rubric(next, stories));
    if (!started) return false;
    remaining = remaining.filter(rubric => rubric !== started);
    previous = started;
    // A missing feed should get another chance on the next cycle.
    if (!candidates.slice(candidates.indexOf(started) + 1).some(rubric => remaining.includes(rubric))) {
      remaining = [];
    }
    return true;
  };
}

export function newsIllustration(story) {
  const content = [story.category, story.title].filter(Boolean).join(' ');
  if (/smartphone|telefono|iphone|android|whatsapp|pixel|galaxy|app\b/i.test(content)) return 'phone';
  if (/intelligen|\bIA\b|\bAI\b|chatgpt|gemini|claude|modello/i.test(content)) return 'ai';
  if (/usb|earbud|auricolar|batteri|power bank|gadget|ricaric/i.test(content)) return 'gear';
  if (/reti|router|wi.fi|sicurezza|cyber/i.test(content)) return 'wifi';
  if (/retro|storia|anni\s+\d{2}/i.test(content)) return 'retro';
  return 'morning';
}

if (typeof window !== 'undefined') setupProgramme();

function setupProgramme() {
  const stage = document.getElementById('stage');
  if (!stage) return;
  let catalog;
  let card;
  let timer;
  let activeImageTimer;
  let answerTimer;
  let state = {};
  const sources = {};
  const attemptedAt = {};
  const loadedAt = {};
  try { state = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch {}
  const pending = new Image();
  pending.src = './images/rdi-programme/day.webp';
  const evening = new Image();
  evening.src = './images/rdi-programme/evening.webp';
  const discovery = new Image();
  discovery.src = './images/rdi-programme/discoveries.webp';

  async function refresh() {
    try {
      const response = await fetch('./data/youtube-programme.json', {
        cache: 'no-store', signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) return;
      const data = await response.json();
      if (Array.isArray(data.slots) && Array.isArray(data.breaks)) {
        catalog = data;
      }
    } catch (error) {
      console.warn('Palinsesto RDI non disponibile', error.message);
    }
  }
  refresh();
  setInterval(refresh, 15 * 60 * 1000);
  const refreshSources = async () => {
    const now = Date.now();
    const minute = 60 * 1000;
    const due = liveSourceKeys.filter(key=>!attemptedAt[key] ||
      now - attemptedAt[key] >= (sources[key] && attemptedAt[key] === loadedAt[key] ? 60 : 10) * minute);
    if (!due.length) return;
    for (const key of due) attemptedAt[key] = now;
    for (const [key, slide] of Object.entries(await freshLiveSources(new Date(now),fetch,due))) {
      if (slide) {
        sources[key] = slide;
        loadedAt[key] = now;
      } else if (now - (loadedAt[key] || 0) > 24 * 60 * minute) {
        delete sources[key];
      }
    }
  };
  refreshSources();
  setInterval(refreshSources, 10 * 60 * 1000);

  function stop() {
    clearTimeout(timer);
    clearTimeout(activeImageTimer);
    clearTimeout(answerTimer);
    card?.remove();
    card = null;
    window.rdiProgrammeActive = false;
  }

  function showSlide(slide, programme, number) {
    card.dataset.kind = slide.kind || '';
    const visual = card.querySelector('.rdiProgrammeVisual');
    visual.dataset.scene = slide.image;
    visual.style.removeProperty('--rdi-archive-photo');
    visual.replaceChildren();
    const credit = card.querySelector('.rdiProgrammeCredit');
    credit.textContent = slide.credit
      ? 'Fonte notizia · ' + slide.credit + ' • Illustrazione RDI'
      : 'Illustrazione RDI generata con IA';
    if (slide.photo && /^(https:\/\/|\/(?!\/)|\.\/(?!\/))/.test(slide.photo)) {
      const photo = document.createElement('img');
      photo.alt = '';
      photo.onload = () => {
        if (photo.parentNode !== visual) return;
        credit.textContent = slide.photoCredit ? 'Foto · ' + slide.photoCredit : 'Fonte notizia · ' + slide.credit;
        if (slide.photoCredit) visual.style.setProperty('--rdi-archive-photo', 'url(' + JSON.stringify(photo.src) + ')');
        photo.classList.add('loaded');
      };
      photo.onerror = () => photo.remove();
      photo.src = slide.photo;
      visual.append(photo);
      activeImageTimer = setTimeout(() => {
        if (!photo.complete || !photo.naturalWidth) photo.remove();
      }, 4500);
    }
    card.querySelector('.rdiProgrammeTitle').textContent = slide.title;
    card.querySelector('.rdiProgrammeText').textContent = slide.text || '';
    card.querySelector('.rdiProgrammeSource').textContent = slide.kind !== 'discovery' && slide.source ? 'Fonte · ' + slide.source : '';
    const quiz = card.querySelector('.rdiDiscovery');
    quiz.hidden = slide.kind !== 'discovery';
    if (!quiz.hidden) showDiscovery(quiz, slide);
    const metrics = card.querySelector('.rdiProgrammeMetric');
    metrics.hidden = !slide.value;
    if (slide.value) {
      metrics.querySelector('.rdiProgrammeValue').textContent = slide.value;
      metrics.querySelector('.rdiProgrammePeriod').textContent = slide.period;
      const points = slide.bars || [];
      const max = Math.max(1,...points.map(({views})=>views));
      const bars = metrics.querySelector('.rdiProgrammeBars');
      bars.hidden = !points.length;
      bars.replaceChildren(...points.map(({label,views})=>{
        const row = document.createElement('span');
        row.setAttribute('aria-label', label + ': ' + views + ' visualizzazioni');
        const bar = document.createElement('i');
        bar.style.setProperty('--rdi-bar', Math.round(100 * views / max) + '%');
        row.append(bar,document.createTextNode(label));
        return row;
      }));
    }
    card.querySelector('.rdiProgrammeCounter').textContent = programme.slides.length > 1
      ? (number + 1) + ' / ' + programme.slides.length : '';
  }

  function showDiscovery(quiz, slide) {
    const choices = quiz.querySelector('.rdiDiscoveryChoices');
    const result = quiz.querySelector('.rdiDiscoveryResult');
    choices.hidden = false;
    result.hidden = true;
    choices.replaceChildren(...slide.choices.map((choice, index) => {
      const option = document.createElement('li');
      const badge = document.createElement('span');
      badge.textContent = 'ABC'[index];
      option.append(badge, document.createTextNode(choice));
      return option;
    }));
    answerTimer = setTimeout(() => {
      if (!card || !quiz.isConnected) return;
      choices.hidden = true;
      result.hidden = false;
      card.querySelector('.rdiProgrammeText').textContent = '';
      result.querySelector('strong').textContent = slide.choices[slide.correct];
      result.querySelector('p').textContent = slide.explanation;
      card.querySelector('.rdiProgrammeSource').textContent = 'Fonte · ' + slide.source;
    }, revealDelay);
  }

  window.rdiProgrammeBreak = {
    stop,
    decorateFallback(node, story) {
      node.classList.add('rdiNewsIllustration');
      node.dataset.scene = newsIllustration(story);
      node.textContent = '';
    },
    startIfDue(next, stories) {
      if (!catalog || card || busyFlags.some(flag => window[flag])) return false;
      const programme = chooseProgramme(new Date(), catalog, state, stories, sources);
      if (!programme) return false;
      state = programme.state;
      try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
      window.rdiPauseNews?.();
      window.rdiProgrammeActive = true;
      card = document.createElement('section');
      card.className = 'rdiProgrammeCard';
      card.setAttribute('aria-label', programme.label);
      card.innerHTML = '<div class="rdiProgrammeMedia"><div class="rdiProgrammeVisual"></div><small class="rdiProgrammeCredit"></small></div><div class="rdiProgrammeCopy"><header><span class="rdiProgrammeLabel"></span></header><h2 class="rdiProgrammeTitle"></h2><p class="rdiProgrammeText"></p><div class="rdiDiscovery" hidden><ol class="rdiDiscoveryChoices"></ol><div class="rdiDiscoveryResult" hidden><small>La risposta</small><strong></strong><p></p></div></div><div class="rdiProgrammeMetric" hidden><strong class="rdiProgrammeValue"></strong><small class="rdiProgrammePeriod"></small><div class="rdiProgrammeBars"></div></div><small class="rdiProgrammeSource"></small><span class="rdiProgrammeCounter"></span></div>';
      card.querySelector('.rdiProgrammeLabel').textContent = programme.label;
      stage.append(card);
      const ticker = document.getElementById('tickerText');
      const tickerLabel = document.getElementById('tickerLabel');
      if (ticker && tickerLabel) {
        ticker.textContent = programme.label;
        ticker.style.transform = 'translate(' + (tickerLabel.offsetWidth + 24) + 'px,-50%)';
      }
      const duration = programme.slides.length > 1 ? 18000 : 26000;
      let position = 0;
      const advance = () => {
        clearTimeout(activeImageTimer);
        if (position === programme.slides.length) {
          stop();
          next();
          return;
        }
        showSlide(programme.slides[position], programme, position);
        position++;
        timer = setTimeout(advance, duration);
      };
      advance();
      return true;
    },
  };
  const interludes = createInterludeRotation([
    (next, stories) => window.rdiProgrammeBreak.startIfDue(next, stories),
    next => window.rdiGadgetBreak?.startIfDue(next),
    next => window.rdiWeatherBreak?.startIfDue(next),
    next => window.rdiPhilosophyBreak?.startIfDue(next),
    next => window.rdiStoriaBreak?.startIfDue(next),
    next => window.rdiDjPromoBreak?.startIfDue(next),
    next => window.rdiLicensedVideoNews?.startIfDue(next),
    next => window.rdiCameraBreak?.startIfDue(next),
    next => window.rdiLandscapeBreak?.startIfDue(next),
    next => window.rdiListenerMediaBreak?.startIfDue(next),
    next => window.rdiListenerMessageBreak?.startIfDue(next),
  ]);
  window.rdiStartRandomInterlude = (next, stories) => {
    if (window.rdiProgrammeActive || busyFlags.some(flag => window[flag])) return false;
    return interludes(next, stories);
  };
}

