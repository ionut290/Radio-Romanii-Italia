import test from 'node:test';
import assert from 'node:assert/strict';
import {liveSourceRequests,nasaSlide,wikiSlide,museumSlide,releaseSlide,exchangeSlide,freshLiveSources} from '../youtube-live-sources.mjs';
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
    ? {ok:false} : {ok:true,json:async()=>wiki},['nasa','wiki']);
  assert.equal(sources.nasa,null);
  assert.equal(sources.wiki.value,'371');
  const backup={title:'Rubrica normale',label:'Trucco del giorno',image:'phone'};
  const catalog={slots:[],breaks:[{provider:'nasa'},backup]};
  assert.equal(chooseProgramme(now,catalog,{},[],sources).slides[0].title,backup.title);
});

test('the museum card only displays selected public-domain artwork',()=>{
  const record={
    objectID:requests.museum.id,isPublicDomain:true,artistDisplayName:'Artista',
    primaryImageSmall:'https://images.metmuseum.org/example.jpg',
  };
  assert.match(museumSlide(requests.museum,record).photoCredit,/The Met.*Artista/);
  assert.equal(museumSlide(requests.museum,{...record,isPublicDomain:false}),null);
  assert.equal(museumSlide(requests.museum,{...record,objectID:1}),null);
});

test('only an official, current stable release becomes a card',()=>{
  const record={
    tag_name:'33.1.0',draft:false,prerelease:false,published_at:'2026-12-29T23:13:14Z',
    html_url:'https://github.com/'+requests.release.repo+'/releases/tag/33.1.0',
  };
  assert.equal(releaseSlide(requests.release,record,now).value,'33.1.0');
  assert.equal(releaseSlide(requests.release,{...record,prerelease:true},now),null);
  assert.equal(releaseSlide(requests.release,{...record,published_at:'2026-01-01'},now),null);
});

test('the exchange card uses the latest dated EUR/RON reference value',()=>{
  const csv='KEY,TIME_PERIOD,OBS_VALUE\nEXR.D.RON.EUR.SP00.A,2026-12-31,5.349\n'+
    'EXR.D.RON.EUR.SP00.A,2026-12-29,5.341\nEXR.D.GBP.EUR.SP00.A,2027-01-02,0.86';
  const card=exchangeSlide(csv,now);
  assert.equal(card.value,'5,3490 RON');
  assert.equal(card.period,'1 EUR · Rilevazione 31/12/2026');
  assert.equal(exchangeSlide(csv,new Date('2027-03-01T10:00:00Z')),null);
});

test('a provider returning later does not shift the normal rotation backwards',()=>{
  const regular={title:'Rubrica normale',label:'Trucco del giorno',image:'phone'};
  const next={title:'Seconda rubrica',label:'Curiosità',image:'retro'};
  const catalog={slots:[],breaks:[{provider:'museum'},regular,next]};
  const first=chooseProgramme(now,catalog,{},[],{});
  assert.equal(first.slides[0].title,regular.title);
  const later=chooseProgramme(new Date(now.getTime()+10*60000),catalog,first.state,[],{museum:{title:'Museo'}});
  assert.equal(later.slides[0].title,next.title);
});
