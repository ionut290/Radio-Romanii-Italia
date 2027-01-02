import test from 'node:test';
import assert from 'node:assert/strict';
import {liveSourceRequests,nasaSlide,wikiSlide,freshLiveSources} from '../youtube-live-sources.mjs';
import {chooseProgramme} from '../youtube-programme.mjs';

const now = new Date('2027-01-02T13:00:00Z');
const requests = liveSourceRequests(now);
const wiki = {
  items: Array.from({length:7},(_,i)=>({
    article:requests.wikiArticle,timestamp:'202612'+(25+i)+'00',views:50+i,
  })),
};
const nasa = {collection:{items:[{
  data:[{nasa_id:requests.nasa.id}],
  links:[{rel:'preview',href:'https://images-assets.nasa.gov/image/example/example.jpg'}],
}]}};

test('NASA illustrations use the exact curated asset and credit',()=>{
  const result=nasaSlide(requests.nasa,nasa);
  assert.equal(result.kind,'nasa');
  assert.equal(result.photoCredit,requests.nasa.credit);
  assert(!nasaSlide({id:'other'},nasa));
  const otherHost=structuredClone(nasa);
  otherHost.collection.items[0].links[0].href='https://example.net/image.jpg';
  assert(!nasaSlide(requests.nasa,otherHost));
});

test('Wikipedia counts seven real dates and rejects missing and foreign records',()=>{
  const result=wikiSlide(requests,wiki);
  assert.equal(result.value,'371');
  assert.equal(result.period,'Dal 25/12 al 31/12/2026');
  assert.equal(result.bars.length,7);
  assert(!wikiSlide(requests,{items:wiki.items.slice(1)}));
  const wrongPage=structuredClone(wiki);
  wrongPage.items[0].article='Voce diversa';
  assert(!wikiSlide(requests,wrongPage));
});

test('a failed source leaves the other source and the regular cards usable',async()=>{
  const sources=await freshLiveSources(now,async(url)=>url.startsWith('https://images-api.nasa.gov/')
    ? {ok:false} : {ok:true,json:async()=>wiki});
  assert.equal(sources.nasa,null);
  assert.equal(sources.wiki.value,'371');
  const backup={title:'Rubrica normale',label:'Trucco del giorno',image:'phone'};
  const catalog={slots:[],breaks:[{provider:'nasa'},backup]};
  assert.equal(chooseProgramme(now,catalog,{},[],sources).slides[0].title,backup.title);
});
