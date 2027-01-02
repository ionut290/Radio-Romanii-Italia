import {readFileSync} from 'node:fs';
import {setImmediate as ready} from 'node:timers/promises';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import {chooseProgramme, createInterludeRotation, newsIllustration} from '../youtube-programme.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const catalog = JSON.parse(read('data/youtube-programme.json'));
const night = new Date('2027-01-02T03:12:07+01:00');
const afternoon = new Date('2027-07-14T16:07:31+02:00');

test('an editorial rubric can play at any time and retains a variable cooldown', () => {
  const local = {slots: [catalog.slots.find(rubric => rubric.id === 'digital-practice')], breaks: []};
  for (const date of [night, afternoon]) {
    const first = chooseProgramme(date, local, {}, [], {}, () => 0.5);
    assert.equal(first.label, 'Software e diritti digitali');
    assert.equal(first.time, undefined);
    assert.equal(first.state.nextAt - date.getTime(), 135000);
    assert.equal(chooseProgramme(new Date(date.getTime() + 1000), local, first.state), null);
    const second = chooseProgramme(new Date(first.state.nextAt), local, first.state, [], {}, () => 0.5);
    assert.notEqual(second.slides[0].title, first.slides[0].title);
  }
  assert(catalog.slots.every(rubric => !Object.hasOwn(rubric, 'at')));
});

test('headlines use three recent reviewed stories and local illustrated cards survive an outage', () => {
  const headlines = {slots: catalog.slots.filter(rubric => rubric.headlines), breaks: []};
  const stories = [
    {reviewedTech: true, title: 'Quarto', summary: 'Testo', published: '2027-01-01T10:00Z'},
    {reviewedTech: false, title: 'Ordinario', summary: 'Testo', published: '2027-01-02T05:30Z'},
    {reviewedTech: true, title: 'Prima', summary: 'Testo', published: '2027-01-02T05:20Z'},
    {reviewedTech: true, title: 'Terzo', summary: 'Testo', published: '2027-01-02T05:10Z'},
    {reviewedTech: true, title: 'Secondo', summary: 'Testo', published: '2027-01-02T05:18Z'},
  ];
  assert.deepEqual(chooseProgramme(night, headlines, {}, stories).slides.map(x => x.title),
    ['Prima', 'Secondo', 'Terzo']);
  assert.equal(chooseProgramme(afternoon, headlines, {}), null);
  const local = chooseProgramme(night, catalog, {}, [], {}, () => 0);
  assert(local.slides[0].image);
  assert.equal(newsIllustration({title: 'WhatsApp si aggiorna'}), 'phone');
});

test('a complete shuffle includes tutorials, quizzes and local rubrics before repeating a group', () => {
  let state = {};
  const labels = [];
  for (let turn = 0; turn < 10; turn++) {
    const now = new Date(night.getTime() + turn * 180000);
    const programme = chooseProgramme(now, catalog, state, [], {}, () => 0.5);
    labels.push(programme.slides[0].kind === 'discovery' ? 'quiz' : programme.label);
    state = programme.state;
  }
  assert.equal(new Set(labels).size, labels.length);
  for (const expected of ['Software e diritti digitali', 'IA in pratica', 'quiz', 'Tecnologia di ieri']) {
    assert(labels.includes(expected), expected);
  }
});

test('the interlude rotation gives every eligible module a turn and skips unavailable feeds', () => {
  const seen = [];
  const handler = label => () => { seen.push(label); return true; };
  const rotate = createInterludeRotation([handler('meteo'), () => false, handler('gadget'), handler('notizie')], () => 0);
  for (let i = 0; i < 6; i++) assert(rotate(() => {}, []));
  assert.equal(new Set(seen.slice(0, 3)).size, 3);
  assert.equal(new Set(seen.slice(3, 6)).size, 3);
  assert.notEqual(seen[2], seen[3]);
  assert.equal(createInterludeRotation([() => false])(() => {}, []), false);
});

test('the live page registers other interludes with the shared rotation', () => {
  const page = read('youtube-news.html');
  assert.match(page, /rdiStartRandomInterlude\?\.\(nextNews,stories\)/);
  for (const widget of ['Gadget', 'Weather', 'Philosophy', 'Storia', 'Camera', 'Landscape']) {
    assert(page.includes('window.rdi' + widget + 'Break?.startIfDue(nextNews)'));
  }
  assert(!page.includes('PROSSIMO APPUNTAMENTO'));
});

test('the gadget hands control to the next story exactly once', async () => {
  const timers = [];
  let resumed = 0;
  let advanced = 0;
  const widget = () => ({style: {}, append() {}, remove() {}});
  const window = {
    setTimeout: fn => timers.push(fn),
    rdiPauseNews() {},
    rdiResumeNews: () => resumed++,
  };
  runInNewContext(read('youtube-gadgets.js'), {
    window, document: {createElement: widget, getElementById: id => id === 'stage' ? widget() : null},
    localStorage: {getItem: () => null, setItem() {}}, requestAnimationFrame: fn => fn(),
    URL, console, fetch: async () => ({ok:true, json:async () => ({items:[
      {id:'test',name:'Test',query:'test',description:'Test scheda'},
    ]})}),
  });
  await ready();
  assert.equal(window.rdiGadgetBreak.startIfDue(() => advanced++), true);
  assert.equal(window.rdiGadgetBreak.startIfDue(() => advanced++), false);
  assert.equal(window.rdiGadgetActive, true);
  assert.equal(timers.length, 1);
  timers[0]();
  assert.equal(window.rdiGadgetActive, false);
  assert.equal(advanced, 1);
  assert.equal(resumed, 0);
});
