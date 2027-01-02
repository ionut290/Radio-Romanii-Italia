(()=>{'use strict';
const TAG='rditechitalia-21';
const STORAGE='rdi-gadgets-rotation-v1';
const DISCLOSURE='In qualità di Affiliato Amazon, RDI riceve un guadagno dagli acquisti idonei.';
let products=[],active=false;
const stage=document.getElementById('stage');
function amazonUrl(product){
 const url=new URL('https://www.amazon.it/s');
 url.searchParams.set('k',product.query);
 url.searchParams.set('tag',TAG);
 return url.toString();
}
function qrUrl(url){
 return 'https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=10&data='+encodeURIComponent(url);
}
function makeCard(product,position){
 const old=document.getElementById('rdiGadgetCard');if(old)old.remove();
 const card=document.createElement('section');card.id='rdiGadgetCard';
 Object.assign(card.style,{position:'absolute',zIndex:'4',top:'92px',right:'44px',bottom:'78px',left:'44px',display:'grid',gridTemplateColumns:'38% 62%',overflow:'hidden',border:'1px solid rgba(54,213,243,.58)',borderRadius:'18px',background:'linear-gradient(135deg,#071524,#0a2035 62%,#09182a)',boxShadow:'0 18px 62px rgba(0,0,0,.7),0 0 30px rgba(19,174,208,.16)',fontFamily:'Arial,Helvetica,sans-serif',color:'#f4faff'});
 const art=document.createElement('div');Object.assign(art.style,{display:'flex',alignItems:'center',justifyContent:'center',background:'radial-gradient(ellipse at center,#164362,#071321 74%)',borderRight:'1px solid rgba(71,193,222,.25)',fontSize:'clamp(100px,13vw,180px)'});
 art.textContent=product.emoji||'✨';
 const content=document.createElement('div');Object.assign(content.style,{padding:'clamp(20px,3vw,42px)',display:'flex',flexDirection:'column',justifyContent:'center',gap:'12px',minWidth:'0'});
 const eyebrow=document.createElement('div');eyebrow.textContent='GADGET TECH · '+String(position+1).padStart(2,'0')+'/30';Object.assign(eyebrow.style,{alignSelf:'flex-start',padding:'8px 13px',border:'1px solid rgba(71,221,255,.4)',borderRadius:'999px',background:'rgba(30,224,255,.1)',color:'#73eaff',fontSize:'14px',fontWeight:'900',letterSpacing:'1px'});
 const category=document.createElement('div');category.textContent=product.category;Object.assign(category.style,{color:'#9dd9e7',fontSize:'14px',fontWeight:'700',letterSpacing:'.5px'});
 const title=document.createElement('h2');title.textContent=product.name;Object.assign(title.style,{fontSize:'clamp(26px,2.4vw,38px)',lineHeight:'1.1',margin:'0',fontWeight:'900'});
 const summary=document.createElement('p');summary.textContent=product.description;Object.assign(summary.style,{fontSize:'clamp(16px,1.25vw,20px)',lineHeight:'1.42',color:'#c6d9e7',margin:'0',maxWidth:'720px'});
 const lower=document.createElement('div');Object.assign(lower.style,{display:'flex',alignItems:'center',gap:'16px',marginTop:'auto',paddingTop:'10px'});
 const qrBox=document.createElement('div');Object.assign(qrBox.style,{flex:'0 0 112px',width:'112px',padding:'6px',background:'#fff',borderRadius:'10px',boxShadow:'0 0 20px rgba(30,224,255,.2)'});
 const qr=document.createElement('img');qr.alt='QR code per aprire il gadget RDI';qr.width=100;qr.height=100;qr.src=qrUrl('https://radioromanii.duckdns.org/gadget.html?id='+encodeURIComponent(product.id));Object.assign(qr.style,{display:'block',width:'100px',height:'100px'});
 const qrText=document.createElement('div');qrText.textContent='APRI IL GADGET';Object.assign(qrText.style,{fontSize:'9px',fontWeight:'900',textAlign:'center',color:'#10233a',marginTop:'3px'});
 qrBox.append(qr,qrText);
 const note=document.createElement('div');Object.assign(note.style,{fontSize:'clamp(12px,1vw,15px)',lineHeight:'1.45',color:'#d9e8f4'});
 const action=document.createElement('div');action.textContent='Scansiona il QR per vedere i dettagli e il link';Object.assign(action.style,{fontWeight:'800',color:'#fff',marginBottom:'7px'});
 const disclosure=document.createElement('div');disclosure.textContent=DISCLOSURE;Object.assign(disclosure.style,{color:'#a9c5d5'});
 note.append(action,disclosure);lower.append(qrBox,note);
 content.append(eyebrow,category,title,summary,lower);card.append(art,content);stage.append(card);
}
function rotateTicker(product){
 const ticker=document.getElementById('tickerText'),area=document.getElementById('ticker'),label=document.getElementById('tickerLabel');
 if(!ticker||!area||!label)return;
 ticker.textContent='GADGET TECH · '+product.name+' · LINK AFFILIATO AMAZON · '+DISCLOSURE;
 const start=label.offsetWidth+24,end=-ticker.scrollWidth-30,distance=start-end;
 ticker.style.transform='translate('+start+'px,-50%)';
 ticker.animate([{transform:'translate('+start+'px,-50%)'},{transform:'translate('+end+'px,-50%)'}],{duration:Math.max(12000,distance/60*1000),easing:'linear',fill:'forwards'});
}
function readState(){
 try{return JSON.parse(localStorage.getItem(STORAGE)||'{}')}catch{return {}}
}
function startIfDue(next){
 if(active||!products.length||!stage)return false;
 const state=readState(),now=Date.now(),interval=10*60*1000;
 if(state.lastAt&&now-state.lastAt<interval)return false;
 const index=Number.isInteger(state.index)?(state.index+1)%products.length:0;
 const product=products[index];
 active=true;window.rdiGadgetActive=true;
 try{localStorage.setItem(STORAGE,JSON.stringify({index,lastAt:now}))}catch{}
 window.rdiPauseNews?.();
 makeCard(product,index);rotateTicker(product);
 const progress=document.getElementById('progress');
 if(progress){progress.style.transition='none';progress.style.width='0%';requestAnimationFrame(()=>{progress.style.transition='width 30s linear';progress.style.width='100%'})}
 window.setTimeout(()=>{
  document.getElementById('rdiGadgetCard')?.remove();
  active=false;window.rdiGadgetActive=false;
  window.rdiResumeNews?.();
 },30000);
 return true;
}
window.rdiGadgetBreak={startIfDue};
fetch('./data/youtube-gadgets.json?ts='+Date.now(),{cache:'no-store'})
 .then(response=>{if(!response.ok)throw Error('catalogo gadget non disponibile');return response.json()})
 .then(data=>{if(Array.isArray(data.items))products=data.items.filter(x=>x&&x.id&&x.name&&x.query&&x.description)})
 .catch(error=>console.warn('Catalogo gadget RDI non caricato',error));
})();