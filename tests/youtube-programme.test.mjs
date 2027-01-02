import {readFileSync} from 'node:fs';
import {setImmediate as ready} from 'node:timers/promises';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import {chooseProgramme, newsIllustration} from '../youtube-programme.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const catalog = JSON.parse(read('data/youtube-programme.json'));
const winter = time => new Date('2027-01-02T' + time + ':00+01:00');
const summer = time => new Date('2027-07-02T' + time + ':00+02:00');

test('uses Italian time in winter and summer and airs each slot once', () => {
  for (const date of [winter, summer]) {
    const programme = chooseProgramme(date('12:32'), catalog, {});
    assert.equal(programme.label, 'Un trucco al volo');
    assert.equal(programme.slides.length, 1);
    assert.equal(chooseProgramme(date('12:33'), catalog, programme.state), null);
    assert.notEqual(chooseProgramme(date('12:43'), catalog, programme.state).label, programme.label);
  }
  assert.equal(chooseProgramme(winter('12:32'), catalog, {}).slides[0].title, 'WhatsApp, ritrova i file più pesanti');
  assert.equal(chooseProgramme(winter('12:51'), catalog, {}).time, undefined);
});

test('headlines use three recent reviewed stories and the night retains illustrated breaks', () => {
  const stories = [
    {reviewedTech: true, title: 'Quarto', summary: 'Testo', published: '2027-01-01T10:00Z'},
    {reviewedTech: false, title: 'Ordinario', summary: 'Testo', published: '2027-01-02T05:30Z'},
    {reviewedTech: true, title: 'Prima', summary: 'Testo', published: '2027-01-02T05:20Z'},
    {reviewedTech: true, title: 'Terzo', summary: 'Testo', published: '2027-01-02T05:10Z'},
    {reviewedTech: true, title: 'Secondo', summary: 'Testo', published: '2027-01-02T05:18Z'},
  ];
  assert.deepEqual(chooseProgramme(winter('07:31'), catalog, {}, stories).slides.map(x => x.title),
    ['Prima', 'Secondo', 'Terzo']);
  assert.equal(chooseProgramme(winter('23:31'), catalog, {}, stories).label, 'La giornata in 3 notizie');
  assert(chooseProgramme(winter('02:05'), catalog, {}).slides[0].image);
  assert.equal(newsIllustration({title: 'WhatsApp si aggiorna'}), 'phone');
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

test('discoveries rotate, keep the regular card between them and preserve scheduled shows', () => {
  const first = chooseProgramme(winter('10:00'), catalog, {});
  assert.equal(first.slides[0].kind, 'discovery');
  assert.match(first.slides[0].title, /webcam/);
  const regular = chooseProgramme(winter('10:08'), catalog, first.state);
  assert.notEqual(regular.slides[0].kind, 'discovery');
  const second = chooseProgramme(winter('10:16'), catalog, regular.state);
  assert.notEqual(second.slides[0].title, first.slides[0].title);
  assert.equal(second.state.discoveryCursor, 2);
  assert.equal(chooseProgramme(winter('12:30'), catalog, second.state).label, 'Un trucco al volo');
});
