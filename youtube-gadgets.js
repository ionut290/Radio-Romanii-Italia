(()=>{'use strict';
const TAG='rditechitalia-21',STORAGE='rdi-gadgets-rotation-v4',DISCLOSURE='In qualità di Affiliato Amazon io ricevo un guadagno dagli acquisti idonei.';
let products=[],active=false;const stage=document.getElementById('stage');
function amazonUrl(p){const u=new URL('https://www.amazon.it/s');u.searchParams.set('k',p.query);u.searchParams.set('tag',TAG);return u.toString()}
function qrUrl(u){return 'https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=10&data='+encodeURIComponent(u)}
function el(tag,text,style){const n=document.createElement(tag);if(text)n.textContent=text;if(style)Object.assign(n.style,style);return n}
function makeCard(p,pos){
 document.getElementById('rdiGadgetCard')?.remove();
 const card=el('section');card.id='rdiGadgetCard';Object.assign(card.style,{position:'absolute',zIndex:'4',top:'92px',right:'44px',bottom:'78px',left:'44px',display:'grid',gridTemplateColumns:'38% 62%',overflow:'hidden',border:'1px solid rgba(54,213,243,.58)',borderRadius:'18px',background:'linear-gradient(135deg,#071524,#0a2035 62%,#09182a)',boxShadow:'0 18px 62px rgba(0,0,0,.7),0 0 30px rgba(19,174,208,.16)',fontFamily:'Arial,Helvetica,sans-serif',color:'#f4faff'});
 const art=el('div');Object.assign(art.style,{position:'relative',display:'flex',alignItems:'center',justifyContent:'center',overflow:'hidden',background:'radial-gradient(ellipse at center,#164362,#071321 74%)',borderRight:'1px solid rgba(71,193,222,.25)'});
 function fallbackArt(){
  if(window.rdiProgrammeBreak)window.rdiProgrammeBreak.decorateFallback(art,{category:p.category,title:p.name});
  else art.append(el('div',p.emoji||'✨',{fontSize:'clamp(100px,13vw,180px)'}));
 }
 if(p.image){const img=el('img');img.src=p.image;img.alt=p.name;img.referrerPolicy='no-referrer';Object.assign(img.style,{width:'100%',height:'100%',objectFit:'contain',padding:'26px',background:'linear-gradient(145deg,#fff,#eaf2f6)'});img.onerror=()=>{img.remove();fallbackArt()};art.append(img)}else fallbackArt();
 const content=el('div');Object.assign(content.style,{padding:'clamp(20px,3vw,42px)',display:'flex',flexDirection:'column',justifyContent:'center',gap:'12px',minWidth:'0'});
 const eyebrow=el('div','GADGET TECH · '+String(pos+1).padStart(2,'0')+'/30',{alignSelf:'flex-start',padding:'8px 13px',border:'1px solid rgba(71,221,255,.4)',borderRadius:'999px',background:'rgba(30,224,255,.1)',color:'#73eaff',fontSize:'14px',fontWeight:'900',letterSpacing:'1px'});
 const category=el('div',p.category,{color:'#9dd9e7',fontSize:'14px',fontWeight:'700',letterSpacing:'.5px'});
 const title=el('h2',p.name,{fontSize:'clamp(26px,2.4vw,38px)',lineHeight:'1.1',margin:'0',fontWeight:'900'});
 const summary=el('p',p.description,{fontSize:'clamp(16px,1.25vw,20px)',lineHeight:'1.42',color:'#c6d9e7',margin:'0',maxWidth:'720px'});
 const info=el('div');Object.assign(info.style,{display:'flex',alignItems:'center',gap:'14px',flexWrap:'wrap',fontSize:'clamp(14px,1.1vw,18px)',fontWeight:'800',color:'#fff'});
 if(p.price)info.append(el('span','Prezzo Amazon: '+p.price));
 if(p.rating)info.append(el('span','★ '+p.rating+(p.reviewCount?' · '+p.reviewCount+' recensioni':'')));
 if(p.priceUpdatedAt)info.append(el('span','Aggiornato '+p.priceUpdatedAt,{fontSize:'11px',fontWeight:'500',color:'#a9c5d5'}));
 const lower=el('div');Object.assign(lower.style,{display:'flex',alignItems:'center',gap:'16px',marginTop:'auto',paddingTop:'10px'});
 const qrBox=el('div');Object.assign(qrBox.style,{flex:'0 0 112px',width:'112px',padding:'6px',background:'#fff',borderRadius:'10px',boxShadow:'0 0 20px rgba(30,224,255,.2)'});
 const qr=el('img');qr.alt='QR code per aprire il gadget RDI';qr.width=100;qr.height=100;qr.src=qrUrl('https://radioromanii.duckdns.org/gadget.html?id='+encodeURIComponent(p.id));Object.assign(qr.style,{display:'block',width:'100px',height:'100px'});
 qrBox.append(qr,el('div','APRI IL GADGET',{fontSize:'9px',fontWeight:'900',textAlign:'center',color:'#10233a',marginTop:'3px'}));
 const note=el('div');Object.assign(note.style,{fontSize:'clamp(12px,1vw,15px)',lineHeight:'1.45',color:'#d9e8f4'});
 note.append(el('div','Scansiona il QR per vedere i dettagli e il link',{fontWeight:'800',color:'#fff',marginBottom:'7px'}),el('div',DISCLOSURE,{color:'#a9c5d5'}));
 lower.append(qrBox,note);content.append(eyebrow,category,title,summary,info,lower);card.append(art,content);stage.append(card)
}
function rotateTicker(p){const t=document.getElementById('tickerText'),a=document.getElementById('ticker'),l=document.getElementById('tickerLabel');if(!t||!a||!l)return;t.textContent='GADGET TECH · '+p.name+(p.price?' · '+p.price:'')+' · LINK AFFILIATO AMAZON · '+DISCLOSURE;const start=l.offsetWidth+24,end=-t.scrollWidth-30;t.style.transform='translate('+start+'px,-50%)';t.animate([{transform:'translate('+start+'px,-50%)'},{transform:'translate('+end+'px,-50%)'}],{duration:Math.max(12000,(start-end)/60*1000),easing:'linear',fill:'forwards'})}
function readState(){try{return JSON.parse(localStorage.getItem(STORAGE)||'{}')}catch{return {}}}
function startIfDue(next){if(active||!products.length||!stage)return false;const s=readState(),index=Number.isInteger(s.index)?(s.index+1)%products.length:0,p=products[index];active=true;window.rdiGadgetActive=true;try{localStorage.setItem(STORAGE,JSON.stringify({index,lastAt:Date.now()}))}catch{}window.rdiPauseNews?.();makeCard(p,index);rotateTicker(p);const bar=document.getElementById('progress');if(bar){bar.style.transition='none';bar.style.width='0%';requestAnimationFrame(()=>{bar.style.transition='width 30s linear';bar.style.width='100%'})}window.setTimeout(()=>{document.getElementById('rdiGadgetCard')?.remove();active=false;window.rdiGadgetActive=false;if(typeof next==='function')next();else window.rdiResumeNews?.()},30000);return true}
window.rdiGadgetBreak={startIfDue};
fetch('./data/youtube-gadgets.json?ts='+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('catalogo gadget non disponibile');return r.json()}).then(d=>{if(Array.isArray(d.items))products=d.items.filter(p=>p&&p.id&&p.name&&p.query&&p.description)}).catch(e=>console.warn('Catalogo gadget RDI non caricato',e))
})();