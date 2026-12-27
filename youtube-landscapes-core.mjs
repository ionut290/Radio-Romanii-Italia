/* Reusable validation for Italy/Romania editorial visual interludes.
 * No audio, no adverts, no claims that archive material is a live camera.
 */
const ALLOWED_VIDEO = "videos.pexels.com";
const ALLOWED_POSTER = "images.pexels.com";
const ALLOWED_NASA = "eol.jsc.nasa.gov";
const ALLOWED_COMMONS = new Set(["upload.wikimedia.org","thumb.wikimedia.org"]);
const countryLabel = new Set(["Italia","România"]);
const clean = s => typeof s==="string" ? s.trim() : "";
const LOCAL_VIDEOS = [
  {id:"it-pixabay-272520",country:"Italia",title:"ROMA · COLOSSEO",file:"pixabay-272520.mp4",author:"TungArt7",pixabayId:"272520"},
  {id:"ro-pixabay-6099",country:"România",title:"BUCUREȘTI · ROMÂNIA",file:"pixabay-6099.mp4",author:"3593622",pixabayId:"6099"}
];
const MEDIA_BASE="https://radio-romanii-italia.duckdns.org/rdi-live-media/";
export function safeLandscapeURL(value,kind) {
  try {
    const u = new URL(value);
    if(u.protocol!=="https:" || u.username || u.password || u.port) return false;
    if(kind==="video") return u.hostname===ALLOWED_VIDEO && /\/video-files\/\d+\/.+\.mp4$/.test(u.pathname);
    if(kind==="poster") return u.hostname===ALLOWED_POSTER && /\/videos\/\d+\/[^/]+\.jpe?g$/i.test(u.pathname);
    if(kind==="photo") return u.hostname===ALLOWED_POSTER && /\/photos\/\d+\/[^/]+\.jpe?g$/i.test(u.pathname);
    if(kind==="commons") return ALLOWED_COMMONS.has(u.hostname) && /\/[^/]+\.(?:jpe?g|png|webp)$/i.test(u.pathname);
    if(kind==="nasa") return u.hostname===ALLOWED_NASA && /^\/DatabaseImages\/ESC\/large\/ISS\d+\/ISS\d+-E-\d+\.JPG$/i.test(u.pathname);
    return false;
  }catch{return false;}
}
export function validateLandscape(item){
  if(!item||typeof item!=="object")return null;
  const id=clean(item.id),country=clean(item.country),title=clean(item.title);
  const credit=clean(item.credit),kind=clean(item.kind);
  const license=clean(item.license_url),source=clean(item.source_url),src=clean(item.src);
  if(!/^[a-z0-9_-]{3,52}$/.test(id)||!countryLabel.has(country)||title.length<4||title.length>100)return null;
  if(item.audio_muted!==true||item.editorial_visual===false||item.rights_reviewed!==true)return null;
  if(!credit||credit.length>130||!/^20\d\d-\d\d-\d\d$/.test(clean(item.reviewed_on)))return null;
  if(kind==="video"){
    if(license!=="https://www.pexels.com/license/" && license!=="https://www.pexels.com/it-it/license/")return null;
    if(!safeLandscapeURL(src,"video")||!safeLandscapeURL(item.poster,"poster"))return null;
    if(!/^https:\/\/www\.pexels\.com\/video\/[a-z0-9-]+-\d+\/$/.test(source))return null;
  }else if(kind==="localvideo"){
    const known=LOCAL_VIDEOS.find(x=>x.id===id);
    if(!known||country!==known.country||src!==MEDIA_BASE+known.file)return null;
    if(source!=="https://pixabay.com/videos/id-"+known.pixabayId+"/"||license!=="https://pixabay.com/service/license-summary/")return null;
    if(!safeLandscapeURL(item.poster,"commons"))return null;
  }else if(kind==="image"){
    if(license!=="https://www.nasa.gov/nasa-brand-center/images-and-media/")return null;
    if(!safeLandscapeURL(src,"nasa")||src!==item.poster)return null;
    if(!/^https:\/\/eol\.jsc\.nasa\.gov\/(?:[Ss]earch[Pp]hotos)\/photo\.pl\?/.test(source))return null;
  }else if(kind==="photo"){
    if(license!=="https://www.pexels.com/license/" && license!=="https://www.pexels.com/it-it/license/")return null;
    if(!safeLandscapeURL(src,"photo")||src!==item.poster)return null;
    if(!/^https:\/\/www\.pexels\.com\/photo\/.+-\d+\/?$/i.test(source))return null;
  }else if(kind==="commons"){
    if(!safeLandscapeURL(src,"commons")||src!==item.poster)return null;
    if(!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/i.test(source))return null;
    if(!/^https:\/\/(?:creativecommons\.org|commons\.wikimedia\.org)\//i.test(license))return null;
  }else return null;
  return {id,country,title,credit,kind,src,poster:item.poster,source_url:source,license_url:license};
}
export function withLocalLandscapeVideos(config){
  const items=Array.isArray(config?.items)?config.items:[];
  const videos=LOCAL_VIDEOS.flatMap(video=>{
    const photo=items.map(validateLandscape).find(x=>x?.country===video.country&&x.kind==="commons");
    if(!photo)return [];
    return [{id:video.id,country:video.country,title:video.title,kind:"localvideo",src:MEDIA_BASE+video.file,
      poster:photo.poster,source_url:"https://pixabay.com/videos/id-"+video.pixabayId+"/",
      credit:video.author+" · Pixabay Content License",license_url:"https://pixabay.com/service/license-summary/",
      audio_muted:true,editorial_visual:true,rights_reviewed:true,reviewed_on:"2026-12-27"}];
  });
  return {...config,items:[...videos,...items]};
}
export function parseLandscapeConfig(config){
  if(config?.enabled!==true)return {enabled:false,every:4,duration:20,items:[]};
  const every=Number.isInteger(config.after_news_cards)?Math.max(3,Math.min(15,config.after_news_cards)):4;
  const duration=Number.isInteger(config.duration_seconds)?Math.max(12,Math.min(30,config.duration_seconds)):20;
  const seen=new Set(),items=[];
  for(const raw of Array.isArray(config.items)?config.items:[]){
    const item=validateLandscape(raw);
    if(item && !seen.has(item.id)){items.push(item);seen.add(item.id);}
    if(items.length>=20)break;
  }
  const countries=new Set(items.map(x=>x.country));
  return {enabled:items.length>=2&&countries.size===2,every,duration,items};
}
export function landscapeDue(count,every){
  return Number.isInteger(count)&&count>0&&count%every===0;
}

