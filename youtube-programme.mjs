import {freshLiveSources, liveSourceKeys} from './youtube-live-sources.mjs?v=2';

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const storageKey = 'rdi-programme-v1';
const interval = 8 * 60 * 1000;
const discoveryInterval = 16 * 60 * 1000;
const revealDelay = 12000;
const firstEdition = Date.UTC(2027, 0, 2) / 86400000;
const busyFlags = [
  'rdiSpotActive', 'rdiGeoActive', 'rdiTgActive', 'rdiWeatherActive',
  'rdiDjPromoActive', 'rdiPhilosophyActive', 'rdiStoriaActive', 'rdiTop3Active',
  'rdiCameraActive', 'rdiLandscapeActive', 'rdiLicensedVideoActive',
  'rdiListenerMediaActive', 'rdiListenerMessageActive', 'rdiGadgetActive',
];

export function chooseProgramme(now, catalog, saved, stories = [], sources = {}) {
  const local = Object.fromEntries(clock.formatToParts(now).map(({type, value}) => [type, value]));
  const day = [local.year, local.month, local.day].join('-');
  const ordinal = Math.max(0, Date.UTC(+local.year, +local.month - 1, +local.day) / 86400000 - firstEdition);
  const minute = Number(local.hour) * 60 + Number(local.minute);
  const state = {
    day,
    aired: saved.day === day && Array.isArray(saved.aired) ? saved.aired : [],
    lastAt: Number(saved.lastAt) || 0,
    cursor: saved.day === day && Number.isInteger(saved.cursor) ? saved.cursor : 0,
    lastDiscoveryAt: Number(saved.lastDiscoveryAt) || 0,
    discoveryCursor: saved.day === day && Number.isInteger(saved.discoveryCursor) && saved.discoveryCursor >= 0 ? saved.discoveryCursor : 0,
  };

  const slot = catalog.slots.find(entry => {
    const [hour, mins] = entry.at.split(':').map(Number);
    const start = 60 * hour + mins;
    return minute >= start && minute < start + 20 && !state.aired.includes(entry.id);
  });
  if (slot) {
    let slides;
    if (slot.headlines) {
      slides = [...stories].filter(story => story.reviewedTech && story.title && story.summary)
        .sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
        .slice(0, 3).map(story => ({
          title: story.title, text: story.summary, image: slot.image,
          photo: story.image, credit: story.source,
        }));
    } else {
      const edition = slot.editions[ordinal % slot.editions.length];
      slides = [{...edition, image: slot.image}];
    }
    if (slides.length) {
      return {
        label: slot.title, time: slot.at, slides,
        state: {...state, aired: [...state.aired, slot.id], lastAt: now.getTime()},
      };
    }
  }

  if (now.getTime() - state.lastAt < interval) return null;
  const discoveries = (catalog.discoveries || []).filter(item =>
    Array.isArray(item?.choices) && item.choices[item.correct] && item.explanation && item.source);
  if (discoveries.length && now.getTime() - state.lastDiscoveryAt >= discoveryInterval) {
    const item = discoveries[state.discoveryCursor % discoveries.length];
    return {
      label: item.label, slides: [{...item, kind: 'discovery'}],
      state: {...state, lastAt: now.getTime(), lastDiscoveryAt: now.getTime(), discoveryCursor: state.discoveryCursor + 1},
    };
  }
  for (let offset = 0; offset < catalog.breaks.length; offset++) {
    const cursor = state.cursor + offset;
    const entry = catalog.breaks[(ordinal + cursor) % catalog.breaks.length];
    const item = entry.provider ? sources[entry.provider] : entry;
    if (item) return {label: item.label, slides: [item],
      state: {...state, cursor: cursor + 1, lastAt: now.getTime()}};
  }
  return null;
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
        updateNext();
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

  function updateNext() {
    const label = document.getElementById('rdiNextTitle');
    if (!label || !catalog?.slots.length) return;
    const local = Object.fromEntries(clock.formatToParts(new Date()).map(({type,value}) => [type,value]));
    const now = local.hour + ':' + local.minute;
    const slot = catalog.slots.find(item => item.at > now);
    const next = slot || catalog.slots[0];
    label.textContent = (slot ? '' : 'Domani ') + next.at + ' · ' + next.title;
  }
  setInterval(updateNext, 15000);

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
      card.innerHTML = '<div class="rdiProgrammeMedia"><div class="rdiProgrammeVisual"></div><small class="rdiProgrammeCredit"></small></div><div class="rdiProgrammeCopy"><header><span class="rdiProgrammeLabel"></span><span class="rdiProgrammeTime"></span></header><h2 class="rdiProgrammeTitle"></h2><p class="rdiProgrammeText"></p><div class="rdiDiscovery" hidden><ol class="rdiDiscoveryChoices"></ol><div class="rdiDiscoveryResult" hidden><small>La risposta</small><strong></strong><p></p></div></div><div class="rdiProgrammeMetric" hidden><strong class="rdiProgrammeValue"></strong><small class="rdiProgrammePeriod"></small><div class="rdiProgrammeBars"></div></div><small class="rdiProgrammeSource"></small><span class="rdiProgrammeCounter"></span></div>';
      card.querySelector('.rdiProgrammeLabel').textContent = programme.label;
      card.querySelector('.rdiProgrammeTime').textContent = programme.time || '';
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
}

