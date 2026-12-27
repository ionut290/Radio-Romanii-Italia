import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../youtube-news.html',import.meta.url),'utf8');
function context(storage={}){
 const localStorage={getItem:k=>storage[k]||null,setItem:(k,v)=>{storage[k]=v},removeItem:k=>{delete storage[k]}};
 const env=vm.createContext({localStorage});
 const rotation=html.slice(html.indexOf('const seenNewsStorageKey='),html.indexOf('function italianCategory('));
 // The page has other declarations between the helpers and italianCategory.
 const helpers=rotation.slice(0,rotation.indexOf('function nextUnseenIndex('))+
  rotation.slice(rotation.indexOf('function nextUnseenIndex('),rotation.indexOf('\n}',rotation.indexOf('function nextUnseenIndex('))+2);
 const time=html.slice(html.indexOf('function inNewsWindow('),html.indexOf('\n}',html.indexOf('function inNewsWindow('))+2);
 const language=html.slice(html.indexOf('function italianStory('),html.indexOf('\n}',html.indexOf('function italianStory('))+2);
 vm.runInContext(helpers+'\n'+time+'\n'+language,env);
 return env;
}
test('all unseen stories rotate before repeating, including after reload',()=>{
 const storage={},items=Array.from({length:25},(_,i)=>({url:'https://example.com/'+i,title:'Story '+i}));
 let env=context(storage),index=-1,shown=[];
 for(let i=0;i<25;i++){
  index=env.nextUnseenIndex(items,index);shown.push(index);env.markNewsSeen(items[index]);
  if(i===9){env=context(storage);index=-1;}
 }
 assert.equal(new Set(shown).size,25);
 const next=env.nextUnseenIndex(items,index);
 assert.ok(next>=0&&next<25);
});
test('recent stories from today and yesterday remain eligible',()=>{
 const env=context(),now=Date.parse('2026-12-27T18:00:00Z');
 assert.equal(env.inNewsWindow({published:'2026-12-27T17:00:00Z'},now),true);
 assert.equal(env.inNewsWindow({published:'2026-12-26T17:00:00Z'},now),true);
 assert.equal(env.inNewsWindow({published:'2026-12-24T17:00:00Z'},now),false);
 assert.equal(env.inNewsWindow({published:'invalid'},now),false);
});
test('untranslated stories remain available in their original language',()=>{
 const env=context(),story={title:'World news headline',category:'Mondo',source:'Unknown'};
 assert.equal(env.italianStory(story,{}).title,story.title);
 assert.equal(env.italianStory(story,{}).rdiFallbackLanguage,'original');
});
