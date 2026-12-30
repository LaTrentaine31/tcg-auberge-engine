const AUB_ZODIAC_EMPTY= ()=> ({schema:1,clues:{},solved:{},participants:{},cooldowns:{},serpentaire:null,blessing:null});
const AUB_CARD_CAPACITY= 200;
let cardDrawing= false;
let storeLoaded= false;
let cardQueue= [];
let currentJobType= null;
let revealedCardsByUser= {};
var fieldData= {};
let revealedCountsByUser= {};
let isEditorMode= false;
let cardLoopInterval= null;
let isLoopActive= false;
let confettiSvgString= '';
let confettiSvgUrl= '';
let battleCountdownEndTs= 0;
let battleCountdownHideTimer= null;
let lastCommandTimeByUser= {};
let lastCommandTimeGlobal= 0;
let aubTop5Last= 0;
const aubBattleLast= new Map(),aubPowerLast= new Map();
const aubBattleReady= name=> Date.now()-(aubBattleLast.get(String(name).toLowerCase())|| 0)>= 180000;
const AUB_COLLECTION_COOLDOWN_KEY= 'aubergeCollectionCooldownV1';
let battleLoopInterval= null;
let isBattleLoopActive= false;
let battleLoopState= 'waiting';
let testBattleUsers= ['TestUser1','TestUser2'];
let battleJobDone= null;
let aubergeBattleRanking= {};
let aubergeRankingLoaded= false;
let aubergeRankingSaveQueue= Promise.resolve();
let aubergeRankingHideTimer= null;
let aubergeRankingPendingBattles= [];
const AUBERGE_RANKING_KEY= 'aubergeBattleRankingV2';
let aubergeRankingLoadPromise= null;
async function aubergeLoadRanking(){
if(aubergeRankingLoaded)return;
if(aubergeRankingLoadPromise)return aubergeRankingLoadPromise;
aubergeRankingLoadPromise= aubergeLoadRankingInternal().finally(()=> {aubergeRankingLoadPromise= null;});
return aubergeRankingLoadPromise;
}
async function aubergeLoadRankingInternal(){
for(let attempt= 1;attempt<= 12;attempt++){
try{
const api= aubFusionApi();
let saved;
try{saved= await api.store.get(AUBERGE_RANKING_KEY);}
catch(err){if(!aubExtraIsMissingKey(err))throw err;saved= null;}
if(saved!= null&& (typeof saved!== 'object'|| Array.isArray(saved))){
throw new Error('Format du classement enregistré invalide');
}
aubergeBattleRanking= saved|| {};
aubergeRankingLoaded= true;
console.log('[TCG] Classement historique chargé.',Object.keys(aubergeBattleRanking).length,'joueurs');
const pending= aubergeRankingPendingBattles.splice(0);
pending.forEach(([winner,loser])=> aubergeRecordBattle(winner,loser));
return;
}catch(err){
console.warn('[TCG] Chargement classement : tentative',attempt,err);
await new Promise(resolve=> setTimeout(resolve,Math.min(attempt* 1000,10000)));
}
}
console.error('[TCG] Classement inaccessible : aucune donnée existante ne sera écrasée.');
}
function aubergeSaveRanking(){
const snapshot= JSON.parse(JSON.stringify(aubergeBattleRanking));
aubergeRankingSaveQueue= aubergeRankingSaveQueue.catch(()=> {}).then(async()=> {
for(let attempt= 1;attempt<= 8;attempt++){
try{
const api= aubFusionApi();
await api.store.set(AUBERGE_RANKING_KEY,snapshot);
const check= await api.store.get(AUBERGE_RANKING_KEY);
if(!check|| Object.keys(check).length!== Object.keys(snapshot).length|| Object.keys(snapshot).some(k=> !check[k]|| check[k].name!== snapshot[k].name|| check[k].wins!== snapshot[k].wins|| check[k].losses!== snapshot[k].losses))throw Error('Relecture classement non conforme');
console.log('[TCG] Classement historique : écriture acceptée par StreamElements.');
return;
}catch(err){
console.warn('[TCG] Échec sauvegarde classement, tentative',attempt,err);
if(attempt=== 8)throw err;
await new Promise(resolve=> setTimeout(resolve,attempt* 1500));
}
}
}).catch(err=> console.error('[TCG] ALERTE : classement non sauvegardé :',err));
}
function aubergeRecordBattle(winner,loser){
if(isEditorMode|| AUB_TEST_SAFE()|| !winner|| !loser|| [winner,loser].some(n=> ['testuser','opponent123','testuser1','testuser2','nickname'].includes(String(n).toLowerCase())))return;
if(!aubergeRankingLoaded){
aubergeRankingPendingBattles.push([winner,loser]);
aubergeLoadRanking();
console.warn('[TCG] Combat mis en attente du chargement du classement.');
return;
}
if([winner,loser].some(n=> ['testuser','opponent123','testuser1','testuser2'].includes(String(n).toLowerCase())))return;
const update= (name,win)=> {
const key= String(name).toLowerCase();
const old= aubergeBattleRanking[key]|| {};
aubergeBattleRanking[key]= {
name:String(name),
wins:(Number(old.wins)|| 0)+(win? 1:0),
losses:(Number(old.losses)|| 0)+(win? 0:1)
};
};
update(winner,true);
update(loser,false);
aubergeSaveRanking();
}
function aubergeShowLeaderboard(){
let panel= document.getElementById('auberge-battle-leaderboard');
if(!panel){
const style= document.createElement('style');
style.textContent= `
      #auberge-battle-leaderboard {
        position:fixed; left:50%; top:50%; transform:translate(-50%,-50%);
        z-index:99999; width:min(420px,92vw); box-sizing:border-box;
        padding:22px 17px 20px; color:#ffe6a8; font-family:Georgia,serif;
        text-align:center; border:4px ridge #d7aa57; border-radius:22px;
        background:radial-gradient(ellipse at 50% 10%,#28588f 0%,#10294e 48%,#07152b 100%);
        box-shadow:0 0 0 3px #5a391b,0 0 25px #328ee6aa,0 14px 35px #000b;
      }
      #auberge-battle-leaderboard .lb-title {
        font-size:20px; font-weight:bold; letter-spacing:.2px;
        text-shadow:0 3px 5px #000; margin-bottom:7px;
      }
      #auberge-battle-leaderboard .lb-sub {
        font:11px Arial,sans-serif; letter-spacing:1px;
        color:#b9d9ff; margin-bottom:16px;
      }
      #auberge-battle-leaderboard .lb-row {
        display:grid; grid-template-columns:30px minmax(0,1fr) 28px 28px 46px;
        align-items:center; gap:6px; min-height:49px;
        margin:8px 0; padding:6px 8px; box-sizing:border-box;
        background:linear-gradient(90deg,#15345a,#1c416cbb);
        border:1px solid #98713d; border-radius:9px;
        font:13px Arial,sans-serif;
      }
      #auberge-battle-leaderboard .lb-row.lb-head {
        min-height:25px; margin-bottom:4px; padding:2px 8px;
        background:none; border:none; color:#b9d9ff; font-size:10px;
      }
      #auberge-battle-leaderboard .lb-rank {color:#ffd275;font-size:17px;font-weight:900;}
      #auberge-battle-leaderboard .lb-name {
        text-align:left; overflow:hidden; text-overflow:ellipsis;
        white-space:nowrap; font-weight:bold;
      }
      #auberge-battle-leaderboard .lb-points {color:#ffd275;font-weight:900;}
      #auberge-battle-leaderboard .lb-empty {
        padding:52px 6px; color:#d2e5ff; font:13px Arial,sans-serif;
      }
      #auberge-battle-leaderboard .lb-foot {
        font:11px Arial,sans-serif; color:#c3d8ef; margin-top:18px;
      }`;
document.head.appendChild(style);
panel= document.createElement('div');
panel.id= 'auberge-battle-leaderboard';
document.body.appendChild(panel);
}
const escapeHtml= value=> String(value).replace(/[&<>"']/g,c=> ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const entries= Object.values(aubergeBattleRanking).map(p=> ({
name:String(p.name|| 'Joueur'),wins:Number(p.wins)|| 0,losses:Number(p.losses)|| 0
})).map(p=> ({...p,points:3*p.wins-p.losses}))
.sort((a,b)=> b.points-a.points|| b.wins-a.wins|| a.losses-b.losses|| a.name.localeCompare(b.name,'fr'))
.slice(0,5);
const head= '<div class="lb-row lb-head"><span>Rang</span><span class="lb-name">Joueur</span><span>V</span><span>D</span><span>Pts</span></div>';
const rows= entries.map((p,i)=> `<div class="lb-row"><span class="lb-rank">${['🥇','🥈','🥉','4','5'][i]}</span><span class="lb-name">${escapeHtml(p.name)}</span><span>${p.wins}</span><span>${p.losses}</span><span class="lb-points">${p.points> 0? '+':''}${p.points}</span></div>`).join('');
panel.innerHTML= '<div class="lb-title">⚔ CLASSEMENT DE L’AUBERGE ⚔</div><div class="lb-sub">TOP 5 DES COMBATTANTS</div>'+head+(rows|| '<div class="lb-empty">Aucun combat enregistré pour le moment</div>')+'<div class="lb-foot">Victoire : +3 points · Défaite : −1 point</div>';
panel.style.display= 'block';
if(aubergeRankingHideTimer)clearTimeout(aubergeRankingHideTimer);
aubergeRankingHideTimer= setTimeout(()=> {panel.style.display= 'none';},10000);
}
let tiltSyncRAF= null;
let startTiltSync= null;
let stopTiltSync= null;
function startBattleCountdown(totalMs){
const el= document.getElementById('battle-timer');
if(!el|| !totalMs|| totalMs<= 0)return;
clearTimeout(battleCountdownHideTimer);battleCountdownHideTimer=null;
if(battleState.countdownInterval)clearInterval(battleState.countdownInterval);
battleCountdownEndTs= Date.now()+totalMs;
el.style.visibility= 'visible';
el.style.opacity= '1';
el.classList.add('show');
const tick= ()=> {
const remaining= Math.max(0,battleCountdownEndTs-Date.now());
const secs= Math.ceil(remaining/ 1000);
el.textContent= `⌛ ${secs} s restantes`;
if(remaining<= 0){
stopBattleCountdown(true);
}
};
tick();
battleState.countdownInterval= setInterval(tick,200);
}
function stopBattleCountdown(fadeOut= false){
clearTimeout(battleCountdownHideTimer);battleCountdownHideTimer=null;
if(battleState.countdownInterval){
clearInterval(battleState.countdownInterval);
battleState.countdownInterval= null;
}
const el= document.getElementById('battle-timer');
if(el){
if(fadeOut){
el.style.opacity= '0';
el.classList.remove('show');
battleCountdownHideTimer=setTimeout(()=> {
battleCountdownHideTimer=null;
el.style.visibility= 'hidden';
el.textContent= '';
},320);
}else{
el.style.visibility= 'hidden';
el.style.opacity= '0';
el.classList.remove('show');
el.textContent= '';
}
}
}
let battleState= {
active:false,
challenger:null,
challengerCard:null,
opponent:null,
opponentCard:null,
targetOpponent:null,
timeoutId:null,
animationInProgress:false,
countdownInterval:null
};
function applyBottomGapByTotal(total){
const containerEl= document.querySelector('.container');
if(!containerEl)return;
let gapPx= 30;
if(total<= 12)gapPx= 300;
else if(total<= 24)gapPx= 200;
else if(total<= 36)gapPx= 100;
else gapPx= 30;
containerEl.style.setProperty('--bottom-gap',`${gapPx}px`);
}
const cardArtRatioCache= {};
function loadCardArtRatio(url){
if(!cardArtRatioCache[url]){
cardArtRatioCache[url]= new Promise((resolve)=> {
const img= new Image();
img.onload= ()=> resolve(img.naturalWidth&& img.naturalHeight? img.naturalWidth/ img.naturalHeight:0);
img.onerror= ()=> resolve(0);
img.src= url;
});
}
return cardArtRatioCache[url];
}
function fitCardArt(cardEl,url){
if(!cardEl)return;
cardEl._cardArtUrl= url;
cardEl.style.removeProperty('--card-art-size');
cardEl.style.removeProperty('--card-art-bleed-x');
cardEl.style.removeProperty('--card-art-bleed-y');
if(!url)return;
loadCardArtRatio(url).then((ratio)=> {
if(!ratio|| cardEl._cardArtUrl!== url)return;
const style= getComputedStyle(cardEl);
const cardW= parseFloat(style.width)|| cardEl.offsetWidth;
const cardH= parseFloat(style.height)|| cardEl.offsetHeight;
if(!cardW|| !cardH)return;
const zoom= (parseInt(fieldData.cardImageScale)|| 100)/ 100;
const artW= Math.max(cardW* zoom,cardW,cardH* ratio);
const artH= artW/ ratio;
const stroke= parseFloat(style.getPropertyValue('--stroke'))|| 0;
const hiddenEdge= Math.max(0,stroke-1);
cardEl.style.setProperty('--card-art-size',`${artW.toFixed(2)}px ${artH.toFixed(2)}px`);
cardEl.style.setProperty('--card-art-bleed-x',`${((artW-cardW)/ 2+hiddenEdge).toFixed(2)}px`);
cardEl.style.setProperty('--card-art-bleed-y',`${((artH-cardH)/ 2+hiddenEdge).toFixed(2)}px`);
});
}
window.addEventListener('onWidgetLoad',function(obj){
fieldData= obj.detail.fieldData;
isEditorMode= window.location.href.includes('editor');
const container= document.querySelector('.container');
const widgetHTML= `
  <div id="alert" style="display: none; position: absolute; top: 200px; left: 50%; transform: translateX(-50%);
    background: rgba(0, 0, 0, 0.7); color: white; padding: 10px 20px; border-radius: 8px; font-weight: 700; 
    z-index: 9999; font-family: 'Poppins', sans-serif; font-size: 22px;">
  </div>
  <div class="card-wrapper hidden">
  <div class="package-container">
    <video class="package-video" src="https://cdn.streamelements.com/uploads/01k6d7gb2frpn74ad92stc20az.webm" autoplay muted playsinline preload="auto"></video>
    <div class="packace-center">
      <svg class="package-svg" width="490" height="634" viewBox="0 0 490 634" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
        <defs>
          <clipPath id="packageClip" clipPathUnits="userSpaceOnUse">
            <path d="M472.62 571.97C472.65 487.14 472.68 402.31 472.71 317.48C472.71 317.27 472.71 317.06 472.71 316.86C472.71 316.66 472.71 316.44 472.71 316.24C472.68 231.41 472.65 146.58 472.62 61.75C473.17 41.91 477.66 23.74 488.28 7.26C489.52 5.34 489.97 2.45 490 0H0C0.03 2.45 0.48 5.34 1.72 7.25C12.34 23.73 16.83 41.9 17.38 61.74C17.35 146.57 17.32 231.4 17.29 316.23C17.29 316.44 17.29 316.65 17.29 316.85C17.29 317.06 17.29 317.27 17.29 317.47C17.32 402.3 17.35 487.13 17.38 571.96C16.83 591.8 12.34 609.97 1.72 626.45C0.48 628.37 0.03 631.26 0 633.71H490C489.97 631.25 489.52 628.36 488.28 626.45C477.66 609.97 473.17 591.8 472.62 571.96V571.97Z" fill="white"/>
          </clipPath>
        </defs>
        <image id="package-image" x="0" y="0" width="490" height="634" clip-path="url(#packageClip)" preserveAspectRatio="xMidYMid slice" href="" />
      </svg>
    </div>
    <div class="tear-border-2">
      <svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="609" height="86">
        <path d="M0 0 C200.97 0 401.94 0 609 0 C609 56.1076386 609 56.1076386 593.7109375 71.47460938 C593.22463867 71.96082764 592.73833984 72.4470459 592.23730469 72.94799805 C590.73342369 74.4541008 589.23777015 75.96808355 587.7421875 77.48242188 C586.78173834 78.4457996 585.82081823 79.40870809 584.859375 80.37109375 C583.99795898 81.23661865 583.13654297 82.10214355 582.24902344 82.99389648 C579.34034581 85.58840409 577.49580399 85.96327378 573.625 86.25 C566.88494902 85.7851689 563.15816537 81.42440145 558.6875 76.8125 C557.86282227 75.97428711 557.86282227 75.97428711 557.02148438 75.11914062 C555.67636304 73.75062588 554.33753357 72.37593167 553 71 C548.64789472 74.64155748 544.57110648 78.3566318 540.67578125 82.484375 C537.09519172 85.72276367 533.85239958 86.47043387 529.00390625 86.30078125 C521.97677574 85.24602677 516.67956461 77.86674719 512 73 C508.12940728 74.57158637 505.79581391 77.06622825 502.9375 80.0625 C499.12160463 84.0620174 497.25919792 85.83265201 491.625 86.25 C484.88494902 85.7851689 481.15816537 81.42440145 476.6875 76.8125 C476.13771484 76.25369141 475.58792969 75.69488281 475.02148438 75.11914062 C473.67636304 73.75062588 472.33753357 72.37593167 471 71 C466.64789472 74.64155748 462.57110648 78.3566318 458.67578125 82.484375 C455.09419507 85.72366506 451.993903 86.24723509 447.1953125 86.4609375 C441.36359133 85.23648359 437.12234441 80.38855495 433.125 76.25 C432.62742187 75.74339844 432.12984375 75.23679687 431.6171875 74.71484375 C430.40676798 73.48114693 429.20270147 72.24122216 428 71 C423.30982258 74.90848119 418.94933947 78.97956146 414.69921875 83.36328125 C411.37362567 86.56655367 408.11374957 86.51501079 403.66015625 86.4765625 C398.8805431 85.62030288 396.26684315 82.3746153 393 79 C391.67896692 77.84000715 390.34635393 76.6930056 389 75.5625 C388.01 74.716875 387.02 73.87125 386 73 C385.25234375 73.77085938 384.5046875 74.54171875 383.734375 75.3359375 C382.73985349 76.34922356 381.74504677 77.36222975 380.75 78.375 C380.25886719 78.88289063 379.76773437 79.39078125 379.26171875 79.9140625 C375.24617256 83.9831493 372.39992737 86.27368548 366.625 86.375 C357.40542571 86.07517645 352.00747242 78.22117697 346 72 C341.95864413 73.59930434 339.32092848 76.48660409 336.375 79.5625 C330.0126103 86.15092196 330.0126103 86.15092196 324.375 86.5 C319.01467089 86.44601107 316.61041195 84.73175022 312.89453125 81.0234375 C312.26933594 80.35570313 311.64414062 79.68796875 311 79 C309.66819341 77.68595083 308.33494145 76.37336435 307 75.0625 C305.99739287 74.04422713 304.99636187 73.02438455 304 72 C299.10208197 73.99083966 296.08836016 77.9091317 292.53515625 81.6875 C288.99739343 84.91455021 286.27646893 85.86074884 281.5625 86.375 C273.40638624 85.51646171 268.4076181 78.62392282 263 73 C259.12940728 74.57158637 256.79581391 77.06622825 253.9375 80.0625 C250.12160463 84.0620174 248.25919792 85.83265201 242.625 86.25 C235.88494902 85.7851689 232.15816537 81.42440145 227.6875 76.8125 C227.13771484 76.25369141 226.58792969 75.69488281 226.02148438 75.11914062 C224.67636304 73.75062588 223.33753357 72.37593167 222 71 C217.64789472 74.64155748 213.57110648 78.3566318 209.67578125 82.484375 C206.7564577 85.1246956 204.54788677 85.94926974 200.625 86.3125 C193.45113375 85.69406325 189.36431222 81.78000133 184.625 76.8125 C184.07972656 76.25369141 183.53445312 75.69488281 182.97265625 75.11914062 C181.64143231 73.75288448 180.3197169 72.37737443 179 71 C174.30982258 74.90848119 169.94933947 78.97956146 165.69921875 83.36328125 C162.37362567 86.56655367 159.11374957 86.51501079 154.66015625 86.4765625 C149.8805431 85.62030288 147.26684315 82.3746153 144 79 C142.67896692 77.84000715 141.34635393 76.6930056 140 75.5625 C139.01 74.716875 138.02 73.87125 137 73 C135.87851562 74.15628906 135.87851562 74.15628906 134.734375 75.3359375 C133.73985349 76.34922356 132.74504677 77.36222975 131.75 78.375 C131.25886719 78.88289063 130.76773438 79.39078125 130.26171875 79.9140625 C126.24617256 83.9831493 123.39992737 86.27368548 117.625 86.375 C116.89539063 86.40335937 116.16578125 86.43171875 115.4140625 86.4609375 C109.41040013 85.31460714 105.50092979 80.64970409 101.625 76.25 C100.75101562 75.26515625 99.87703125 74.2803125 98.9765625 73.265625 C98.32429688 72.51796875 97.67203125 71.7703125 97 71 C92.30982258 74.90848119 87.94933947 78.97956146 83.69921875 83.36328125 C80.37362567 86.56655367 77.11374957 86.51501079 72.66015625 86.4765625 C67.8805431 85.62030288 65.26684315 82.3746153 62 79 C60.67896692 77.84000715 59.34635393 76.6930056 58 75.5625 C57.01 74.716875 56.02 73.87125 55 73 C54.15695313 73.85464844 53.31390625 74.70929688 52.4453125 75.58984375 C51.33867407 76.70586047 50.23189598 77.82173872 49.125 78.9375 C48.56941406 79.50146484 48.01382813 80.06542969 47.44140625 80.64648438 C43.64259257 84.46818248 41.73281686 86.16380347 36.375 86.4375 C30.35783009 86.35957981 27.19761294 84.1350953 23 80 C21.36637001 78.22813978 19.81137197 76.41096914 18.26953125 74.55859375 C14.40913365 70.20651039 10.21617386 66.1779857 6.06616211 62.10375977 C5.42815674 61.47397217 4.79015137 60.84418457 4.1328125 60.1953125 C3.55418457 59.62828613 2.97555664 59.06125977 2.37939453 58.47705078 C-10.9357949 44.21919307 0 19.5084796 0 0 Z " transform="translate(0,0)"/>
      </svg>
    </div>
  </div>
  <div class="card-placeholder"></div>
    <div class="card-box">
      <span class="card-label">new</span>
      <video class="showcase-video" src="https://cdn.streamelements.com/uploads/01k6d7gcjnevpv1pk2vyqrbggg.webm" autoplay muted loop playsinline preload="auto" style="position:absolute; top:50%; left:50%; width:100%; height:auto; transform:translate(-50%, -50%) scale(2.2); transform-origin:center center; z-index:5; pointer-events:none; opacity:1;"></video>
      <video class="showcase-video-rare" src="https://cdn.streamelements.com/uploads/01k6d7gczqqx9t05wthkd2t2ac.webm" autoplay muted loop playsinline preload="auto" style="position:absolute; top:50%; left:50%; width:100%; height:auto; transform:translate(-50%, -50%) scale(2.2); transform-origin:center center; z-index:5; pointer-events:none; opacity:0; visibility:hidden;"></video>
      <div class="main-card">
        <div class="holo-shine"></div>
        <div class="holo-glare"></div>
        <div class="card-number-1" style="display: ${fieldData.showNumber=== false&& fieldData.showCorner=== false? 'none':'flex'}">
          <span style="display: ${fieldData.showNumber=== false? 'none':''}">1</span>
          <span class="icon-corner" style="display: ${fieldData.showCorner=== false? 'none':''}"></span>
        </div>
        <svg class="corner-svg-1" style="display: ${fieldData.showCorner=== false? 'none':''}" xmlns="http://www.w3.org/2000/svg" width="703" height="703">
          <svg viewBox="0 0 116 114" xmlns="http://www.w3.org/2000/svg">
            <path d="M116 78C116 97.8823 99.8823 114 80 114L-7.62939e-06 114L-8.10418e-07 36C9.27743e-07 16.1177 16.1177 -1.10259e-06 36 6.35572e-07L116 7.62939e-06L116 78Z" fill="white"/>
          </svg>
        </svg>
        <div class="card-info-overlay">
          <div class="card-name"></div>
          <div class="card-stars"></div>
        </div>
      </div>
    </div>
      <div class="radial-container">
      </div>
    <div class="card-info">
      <div class="user-text"></div>
      <div class="card-mini-list"></div>
    </div>
  </div>
  `;
container.innerHTML= widgetHTML;
const packageContainer= container.querySelector('.package-container');
if(packageContainer){
void packageContainer.offsetWidth;
packageContainer.classList.add('package-fade-in');
packageContainer.classList.add('tear-enter-scope');
}
const packageVideo= container.querySelector('.package-video');
if(packageVideo){
packageVideo.muted= true;
const startVideo= ()=> {
if(packageVideo.play)packageVideo.play().catch(()=> {});
};
const hideVideo= ()=> {
packageVideo.style.transition= 'opacity 0.5s ease';
packageVideo.style.opacity= '0';
packageVideo.style.visibility= 'hidden';
};
packageVideo.addEventListener('ended',hideVideo);
setTimeout(()=> {
startVideo();
setTimeout(()=> {
if(packageVideo&& packageVideo.style.visibility!== 'hidden')hideVideo();
},6000);
},470);
}
const showcaseVideo= container.querySelector('.showcase-video');
if(showcaseVideo){
showcaseVideo.muted= true;
if(showcaseVideo.play)showcaseVideo.play().catch(()=> {});
}
const showcaseVideoRare= container.querySelector('.showcase-video-rare');
if(showcaseVideoRare){
showcaseVideoRare.muted= true;
if(showcaseVideoRare.play)showcaseVideoRare.play().catch(()=> {});
}
const configuredTotal= Math.min(parseInt(fieldData.totalCards)|| 7,AUB_CARD_CAPACITY);
applyBottomGapByTotal(configuredTotal);
const mainCardForName= container.querySelector('.main-card');
const nameLabel= container.querySelector('.card-name');
if(mainCardForName&& nameLabel){
mainCardForName.appendChild(nameLabel);
}
const cardLabelEl= container.querySelector('.card-label');
if(mainCardForName&& cardLabelEl){
mainCardForName.appendChild(cardLabelEl);
}
const cardBoxRoot= container.querySelector('.card-box');
const mainCardEl= container.querySelector('.main-card');
const COSMOS_BOTTOM_URL= 'https://cdn.streamelements.com/uploads/01k4abbjabdjv93y2kjx0ke6kj.png';
const COSMOS_MIDDLE_URL= 'https://cdn.streamelements.com/uploads/01k4abbjb7prarw6z490k5zqd2.png';
const COSMOS_TOP_URL= 'https://cdn.streamelements.com/uploads/01k4abbj6vef4r9smdz5dgp4ww.png';
const setCosmosTextures= ()=> {
if(!mainCardEl)return;
if(COSMOS_BOTTOM_URL){
mainCardEl.style.setProperty('--cosmos-bottom',`url("${COSMOS_BOTTOM_URL}")`);
}
if(COSMOS_MIDDLE_URL){
mainCardEl.style.setProperty('--cosmos-mid',`url("${COSMOS_MIDDLE_URL}")`);
}
if(COSMOS_TOP_URL){
mainCardEl.style.setProperty('--cosmos-top',`url("${COSMOS_TOP_URL}")`);
}
};
const applyCardImageScale= ()=> {
if(!mainCardEl)return;
const scale= parseInt(fieldData.cardImageScale)|| 100;
mainCardEl.style.setProperty('--card-image-scale',scale);
};
const updatePointerVars= (clientX,clientY)=> {
if(!mainCardEl)return;
const rect= mainCardEl.getBoundingClientRect();
const x= clientX-rect.left;
const y= clientY-rect.top;
const nx= Math.max(0,Math.min(1,x/ rect.width));
const ny= Math.max(0,Math.min(1,y/ rect.height));
const cx= nx-0.5;
const cy= ny-0.5;
const pxPerc= nx* 100;
const pyPerc= ny* 100;
const dx= pxPerc-50;
const dy= pyPerc-50;
const dist= Math.min(1,Math.sqrt(dx* dx+dy* dy)/ 50);
mainCardEl.style.setProperty('--pointer-x',`${x.toFixed(2)}px`);
mainCardEl.style.setProperty('--pointer-y',`${y.toFixed(2)}px`);
mainCardEl.style.setProperty('--pointer-from-left',nx.toFixed(4));
mainCardEl.style.setProperty('--pointer-from-top',ny.toFixed(4));
mainCardEl.style.setProperty('--pointer-from-center',dist.toFixed(4));
const centerXPercent= (nx* 100)-50;
const centerYPercent= (ny* 100)-50;
const rotX= -(centerXPercent/ 3.5);
const rotY= (centerYPercent/ 2);
mainCardEl.style.setProperty('--rotate-x',`${rotX.toFixed(2)}deg`);
mainCardEl.style.setProperty('--rotate-y',`${rotY.toFixed(2)}deg`);
};
const handleMouseMove= (e)=> {
updatePointerVars(e.clientX,e.clientY);
};
const handleMouseLeave= ()=> {
if(!mainCardEl)return;
mainCardEl.style.setProperty('--pointer-x',`50%`);
mainCardEl.style.setProperty('--pointer-y',`50%`);
mainCardEl.style.setProperty('--pointer-from-left',`0.5`);
mainCardEl.style.setProperty('--pointer-from-top',`0.5`);
mainCardEl.style.setProperty('--pointer-from-center',`0`);
mainCardEl.style.setProperty('--rotate-x',`0deg`);
mainCardEl.style.setProperty('--rotate-y',`0deg`);
mainCardEl.style.setProperty('--bg-shift-x',`0px`);
mainCardEl.style.setProperty('--bg-shift-y',`0px`);
};
startTiltSync= ()=> {
if(!mainCardEl)return;
if(tiltSyncRAF)cancelAnimationFrame(tiltSyncRAF);
const readAnglesFromTransform= ()=> {
if(!mainCardEl)return{rx:0,ry:0};
const style= getComputedStyle(mainCardEl);
const t= style.transform;
if(!t|| t=== 'none')return{rx:0,ry:0};
if(t.startsWith('matrix3d(')){
const vals= t.slice(9,-1).split(',').map(Number);
const m11= vals[0],m12= vals[1],m13= vals[2];
const m21= vals[4],m22= vals[5],m23= vals[6];
const m31= vals[8],m32= vals[9],m33= vals[10];
const ry= Math.asin(-m13);
const cy= Math.cos(ry)|| 1;
const rx= Math.atan2(m23,m33);
return{rx:rx* 180/ Math.PI,ry:ry* 180/ Math.PI};
}else if(t.startsWith('matrix(')){
return{rx:0,ry:0};
}
return{rx:0,ry:0};
};
let sRx= 0;
let sRy= 0;
const smooth= (prev,next,a)=> prev+(next-prev)* a;
const SMOOTH_ALPHA= 0.18;
const loop= ()=> {
const{rx,ry}= readAnglesFromTransform();
sRx= smooth(sRx,rx,SMOOTH_ALPHA);
sRy= smooth(sRy,ry,SMOOTH_ALPHA);
mainCardEl.style.setProperty('--rotate-x',`${sRx.toFixed(2)}deg`);
mainCardEl.style.setProperty('--rotate-y',`${sRy.toFixed(2)}deg`);
const clamp= (v,min,max)=> Math.max(min,Math.min(max,v));
const smoothstep01= (t)=> t* t* (3-2* t);
const mapTiltToPercent= (deg,maxDeg,range)=> {
const n= clamp(Math.abs(deg)/ maxDeg,0,1);
const eased= smoothstep01(n);
return 50+Math.sign(deg)* eased* range;
};
const maxDeg= 18;
const px= clamp(mapTiltToPercent(sRy,maxDeg,45),0,100);
const py= clamp(mapTiltToPercent(-sRx,maxDeg,36),0,100);
mainCardEl.style.setProperty('--pointer-x',`${px.toFixed(2)}%`);
mainCardEl.style.setProperty('--pointer-y',`${py.toFixed(2)}%`);
mainCardEl.style.setProperty('--pointer-from-left',(px/ 100).toFixed(4));
mainCardEl.style.setProperty('--pointer-from-top',(py/ 100).toFixed(4));
const dx= (px-50)/ 50;
const dy= (py-50)/ 50;
const dist= clamp(Math.sqrt(dx* dx+dy* dy),0,1);
mainCardEl.style.setProperty('--pointer-from-center',dist.toFixed(4));
const maxDegX= 18;
const maxDegY= 22;
const nX= clamp(sRx/ maxDegX,-1,1);
const nY= clamp(sRy/ maxDegY,-1,1);
const rectNow= mainCardEl.getBoundingClientRect();
const cardAspect= rectNow.width/ rectNow.height;
const maskMultiplier= cardAspect< 0.8? 1.5:1.0;
const parallax= {
bottom:{x:6.25* maskMultiplier,y:6.25* maskMultiplier},
mid:{x:10.0* maskMultiplier,y:10.0* maskMultiplier},
top:{x:16.25* maskMultiplier,y:16.25* maskMultiplier},
};
mainCardEl.style.setProperty('--parallax-x-bottom',`${(-nY* parallax.bottom.x).toFixed(2)}%`);
mainCardEl.style.setProperty('--parallax-y-bottom',`${(nX* parallax.bottom.y).toFixed(2)}%`);
mainCardEl.style.setProperty('--parallax-x-mid',`${(-nY* parallax.mid.x).toFixed(2)}%`);
mainCardEl.style.setProperty('--parallax-y-mid',`${(nX* parallax.mid.y).toFixed(2)}%`);
mainCardEl.style.setProperty('--parallax-x-top',`${(-nY* parallax.top.x).toFixed(2)}%`);
mainCardEl.style.setProperty('--parallax-y-top',`${(nX* parallax.top.y).toFixed(2)}%`);
const baseMultiplierX= cardAspect< 0.8? 0.08:0.13;
const baseMultiplierY= cardAspect< 0.8? 0.07:0.12;
const bgShiftXpx= (-nY* rectNow.width* baseMultiplierX).toFixed(2);
const bgShiftYpx= (nX* rectNow.height* baseMultiplierY).toFixed(2);
mainCardEl.style.setProperty('--bg-shift-x',`${bgShiftXpx}px`);
mainCardEl.style.setProperty('--bg-shift-y',`${bgShiftYpx}px`);
const oblique= clamp((Math.abs(nX)+Math.abs(nY))* 0.7,0,1);
let oBottom= clamp(0.70+oblique* 0.30,0,1);
let oMid= clamp(0.60+oblique* 0.40,0,1);
let oTop= clamp(0.50+oblique* 0.50,0,1);
const boostVar= parseFloat(getComputedStyle(mainCardEl).getPropertyValue('--holo-boost'));
const boost= isNaN(boostVar)? 1:boostVar;
oBottom= clamp(oBottom* boost,0,1);
oMid= clamp(oMid* boost,0,1);
oTop= clamp(oTop* boost,0,1);
mainCardEl.style.setProperty('--holo-opacity-bottom',oBottom.toFixed(3));
mainCardEl.style.setProperty('--holo-opacity-mid',oMid.toFixed(3));
mainCardEl.style.setProperty('--holo-opacity-top',oTop.toFixed(3));
tiltSyncRAF= requestAnimationFrame(loop);
};
tiltSyncRAF= requestAnimationFrame(loop);
};
stopTiltSync= ()=> {
if(tiltSyncRAF){
cancelAnimationFrame(tiltSyncRAF);
tiltSyncRAF= null;
}
};
if(cardBoxRoot){
cardBoxRoot.addEventListener('mousemove',handleMouseMove);
cardBoxRoot.addEventListener('mouseenter',handleMouseMove);
cardBoxRoot.addEventListener('mouseleave',handleMouseLeave);
}else{
window.addEventListener('mousemove',handleMouseMove);
window.addEventListener('mouseout',handleMouseLeave);
}
startTiltSync();
setCosmosTextures();
applyCardImageScale();
const tb2= container.querySelector('.tear-border-2');
if(tb2)tb2.innerHTML= `
  <svg width="490" height="690" viewBox="0 0 490 690" fill="none" xmlns="http://www.w3.org/2000/svg">
    <g filter="url(#filter0_ii_2658_517)">
      <path d="M26.1516 663.655L47.4349 687.706C50.1306 690.752 54.4959 690.752 57.1814 687.706L76.0307 666.402L94.8799 687.706C97.5755 690.752 101.941 690.752 104.626 687.706L123.476 666.402L142.325 687.706C145.021 690.752 149.386 690.752 152.071 687.706L170.921 666.402L189.77 687.706C192.466 690.752 196.831 690.752 199.516 687.706L219.814 664.763L240.112 687.706C242.807 690.752 247.173 690.752 249.858 687.706L270.156 664.763L290.453 687.706C293.149 690.752 297.514 690.752 300.2 687.706L319.049 666.402L337.898 687.706C340.594 690.752 344.959 690.752 347.645 687.706L366.494 666.402L385.343 687.706C388.039 690.752 392.404 690.752 395.09 687.706L413.939 666.402L432.788 687.706C435.484 690.752 439.849 690.752 442.535 687.706L463.818 663.655L486.299 689.057C487.656 690.597 489.98 689.5 489.98 687.341V633.857H0V687.341C0 689.511 2.32347 690.597 3.68134 689.057L26.1616 663.655H26.1516Z" fill="url(#paint0_linear_2658_517)"/>
    </g>
    <path d="M472.62 571.97C472.65 487.14 472.68 402.31 472.71 317.48C472.71 317.27 472.71 317.06 472.71 316.86C472.71 316.66 472.71 316.44 472.71 316.24C472.68 231.41 472.65 146.58 472.62 61.75C473.17 41.91 477.66 23.74 488.28 7.26C489.52 5.34 489.97 2.45 490 0H0C0.03 2.45 0.48 5.34 1.72 7.25C12.34 23.73 16.83 41.9 17.38 61.74C17.35 146.57 17.32 231.4 17.29 316.23C17.29 316.44 17.29 316.65 17.29 316.85C17.29 317.06 17.29 317.27 17.29 317.47C17.32 402.3 17.35 487.13 17.38 571.96C16.83 591.8 12.34 609.97 1.72 626.45C0.48 628.37 0.03 631.26 0 633.71H490C489.97 631.25 489.52 628.36 488.28 626.45C477.66 609.97 473.17 591.8 472.62 571.96V571.97Z" fill="url(#paint1_linear_2658_517)"/>
    <g filter="url(#filter1_ii_2658_517)">
      <path d="M472.62 571.97C472.65 487.14 472.68 402.31 472.71 317.48C472.71 317.27 472.71 317.06 472.71 316.86C472.71 316.66 472.71 316.44 472.71 316.24C472.68 231.41 472.65 146.58 472.62 61.75C473.17 41.91 477.66 23.74 488.28 7.26C489.52 5.34 489.97 2.45 490 0H0C0.03 2.45 0.48 5.34 1.72 7.25C12.34 23.73 16.83 41.9 17.38 61.74C17.35 146.57 17.32 231.4 17.29 316.23C17.29 316.44 17.29 316.65 17.29 316.85C17.29 317.06 17.29 317.27 17.29 317.47C17.32 402.3 17.35 487.13 17.38 571.96C16.83 591.8 12.34 609.97 1.72 626.45C0.48 628.37 0.03 631.26 0 633.71H490C489.97 631.25 489.52 628.36 488.28 626.45C477.66 609.97 473.17 591.8 472.62 571.96V571.97Z" fill="white" fill-opacity="0.01"/>
    </g>
    <path d="M21.9398 620.68C29.1098 606.5 32.8698 590.51 33.3798 572.14L33.2898 316.23L33.3798 61.57C32.7698 40.1 27.7398 21.89 18.0098 5.98999C24.2698 10.83 33.2098 18.91 40.5998 31.08C48.1098 43.45 51.0598 55.15 52.5198 63.03C67.7598 145.15 68.8598 314.07 68.8598 314.07C68.8598 314.07 70.0798 501.34 52.5698 570.5C48.7798 585.45 41.1998 597.9 41.1998 597.9C36.0898 606.28 29.6198 613.94 21.9498 620.68H21.9398Z" fill="url(#paint2_linear_2658_517)"/>
    <path d="M450.559 597.91C450.559 597.91 442.979 585.46 439.189 570.51C421.679 501.35 422.899 314.08 422.899 314.08C422.899 314.08 423.999 145.16 439.239 63.04C440.699 55.17 443.639 43.46 451.159 31.09C458.549 18.92 467.489 10.84 473.749 6C464.019 21.9 458.979 40.11 458.379 61.58L458.469 316.24L458.379 572.15C458.899 590.52 462.659 606.51 469.819 620.69C462.149 613.96 455.679 606.3 450.569 597.91H450.559Z" fill="url(#paint3_linear_2658_517)"/>
    <path d="M34.6895 622.72C80.2895 605.4 155.119 583.32 249.539 583.53C342.579 583.74 416.389 605.5 461.719 622.72H34.6895Z" fill="url(#paint4_linear_2658_517)"/>
    <path d="M43.5996 10.9902H448.41C403.62 26.7802 333.4 45.6502 245.87 45.6302C158.47 45.6102 88.3596 26.7702 43.5996 10.9902Z" fill="url(#paint5_linear_2658_517)"/>
    <defs>
      <filter id="filter0_ii_2658_517" x="0" y="630.857" width="489.98" height="74.1331" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
        <feFlood flood-opacity="0" result="BackgroundImageFix"/>
        <feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/>
        <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
        <feOffset dy="15"/>
        <feGaussianBlur stdDeviation="12.5"/>
        <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1"/>
        <feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 0.939772 0 0 0 0 0.939772 0 0 0 0.15 0"/>
        <feBlend mode="screen" in2="shape" result="effect1_innerShadow_2658_517"/>
        <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
        <feOffset dy="-4"/>
        <feGaussianBlur stdDeviation="1.5"/>
        <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0.295622 0 0 0 0 0.252563 0 0 0 0 0.473238 0 0 0 0.8 0"/>
        <feBlend mode="normal" in2="effect1_innerShadow_2658_517" result="effect2_innerShadow_2658_517"/>
      </filter>
      <filter id="filter1_ii_2658_517" x="-3" y="-2" width="496" height="635.71" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
        <feFlood flood-opacity="0" result="BackgroundImageFix"/>
        <feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/>
        <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
        <feOffset dx="-3" dy="-2"/>
        <feGaussianBlur stdDeviation="2"/>
        <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0.294118 0 0 0 0 0.25098 0 0 0 0 0.47451 0 0 0 0.8 0"/>
        <feBlend mode="normal" in2="shape" result="effect1_innerShadow_2658_517"/>
        <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
        <feOffset dx="3"/>
        <feGaussianBlur stdDeviation="2"/>
        <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0.294118 0 0 0 0 0.25098 0 0 0 0 0.47451 0 0 0 0.8 0"/>
        <feBlend mode="normal" in2="effect1_innerShadow_2658_517" result="effect2_innerShadow_2658_517"/>
      </filter>
      <linearGradient id="paint0_linear_2658_517" x1="0" y1="661.924" x2="719.5" y2="661.924" gradientUnits="userSpaceOnUse">
        <stop stop-color="#BBBFCF"/>
        <stop offset="1" stop-color="#EBEBEB"/>
      </linearGradient>
      <linearGradient id="paint1_linear_2658_517" x1="-25.03" y1="316.86" x2="523.78" y2="316.86" gradientUnits="userSpaceOnUse">
        <stop offset="0.05" stop-color="white" stop-opacity="0.61"/>
        <stop offset="0.08" stop-color="white" stop-opacity="0.47"/>
        <stop offset="0.1" stop-color="white" stop-opacity="0.34"/>
        <stop offset="0.13" stop-color="white" stop-opacity="0.23"/>
        <stop offset="0.16" stop-color="white" stop-opacity="0.15"/>
        <stop offset="0.2" stop-color="white" stop-opacity="0.08"/>
        <stop offset="0.24" stop-color="white" stop-opacity="0.03"/>
        <stop offset="0.31" stop-color="white" stop-opacity="0"/>
        <stop offset="0.49" stop-color="white" stop-opacity="0"/>
        <stop offset="0.66" stop-color="white" stop-opacity="0"/>
        <stop offset="0.72" stop-color="white" stop-opacity="0.03"/>
        <stop offset="0.77" stop-color="white" stop-opacity="0.08"/>
        <stop offset="0.8" stop-color="white" stop-opacity="0.15"/>
        <stop offset="0.83" stop-color="white" stop-opacity="0.23"/>
        <stop offset="0.86" stop-color="white" stop-opacity="0.34"/>
        <stop offset="0.89" stop-color="white" stop-opacity="0.47"/>
        <stop offset="0.91" stop-color="white" stop-opacity="0.61"/>
        <stop offset="0.93" stop-color="white" stop-opacity="0.78"/>
        <stop offset="0.95" stop-color="white"/>
      </linearGradient>
      <linearGradient id="paint2_linear_2658_517" x1="15.4098" y1="313.34" x2="72.3798" y2="313.34" gradientUnits="userSpaceOnUse">
        <stop offset="0.33" stop-color="white" stop-opacity="0.66"/>
        <stop offset="0.41" stop-color="white" stop-opacity="0.54"/>
        <stop offset="0.55" stop-color="white" stop-opacity="0.35"/>
        <stop offset="0.68" stop-color="white" stop-opacity="0.2"/>
        <stop offset="0.81" stop-color="white" stop-opacity="0.09"/>
        <stop offset="0.92" stop-color="white" stop-opacity="0.02"/>
        <stop offset="1" stop-color="white" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="paint3_linear_2658_517" x1="476.329" y1="313.34" x2="419.369" y2="313.34" gradientUnits="userSpaceOnUse">
        <stop offset="0.33" stop-color="white" stop-opacity="0.66"/>
        <stop offset="0.41" stop-color="white" stop-opacity="0.54"/>
        <stop offset="0.55" stop-color="white" stop-opacity="0.35"/>
        <stop offset="0.68" stop-color="white" stop-opacity="0.2"/>
        <stop offset="0.81" stop-color="white" stop-opacity="0.09"/>
        <stop offset="0.92" stop-color="white" stop-opacity="0.02"/>
        <stop offset="1" stop-color="white" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="paint4_linear_2658_517" x1="248.199" y1="624.73" x2="248.199" y2="580.83" gradientUnits="userSpaceOnUse">
        <stop offset="0.03" stop-color="white" stop-opacity="0.66"/>
        <stop offset="0.22" stop-color="white" stop-opacity="0.52"/>
        <stop offset="0.59" stop-color="white" stop-opacity="0.24"/>
        <stop offset="0.86" stop-color="white" stop-opacity="0.07"/>
        <stop offset="1" stop-color="white" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="paint5_linear_2658_517" x1="246.01" y1="47.4102" x2="246.01" y2="8.61023" gradientUnits="userSpaceOnUse">
        <stop offset="0.1" stop-color="white" stop-opacity="0.66"/>
        <stop offset="0.15" stop-color="white" stop-opacity="0.61"/>
        <stop offset="0.52" stop-color="white" stop-opacity="0.28"/>
        <stop offset="0.79" stop-color="white" stop-opacity="0.08"/>
        <stop offset="0.91" stop-color="white" stop-opacity="0"/>
      </linearGradient>
    </defs>
  </svg>`;
const packageImageURL= fieldData.packageImage;
const pkgEl= document.getElementById('package-image');
if(pkgEl){
const tag= (pkgEl.tagName|| '').toLowerCase();
if(tag=== 'image'){
pkgEl.setAttribute('href',packageImageURL);
pkgEl.setAttributeNS('http://www.w3.org/1999/xlink','href',packageImageURL);
}else{
pkgEl.src= packageImageURL;
}
}
fieldData= obj.detail.fieldData;
confettiSvgString= `<svg width="132" height="200" viewBox="0 0 33 50" xmlns="http://www.w3.org/2000/svg">
    <path d="M31.2185 50.0094C27.7076 49.313 24.1967 48.6096 20.6857 47.9132C18.3901 47.4584 16.0945 47.0036 13.7989 46.5417C14.0193 43.4506 13.9909 38.0927 11.7024 32.0241C8.6463 23.9162 3.29465 19.141 0.736084 17.13C5.30596 14.11 9.93979 10.9691 14.6234 7.69322C18.1556 5.22033 21.6097 2.75457 24.9785 0.295898C28.2762 7.03949 32.6044 18.2385 32.9029 32.5145C33.045 39.2865 32.249 45.2129 31.2114 50.0023L31.2185 50.0094Z" fill="#FFC5F8"/>
  </svg>`;
confettiSvgUrl= "data:image/svg+xml;base64,"+btoa(confettiSvgString);
if(typeof SE_API==='undefined'|| !SE_API.store){
console.warn('[TCG] ⚠️ SE_API.store not available on load. Waiting...');
}
const loadStore= async()=> {
let attempts= 0;
while(typeof SE_API=== 'undefined'&& attempts< 50){
await new Promise(r=> setTimeout(r,100));
attempts++;
}
try{
if(typeof SE_API!== 'undefined'&& SE_API.store){
const cardsData= await SE_API.store.get('revealedCardsByUser');
const countsData= await SE_API.store.get('revealedCountsByUser');
revealedCardsByUser= aubFusionObject(cardsData,'Collections');
revealedCountsByUser= aubFusionObject(countsData,'Quantités');
zSync(zState(await dimRead()));
storeLoaded= true;
setTimeout(signatureSchedule,1500);
}else{
console.error('[TCG] ❌ SE_API.store timeout - Store not available after 5s.');
}
}catch(err){
console.error('[TCG] ❌ Critical Store Load Error:',err);
}
};
loadStore();
aubergeLoadRanking();
aubExtraLoad();
setTimeout(()=> {
if(!storeLoaded){
console.warn('[TCG] ⚠️ Store load taking too long (10s) - Widget active but saving disabled for safety.');
}
},10000);
const mainCard= document.querySelector('.main-card');
if(mainCard){
mainCard.style.visibility= 'hidden';
mainCard.style.opacity= '0';
mainCard.classList.add('wobble-3d','wobble-3d-loop');
setTimeout(()=> {
mainCard.classList.remove('wobble-3d','wobble-3d-loop');
mainCard.style.visibility= '';
mainCard.style.opacity= '';
},50);
}
});
function hasPermission(event){
const data= event?.data|| {};
const tags= data.tags|| {};
const roles= new Set();
const addBadge= badge=> {
if(!badge)return;
if(typeof badge=== 'string'){
badge.split(',').forEach(part=> {
const role= part.split('/')[0].trim().toLowerCase();
if(role)roles.add(role);
});
}else if(Array.isArray(badge)){
badge.forEach(addBadge);
}else if(typeof badge=== 'object'){
if(badge.type)addBadge(badge.type);
if(badge.name)addBadge(badge.name);
Object.keys(badge).forEach(key=> {
if(!['type','name','version','url','description'].includes(key))roles.add(key.toLowerCase());
});
}
};
addBadge(tags.badges);
addBadge(data.badges);
if(String(tags.mod)=== '1'|| data.isMod=== true|| data.isModerator=== true)roles.add('moderator');
if(String(tags.subscriber)=== '1'|| data.isSubscriber=== true)roles.add('subscriber');
if(String(tags.vip)=== '1'|| data.isVip=== true)roles.add('vip');
if(data.isBroadcaster=== true|| data.isStreamer=== true)roles.add('broadcaster');
const username= String(data.nick|| data.username|| data.displayName|| '').replace(/^@/,'').toLowerCase();
const channel= String(fieldData?.channelName|| fieldData?.channel|| '').replace(/^@/,'').toLowerCase();
if(channel&& username=== channel)roles.add('broadcaster');
const required= String(fieldData?.commandPermission|| 'moderator').toLowerCase().trim();
if(roles.has('broadcaster'))return true;
if(required=== 'everyone')return true;
if(required=== 'subscriber')return roles.has('subscriber')|| roles.has('moderator')|| roles.has('vip');
if(required=== 'vip')return roles.has('vip')|| roles.has('moderator');
if(required=== 'broadcaster')return false;
return roles.has('moderator');
}
window.addEventListener('onEventReceived',function(obj){
if(!obj?.detail?.event)return;
const listener= obj.detail.listener;
const eventType= obj.detail.event.type;
const data= obj.detail.event;
const message= data?.data?.text|| data?.data?.message|| '';
const eventName= [data.name,data.data?.displayName,data.displayName].find(n=>typeof n=== "string" && n.trim())?.trim();
const tags= data?.data?.tags|| {};
if(listener=== "message"){
if(!data.data||typeof message!== "string"||![data.data.displayName,data.data.nick,data.data.username].some(n=>typeof n=== "string"&&n.trim()))return;
const messageText= message.toLowerCase().trim();
const username= [data.data.displayName,data.data.nick,data.data.username].find(n=>typeof n=== "string"&&n.trim()).trim();
const userKey= username.toLowerCase();
console.log(`[TCG] MSG from "${username}": "${messageText}"`);
const now= Date.now();
const cooldownSec= 50;
const cooldownType= 'per-user';
const isModOrBroadcaster= tags?.mod=== "1"|| (tags?.badges|| '').includes("broadcaster/1");
const checkCooldown= ()=> {
if(isModOrBroadcaster)return true;
if(cooldownType=== 'global'){
if(lastCommandTimeGlobal&& (now-lastCommandTimeGlobal< cooldownSec* 1000)){
return false;
}
}else{
if(lastCommandTimeByUser[userKey]&& (now-lastCommandTimeByUser[userKey]< cooldownSec* 1000)){
return false;
}
}
return true;
};
const updateCooldown= ()=> {
const timestamp= Date.now();
if(cooldownType=== 'global'){
lastCommandTimeGlobal= timestamp;
}else{
lastCommandTimeByUser[userKey]= timestamp;
}
};
if(raid.phase!== 'idle'){
const incoming= String(message|| '').trim().toLowerCase().split(/\s+/)[0];
if(![String(fieldData.cardCommand|| '!carte').toLowerCase(),...Object.keys(AUB_DRAW_COMMANDS),'!extra','!top5','!classement','!leaderboard'].includes(incoming))return;
}
const commandRaw= (message|| '').trim();
const commandLower= commandRaw.toLowerCase();
const battleCommand= (fieldData.battleCommand|| '').trim();
const acceptCommand= (fieldData.acceptCommand|| '').trim();
const cardCommand= (fieldData.cardCommand|| '').trim();
const resetCommand= (fieldData.resetUser|| '').trim();
const enableCard= fieldData.enableCard=== 'true'|| fieldData.enableCard=== true;
const enableBattle= fieldData.enableBattle=== 'true'|| fieldData.enableBattle=== true;
const enableAccept= fieldData.enableAccept=== 'true'|| fieldData.enableAccept=== true;
const enableReset= fieldData.enableReset=== 'true'|| fieldData.enableReset=== true;
console.log(`[TCG] Commands — battle:"${battleCommand}" accept:"${acceptCommand}" enableBattle:${enableBattle} enableAccept:${enableAccept}`);
console.log(`[TCG] Match check — messageText:"${messageText}" vs acceptCommand.toLowerCase():"${acceptCommand.toLowerCase()}" match:${messageText=== acceptCommand.toLowerCase()}`);
if(commandLower=== '!testextra'){
aubExtraTest(username);
return;
}
if(commandLower=== '!extra'){
aubExtraRequest(username,obj.detail.event);
return;
}
if(commandLower=== '!leaderboard'|| commandLower=== '!classement'|| commandLower=== '!top5'){
if(Date.now()-aubTop5Last<600000)return;
aubTop5Last=Date.now();
aubQueueScene('ranking',10300,async()=>{await aubergeLoadRanking();await aubergeRankingSaveQueue;if(aubergeRankingLoaded)aubergeShowLeaderboard();else aubNotice('Classement indisponible : stockage non chargé');});
return;
}
const tradeCommand= commandRaw.split(/\s+/)[0]
.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const tradeArguments= commandRaw.slice(commandRaw.split(/\s+/)[0].length).trim();
if(tradeCommand=== '!echange'|| tradeCommand=== '!trade'){
handleTradeOffer(data.data.nick|| data.data.username|| username,tradeArguments);
return;
}
if(['!echangeok','!accepttrade','!acceptechange'].includes(tradeCommand)){
handleTradeResponse(data.data.nick|| data.data.username|| username,true);
return;
}
if(['!echangepasok','!declinetrade','!refusechange'].includes(tradeCommand)){
handleTradeResponse(data.data.nick|| data.data.username|| username,false);
return;
}
if(enableBattle&& battleCommand&& (messageText=== battleCommand.toLowerCase()|| messageText.startsWith(battleCommand.toLowerCase()+' '))){
console.log(`[TCG] BATTLE command matched for "${username}"`);
if(!hasPermission(obj.detail.event)){
console.log(`[TCG] BATTLE REJECTED — permission denied for "${username}" (required: ${fieldData.commandPermission|| 'moderator'})`);
showAlert('Battle : autorisation insuffisante');
return;
}
if(isBattleQueuedOrActive()){
console.log('[TCG] BATTLE REJECTED — battle already active or waiting');
showAlert('Battle : un combat est déjà en cours ou en attente');
return;
}
const battleArgs= commandRaw.slice(battleCommand.length).trim().match(/^@([a-zA-Z0-9_]{1,25})\s+(\d+)$/);
if(!battleArgs){
showAlert('Format : !battle @Pseudo 18');
return;
}
const target= battleArgs[1];
const chosenNumber= Number(battleArgs[2]);
if(!aubBattleReady(username)||!aubBattleReady(target)){showAlert("Battle : délai de 3 minutes");return;}
if(target.toLowerCase()=== userKey){showAlert('Impossible de se défier soi-même');return;}
if(!storeLoaded){showAlert('Collections en cours de chargement');return;}
if(!userOwnsBattleCard(username,chosenNumber)){showAlert(`Tu ne possèdes pas la carte #${chosenNumber}`);return;}
cardQueue.push({type:'battle',fn:()=> handleBattleCommand(username,target,chosenNumber)});
if(!cardDrawing)processCardQueue();
return;
}
if(enableAccept&& acceptCommand&& (messageText=== acceptCommand.toLowerCase()|| messageText.startsWith(acceptCommand.toLowerCase()+' '))){
console.log(`[TCG] ACCEPT command matched for "${username}"`);
const perm= hasPermission(obj.detail.event);
console.log(`[TCG] hasPermission for "${username}": ${perm} (required: ${fieldData.commandPermission|| 'moderator'})`);
if(!perm){
console.log(`[TCG] ACCEPT REJECTED — permission denied for "${username}"`);
showAlert('Accept : autorisation insuffisante');
return;
}
const acceptArgs= commandRaw.slice(acceptCommand.length).trim().match(/^(\d+)$/);
if(!acceptArgs){showAlert('Format : !accept 7');return;}
if(!storeLoaded){showAlert('Collections en cours de chargement');return;}
handleAcceptCommand(username,Number(acceptArgs[1]));
return;
}
const drawMode=(Object.hasOwn(AUB_DRAW_COMMANDS,commandLower)?AUB_DRAW_COMMANDS[commandLower]:null) || (cardCommand&& (commandLower===cardCommand.toLowerCase()||commandLower.startsWith(cardCommand.toLowerCase()+' '))?'classic':null);
if(enableCard&&drawMode){
if(!hasPermission(obj.detail.event))return;
void livreDrawRequest(username,userKey === 'latrentaine31',drawMode).catch(e=>{console.error("[LIVRE V3.53.2] tirage",e);const reason=String(e?.message||e);aubNotice(reason.includes("Collections divergentes")?"Collections divergentes · actualiser OBS":reason.includes("lecture")?"Tirage bloqué · lecture du stockage":"Tirage bloqué · "+reason.slice(0,100));});
return;
}
if(false&& enableReset&& commandLower.startsWith('!reset all')){
const badgesStr= tags?.badges|| '';
const isBroadcaster= badgesStr.includes("broadcaster/1");
const isMod= tags?.mod=== "1";
if(!isBroadcaster&& !isMod)return;
revealedCardsByUser= {};
revealedCountsByUser= {};
SE_API.store.set('revealedCardsByUser',{})
.then(()=> {
showAlert(' All resets done');
})
.catch(err=> {});
SE_API.store.set('revealedCountsByUser',{})
.then(()=> {})
.catch(err=> {});
return;
}
if(false&& enableReset&& (commandLower=== resetCommand.toLowerCase()|| commandLower.startsWith(resetCommand.toLowerCase()+' '))){
const badgesStr= tags?.badges|| '';
const isBroadcaster= badgesStr.includes("broadcaster/1");
const isMod= tags?.mod=== "1";
if(!isBroadcaster&& !isMod)return;
const parts= commandRaw.split(' ');
if(parts.length>= 2){
const usernameToReset= parts[1];
const usernameKey= String(usernameToReset).toLowerCase();
if(revealedCardsByUser&& revealedCardsByUser.hasOwnProperty(usernameKey)){
delete revealedCardsByUser[usernameKey];
SE_API.store.set('revealedCardsByUser',revealedCardsByUser)
.then(()=> {
showAlert(` Reset for ${usernameToReset}`);
})
.catch(err=> {});
}
if(revealedCountsByUser&& revealedCountsByUser.hasOwnProperty(usernameKey)){
delete revealedCountsByUser[usernameKey];
SE_API.store.set('revealedCountsByUser',revealedCountsByUser)
.then(()=> {})
.catch(err=> {});
}
}
return;
}
}
if(obj.detail.event.listener=== 'widget-button'|| obj.detail.event.listener=== 'field-update'){
if(obj.detail.fieldData){
fieldData= obj.detail.fieldData;
}
if(obj.detail.event.listener=== 'widget-button'){
if(obj.detail.event.field=== 'testDrawCard'){
cardQueue.push(()=> drawCard("TestUser"));
if(!cardDrawing)processCardQueue();
}
if(obj.detail.event.field=== 'testTradeProposal'){
showTradeVisualTest('proposal');
}
if(obj.detail.event.field=== 'testTradeAccepted'){
showTradeVisualTest('accepted');
}
if(obj.detail.event.field=== 'testTradeExpired'){
showTradeVisualTest('expired');
}
if(obj.detail.event.field=== 'testBattle'){
if(isBattleQueuedOrActive())return;
const ensureTestUserHasCards= (name)=> {
const key= name.toLowerCase();
if(!revealedCardsByUser[key]|| revealedCardsByUser[key].length=== 0){
const totalCards= Math.min(parseInt(fieldData.totalCards)|| 7,AUB_CARD_CAPACITY);
const validNums= [];
for(let i= 1;i<= totalCards;i++){
if(getCardByNumber(i))validNums.push(i);
}
if(validNums.length=== 0)return;
const numToGive= Math.min(3,validNums.length);
const shuffled= [...validNums].sort(()=> Math.random()-0.5);
revealedCardsByUser[key]= shuffled.slice(0,numToGive);
if(!revealedCountsByUser[key])revealedCountsByUser[key]= {};
revealedCardsByUser[key].forEach(n=> {revealedCountsByUser[key][n]= 1;});
}
};
cardQueue.push({
type:'battle',
fn:()=> {
ensureTestUserHasCards("TestUser");
ensureTestUserHasCards("Opponent123");
const testA= (revealedCardsByUser.testuser|| [])[0];
const testB= (revealedCardsByUser.opponent123|| [])[0];
const testStarted= handleBattleCommand("TestUser","Opponent123",testA);
if(testStarted){
setTimeout(()=> {handleAcceptCommand("Opponent123",testB);},3000);
}
return testStarted;
}
});
if(!cardDrawing)processCardQueue();
}
}
}
if(listener=== "follower-latest"){
const followEffect= fieldData.followEffect=== 'true'|| fieldData.followEffect=== true;
if(followEffect){
const displayName= eventName;
if(!displayName)return;
cardQueue.push(()=> drawCard(displayName));
if(!cardDrawing){
processCardQueue();
}
}
}
if(eventType=== "communityGiftPurchase"){
const subEffect= fieldData.subEffect=== 'true'|| fieldData.subEffect=== true;
if(subEffect){
if(!eventName)return;
const giftAmount= (data.data?.amount|| 1)-1;
for(let i= 0;i< giftAmount;i++){
cardQueue.push(()=> drawCard(eventName));
}
if(!cardDrawing){
processCardQueue();
}
return;
}
return;
}
if(listener=== "subscriber-latest"){
const subEffect= fieldData.subEffect=== 'true'|| fieldData.subEffect=== true;
if(subEffect){
if(data.gifted&& data.isCommunityGift){
return;
}
const displayName= eventName;
if(!displayName)return;
cardQueue.push(()=> drawCard(displayName));
if(!cardDrawing){
processCardQueue();
}
}
}
if(listener=== "tip-latest"){
const tipEffect= fieldData.tipEffect=== 'true'|| fieldData.tipEffect=== true;
const minTip= parseFloat(fieldData.minTip);
const tipAmount= parseFloat(data.amount);
if(!isNaN(tipAmount)&& tipAmount>= minTip){
if(tipEffect){
const displayName= eventName;
if(!displayName)return;
cardQueue.push(()=> drawCard(displayName));
if(!cardDrawing){
processCardQueue();
}
}
}
}
if(listener=== "cheer-latest"){
const cheerEffect= fieldData.cheerEffect=== 'true'|| fieldData.cheerEffect=== true;
const minCheer= parseInt(fieldData.minCheer);
const cheerAmount= parseInt(data.amount);
if(!isNaN(cheerAmount)&& cheerAmount>= minCheer){
if(cheerEffect){
const displayName= eventName;
if(!displayName)return;
cardQueue.push(()=> drawCard(displayName));
if(!cardDrawing){
processCardQueue();
}
}
}
}
if(obj.detail.event.type=== "channelPointsRedemption"){
const pointsEffect= fieldData.pointsEffect=== 'true'|| fieldData.pointsEffect=== true;
if(pointsEffect){
const data= obj.detail.event.data;
const rewardTitle= String(data?.redemption|| "").trim().toLowerCase();
if(!rewardTitle)return;
const rewardMatch= String(fieldData.pointsReward|| "").trim().toLowerCase();
if(!rewardMatch||typeof data?.displayName!== "string"||!data.displayName.trim())return;
if(rewardTitle=== rewardMatch){
cardQueue.push(()=> drawCard(data.displayName));
if(!cardDrawing){
processCardQueue();
}
}
}
const battlePointsEffect= fieldData.battlePointsEffect=== 'true'|| fieldData.battlePointsEffect=== true;
if(battlePointsEffect){
const data= obj.detail.event.data;
const rewardTitle= String(data?.redemption|| "").trim().toLowerCase();
if(!rewardTitle)return;
const battleRewardMatch= (fieldData.battlePointsReward|| 'RedeemBattle').trim().toLowerCase();
if(rewardTitle=== battleRewardMatch){
const username= data.displayName;
showAlert('Utilise !battle @Pseudo Numéro dans le chat');
}
}
}
const badgesStr= tags?.badges|| '';
const isBroadcaster= badgesStr.includes("broadcaster/1");
const isMod= tags?.mod=== "1";
});
function showAlert(message){
if(raid.phase!=='idle')return;
const alertEl= document.getElementById("alert");
if(!alertEl)return;
alertEl.innerText= message;
alertEl.style.display= "block";
setTimeout(()=> {
alertEl.style.display= "none";
},3000);
}
let aubPairScheduled=false;
function saveRevealedCards(){saveRevealedCounts();}
function saveRevealedCounts(){
if(isEditorMode||!storeLoaded||AUB_TEST_SAFE()||aubPairScheduled)return;
aubPairScheduled=true;
queueMicrotask(()=>{
aubPairScheduled=false;
const c=aubClone(revealedCountsByUser),l=aubClone(revealedCardsByUser);
const task=aubMutationQueue.catch(()=>{}).then(async()=>{
await aubFusionStorage('set','revealedCountsByUser',c);
await aubFusionStorage('set','revealedCardsByUser',l);
let countsOK=false,cardsOK=false;
for(const delay of[0,350,700,1400,2800]){
if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
const actualCounts=await aubFusionStorage('get','revealedCountsByUser');
const actualCards=await aubFusionStorage('get','revealedCardsByUser');
countsOK=aubRepairEqual(actualCounts,c);cardsOK=aubRepairEqual(actualCards,l);
if(countsOK&&cardsOK){signatureDirty=true;setTimeout(signatureSchedule,1000);return;}
}
throw Error('Relecture collections non conforme après 5 vérifications : quantités='+countsOK+', listes='+cardsOK);
});
aubMutationQueue=task;task.catch(e=>{console.error('[COLLECTIONS]',e);aubNotice('Sauvegarde collections non confirmée : vérifier export');});
});
}
function showCompletionLabel(displayName){
const completionLabel= document.getElementById('completion-label');
if(!completionLabel)return;
completionLabel.innerHTML= `
    <div class="completion-nickname">${aubExtraEscape(displayName)}</div>
    <div class="completion-greeting">just completed the entire set!</div>
  `;
completionLabel.classList.remove('hide');
completionLabel.classList.add('show');
const cardScreenTime= (fieldData.cardTime|| 1);
const revealStartMs= 2800;
const totalDisplayTime= revealStartMs+cardScreenTime* 1000;
setTimeout(()=> {
completionLabel.classList.remove('show');
completionLabel.classList.add('hide');
setTimeout(()=> {
completionLabel.classList.remove('hide');
},600);
},totalDisplayTime-3500);
}
function triggerCompletionConfetti(){
if(typeof confetti=== 'function'){
setTimeout(()=> {
confetti({
count:50,
angle:90,
spread:120,
startVelocity:40,
decay:0.9,
gravity:0.8,
ticks:375,
origin:{x:0.5,y:0.5},
zIndex:10001,
shapes:["image"],
shapeOptions:{
image:[{
src:confettiSvgUrl,
width:720,
height:1080,
replaceColor:false
}]
}
});
},500);
}
}
function checkSetCompletion(userDisplayName){
const usernameKey= userDisplayName?.toLowerCase()|| 'nickname';
const totalCards= Math.min(parseInt(fieldData.totalCards)|| 7,AUB_CARD_CAPACITY);
const revealedSet= revealedCardsByUser[usernameKey]|| [];
const activeIds= Array.from({length:Math.min(totalCards,131)},(_,i)=> i+1).filter(id=> getCardByNumber(id));
if(activeIds.length> 0&& activeIds.every(id=> revealedSet.some(n=> Number(n)=== id))){
showCompletionLabel(userDisplayName);
triggerCompletionConfetti();
return true;
}
return false;
}
function getBattleDuration(){
const countdownSec= 15;
const challengeWaitMax= countdownSec* 1000;
const battleAnimationTime= 10500;
return Math.max(challengeWaitMax,battleAnimationTime)+1000;
}
function getCollectionDuration(username){
const key=String(username||'').toLowerCase();
const owned=(revealedCardsByUser[key]||[]).filter(n=>Number(revealedCountsByUser[key]?.[n]||0)>0&&getCardByNumber(n));
return 2800+Math.max(1,Math.ceil((owned.length+3)/6))*3500+1300;
}
function userOwnsBattleCard(username,cardNumber){
return aubOwnsPlayable(username,cardNumber,false);
}
function aubOwnsPlayable(username,cardNumber,raidAllowed){
const key= String(username|| '').toLowerCase();
const id= Number(cardNumber);
if(![117,157,158,159,160,161,162].includes(id)&& cosmicProtected(id)&& !(raidAllowed&& ([85,91,94,99,100,156].includes(id)||(astralRaid()&&astralRaidId(id)))))return false;
const configured= Math.min(Math.max(Number.parseInt(fieldData.totalCards,10)|| 7,1),AUB_CARD_CAPACITY);
if(!Number.isInteger(id)|| id< 1|| (id> configured&& ![157,158,159,160,161,162].includes(id)&& !(raidAllowed&&(id===156||(astralRaid()&&astralRaidId(id)))))|| !getCardByNumber(id))return false;
const owned= revealedCardsByUser[key];
if(!Array.isArray(owned)|| !owned.some(n=> Number(n)=== id))return false;
const count= revealedCountsByUser[key]?.[id];
return count=== undefined? true:Number(count)> 0;
}
function handleBattleCommand(username,targetOpponent,cardNumber){
if(battleState.active|| battleState.animationInProgress|| !storeLoaded)return false;
const selected= getCardByNumber(Number(cardNumber));
if(!targetOpponent|| !selected|| !userOwnsBattleCard(username,cardNumber)||
String(username).toLowerCase()=== String(targetOpponent).toLowerCase())return false;
if(!aubBattleReady(username)||!aubBattleReady(targetOpponent)){showAlert("Battle : délai de 3 minutes");return false;}
battleState.active= true;
battleState.challenger= username;
battleState.challengerCard= selected;
battleState.targetOpponent= String(targetOpponent).replace(/^@/,'');
battleState.opponent= null;
battleState.opponentCard= null;
showBattleChallenge(username,selected);
const countdownMs= 15* 1000;
battleState.timeoutId= setTimeout(()=> {
if(battleState.active&& !battleState.opponent){
stopBattleCountdown(true);
cleanupBattle();
}
},countdownMs);
startBattleCountdown(countdownMs);
return true;
}
function handleAcceptCommand(username,cardNumber){
if(battleState.evolution)return;
if(!battleState.active|| battleState.opponent|| battleState.animationInProgress)return;
if(String(username).toLowerCase()!== String(battleState.targetOpponent).toLowerCase()){
showAlert(`Défi réservé à @${battleState.targetOpponent}`);
return;
}
if(!userOwnsBattleCard(username,cardNumber)){
showAlert(`Tu ne possèdes pas la carte #${cardNumber}`);
return;
}
if(!userOwnsBattleCard(battleState.challenger,battleState.challengerCard.number)){
showAlert('Carte du challenger indisponible');
cleanupBattle();
return;
}
battleState.opponent= username;
battleState.opponentCard= getCardByNumber(Number(cardNumber));
if(battleState.timeoutId){clearTimeout(battleState.timeoutId);battleState.timeoutId= null;}
stopBattleCountdown(true);
startBattleAnimation();
}
function hideBattleCardForReveal(cardElement){
if(!cardElement)return;
const main= cardElement.querySelector('.battle-main-card');
if(!main)return;
main.style.visibility= 'hidden';
cardElement.querySelectorAll('.auberge-battle-card-back').forEach(el=> el.remove());
const back= document.createElement('div');
back.className= 'auberge-battle-card-back';
back.style.cssText= 'position:absolute;inset:0;z-index:20;background-position:center;background-repeat:no-repeat;background-size:contain;pointer-events:none;';
const backUrl= fieldData.collectionBackImage|| fieldData.unrevealedCardImage;
if(backUrl)back.style.backgroundImage= `url("${backUrl}")`;
else back.style.background= 'linear-gradient(135deg,#382059,#9b6dc0,#382059)';
cardElement.style.position= 'relative';
cardElement.appendChild(back);
}
function revealBattleCardsTogether(){
['challenger-card','opponent-card'].forEach(id=> {
const el= document.getElementById(id);
if(!el)return;
const main= el.querySelector('.battle-main-card');
if(main)main.style.visibility= 'visible';
el.querySelectorAll('.auberge-battle-card-back').forEach(back=> back.remove());
});
}
function getUserCards(username){
const usernameKey= username.toLowerCase();
const revealedNumbers= revealedCardsByUser[usernameKey]|| [];
const cards= [];
for(const cardNumber of revealedNumbers){
const card= getCardByNumber(cardNumber);
if(card){
cards.push(card);
}
}
return cards;
}
function getCardByNumber(cardNumber){
const cardName= fieldData[`card${cardNumber}Name`];
const cardImage= fieldData[`card${cardNumber}Image`];
const cardStars= fieldData[`card${cardNumber}Stars`];
if(String(cardName|| "").trim()&& cardImage&& cardStars!== undefined){
const card= {
number:cardNumber,
name:cardName,
image:cardImage,
stars:parseInt(cardStars)|| 0
};
return card;
}
return null;
}
function showBattleChallenge(challengerName,challengerCard){
const arena= document.getElementById('battle-arena');
const challengerCardElement= document.getElementById('challenger-card');
const challengerNameElement= document.getElementById('challenger-name');
const vsElement= document.getElementById('battle-vs');
if(arena){
let battleVid= arena.querySelector('.battle-video');
if(!battleVid){
battleVid= document.createElement('video');
battleVid.className= 'battle-video';
battleVid.src= 'https://cdn.streamelements.com/uploads/01k6d7gc06x60kss6tk5efmcyw.webm';
battleVid.autoplay= true;
battleVid.muted= true;
battleVid.loop= false;
battleVid.playsInline= true;
battleVid.preload= 'auto';
battleVid.style.position= 'absolute';
battleVid.style.top= '50%';
battleVid.style.left= '50%';
battleVid.style.width= '100%';
battleVid.style.height= 'auto';
battleVid.style.transform= 'translate(-50%, -50%) scale(1.8)';
battleVid.style.transformOrigin= 'center center';
battleVid.style.zIndex= '1';
battleVid.style.pointerEvents= 'none';
battleVid.style.opacity= '0';
battleVid.style.visibility= 'hidden';
arena.insertBefore(battleVid,arena.firstChild);
battleVid.addEventListener('ended',()=> {
battleVid.style.visibility= 'hidden';
battleVid.style.opacity= '0';
try{battleVid.pause&& battleVid.pause();}catch(e){}
});
}
battleVid.style.visibility= 'hidden';
battleVid.style.opacity= '0';
try{battleVid.pause&& battleVid.pause();}catch(e){}
}
challengerCardElement.innerHTML= generateBattleCardHTML(challengerCard);
challengerNameElement.textContent= challengerName;
const challengerBattleCard= challengerCardElement.querySelector('.battle-main-card');
if(challengerBattleCard){
const scale= parseInt(fieldData.cardImageScale)|| 100;
challengerBattleCard.style.setProperty('--card-image-scale',scale);
const cornerScale= (parseInt(fieldData.fontSize)|| 14)/ 14;
challengerBattleCard.style.setProperty('--corner-scale',cornerScale);
fitCardArt(challengerBattleCard,challengerCard.image);
}
addBattleCardTiltListeners(challengerCardElement);
hideBattleCardForReveal(challengerCardElement);
const targetName= document.getElementById('opponent-name');
if(targetName)targetName.textContent= battleState.targetOpponent|| '';
arena.classList.add('show');
setTimeout(()=> {
challengerCardElement.classList.add('show');
challengerNameElement.classList.add('show');
},200);
setTimeout(()=> {
if(vsElement){
vsElement.classList.remove('show');
void vsElement.offsetWidth;
vsElement.classList.add('show');
}
},600);
}
function startBattleAnimation(){
battleState.animationInProgress= true;
const opponentElement= document.getElementById('battle-opponent');
const opponentCardElement= document.getElementById('opponent-card');
const opponentNameElement= document.getElementById('opponent-name');
const challengerCardElement= document.getElementById('challenger-card');
const battleArena= document.getElementById('battle-arena');
const vsElement= document.getElementById('battle-vs');
if(battleArena){
const battleVid= battleArena.querySelector('.battle-video');
if(battleVid){
battleVid.style.visibility= 'hidden';
battleVid.style.opacity= '0';
try{battleVid.pause&& battleVid.pause();}catch(e){}
}
}
opponentCardElement.innerHTML= generateBattleCardHTML(battleState.opponentCard);
opponentNameElement.textContent= battleState.opponent;
const opponentBattleCard= opponentCardElement.querySelector('.battle-main-card');
if(opponentBattleCard){
const scale= parseInt(fieldData.cardImageScale)|| 100;
opponentBattleCard.style.setProperty('--card-image-scale',scale);
const cornerScale= (parseInt(fieldData.fontSize)|| 14)/ 14;
opponentBattleCard.style.setProperty('--corner-scale',cornerScale);
fitCardArt(opponentBattleCard,battleState.opponentCard.image);
}
addBattleCardTiltListeners(opponentCardElement);
hideBattleCardForReveal(opponentCardElement);
setTimeout(()=> {
opponentCardElement.classList.add('show');
opponentNameElement.classList.add('show');
},200);
setTimeout(()=> {
revealBattleCardsTogether();
const challengerNameEl= document.getElementById('challenger-name');
const opponentNameEl= document.getElementById('opponent-name');
if(challengerNameEl)challengerNameEl.classList.remove('show');
if(opponentNameEl)opponentNameEl.classList.remove('show');
if(vsElement)vsElement.classList.remove('show');
try{
const volume= (parseInt(fieldData?.battleSoundVolume?? 100))/ 100;
const battleSfx= new Audio('https://cdn.streamelements.com/uploads/01kg4y1vg6n6hq9dtbwbgsvdem.ogg');
battleSfx.volume= isNaN(volume)? 1:volume;
battleSfx.play().catch(()=> {});
}catch(err){}
setTimeout(()=> {
if(battleArena){
const battleVid= battleArena.querySelector('.battle-video');
if(battleVid){
battleVid.style.visibility= 'visible';
battleVid.style.opacity= '1';
battleVid.muted= true;
if(battleVid.play)battleVid.play().catch(()=> {});
}
}
challengerCardElement.classList.add('clash');
opponentCardElement.classList.add('clash');
},200);
},3200);
setTimeout(()=> {
const result= determineBattleWinner();
showBattleResult(result);
},5700);
}
function determineBattleWinner(){
if(battleState.evolution)return battleState.evoResult;
const a= Math.max(1,Number(battleState.challengerCard.stars)||1);
const b= Math.max(1,Number(battleState.opponentCard.stars)||1);
const challengerChance= Math.max(.25,Math.min(.75,.5+(a-b)*.05));
const challengerWins= Math.random()<challengerChance;
return{winner:challengerWins?battleState.challenger:battleState.opponent,
loser:challengerWins?battleState.opponent:battleState.challenger,
winnerCard:challengerWins?battleState.challengerCard:battleState.opponentCard,
loserCard:challengerWins?battleState.opponentCard:battleState.challengerCard,
tiebreaker:a===b,challengerChance};
}
function showBattleResult(result){
const challengerCardElement= document.getElementById('challenger-card');
const opponentCardElement= document.getElementById('opponent-card');
const resultElement= document.getElementById('battle-result');
const arena= document.getElementById('battle-arena');
if(arena){
const battleVid= arena.querySelector('.battle-video');
if(battleVid){
}
let victoryVid= arena.querySelector('.victory-video');
if(!victoryVid){
victoryVid= document.createElement('video');
victoryVid.className= 'victory-video';
victoryVid.src= 'https://cdn.streamelements.com/uploads/01k6d7gb42c6z0ghv08nqxng4s.webm';
victoryVid.autoplay= true;
victoryVid.muted= true;
victoryVid.loop= true;
victoryVid.playsInline= true;
victoryVid.preload= 'auto';
victoryVid.style.position= 'absolute';
victoryVid.style.top= '50%';
victoryVid.style.left= '50%';
victoryVid.style.width= '100%';
victoryVid.style.height= 'auto';
victoryVid.style.transform= 'translate(-50%, -50%) scale(1.5)';
victoryVid.style.transformOrigin= 'center center';
victoryVid.style.zIndex= '0';
victoryVid.style.pointerEvents= 'none';
victoryVid.style.opacity= '0';
victoryVid.style.visibility= 'hidden';
arena.insertBefore(victoryVid,arena.firstChild);
}
victoryVid.style.visibility= 'visible';
victoryVid.style.opacity= '1';
victoryVid.muted= true;
if(victoryVid.play)victoryVid.play().catch(()=> {});
}
challengerCardElement.classList.remove('clash');
opponentCardElement.classList.remove('clash');
let winnerCardElement;
if(result.winner=== battleState.challenger){
challengerCardElement.classList.add('winner');
opponentCardElement.classList.add('loser');
winnerCardElement= challengerCardElement;
}else{
opponentCardElement.classList.add('winner');
challengerCardElement.classList.add('loser');
winnerCardElement= opponentCardElement;
}
const winnerLabel= result.draw?"ÉGALITÉ !":`${String(result.winner).toUpperCase()} GAGNE !`;
if(result.draw){challengerCardElement.classList.remove("winner","loser");opponentCardElement.classList.remove("winner","loser");}
resultElement.textContent= winnerLabel;
resultElement.classList.add('show');
if(!battleState.evolution){
if(!isEditorMode&& !AUB_TEST_SAFE())for(const n of[result.winner,result.loser])aubBattleLast.set(String(n).toLowerCase(),Date.now());
aubergeRecordBattle(result.winner,result.loser);
cosmicEvent(result.winner,"wins");
transferCard(result.loser,result.winner,result.loserCard);
aubBattleRewardSchedule(result.winner,result.loser);
}
setTimeout(()=> {
cleanupBattle();
},6000);
}
function transferCard(fromUser,toUser,card){
if([117,157].includes(Number(card.number)))return;
const fromKey= fromUser.toLowerCase();
if([158,159,160,161,162].includes(Number(card.number))){if(isEditorMode||AUB_TEST_SAFE())return;const id=Number(card.number);if(Number(revealedCountsByUser[fromKey]?.[id])>0){delete revealedCountsByUser[fromKey][id];revealedCardsByUser[fromKey]=(revealedCardsByUser[fromKey]||[]).filter(n=>Number(n)!==id);saveRevealedCounts();}return;}
const toKey= toUser.toLowerCase();
let shouldRemoveFromUnique= false;
if(revealedCountsByUser[fromKey]&& typeof revealedCountsByUser[fromKey]=== 'object'){
const fromCount= revealedCountsByUser[fromKey][card.number]|| 0;
if(fromCount<= 1){
delete revealedCountsByUser[fromKey][card.number];
shouldRemoveFromUnique= true;
}else{
revealedCountsByUser[fromKey][card.number]= fromCount-1;
shouldRemoveFromUnique= false;
}
}else{
shouldRemoveFromUnique= true;
}
if(shouldRemoveFromUnique&& revealedCardsByUser[fromKey]){
const cardIndex= revealedCardsByUser[fromKey].indexOf(card.number);
if(cardIndex> -1){
revealedCardsByUser[fromKey].splice(cardIndex,1);
}
}
if(!revealedCardsByUser[toKey]){
revealedCardsByUser[toKey]= [];
}
if(!revealedCardsByUser[toKey].includes(card.number)){
revealedCardsByUser[toKey].push(card.number);
}
if(!revealedCountsByUser[toKey]|| typeof revealedCountsByUser[toKey]!== 'object'){
revealedCountsByUser[toKey]= {};
}
revealedCountsByUser[toKey][card.number]= (revealedCountsByUser[toKey][card.number]|| 0)+1;
saveRevealedCards();
saveRevealedCounts();
}
function generateBattleCardHTML(card){
if(card.evolution)return `<div class="battle-main-card ${fieldData.enableTilt!=='false'?'battle-tilt':''}" style="background-image:url('${card.image}');background-size:contain;background-repeat:no-repeat;background-position:center"></div>`;

const starSVG= `
    <svg viewBox="56 56 32 32" xmlns="http://www.w3.org/2000/svg">
      <path fill="currentColor" d="M80.488 74.147L78.1953 75.6084C77.5585 76.0146 77.0849 76.6293 76.8549 77.3465L76.0239 79.9328C75.3241 82.1078 72.6496 82.8935 70.8826 81.4422L68.783 79.7169C68.2007 79.2376 67.4686 78.9781 66.7144 78.9806L63.9956 78.99C61.7072 78.9987 60.1334 76.6988 60.9698 74.5735L61.9646 72.0469C62.2401 71.3457 62.2621 70.5695 62.0267 69.8538L61.1763 67.275C60.4616 65.104 62.1647 62.8987 64.4471 63.0367L67.161 63.1998C67.9138 63.245 68.6595 63.0255 69.268 62.5817L71.4619 60.9725C73.3063 59.6233 75.934 60.5591 76.5096 62.7702L77.193 65.3994C77.3821 66.1284 77.822 66.769 78.433 67.2105L80.6394 68.7992C82.4942 70.1356 82.4155 72.9195 80.488 74.1488L80.488 74.147Z"/>
    </svg>
  `;
const starsHTML= Array.from({length:5},(_,i)=> {
const filled= i< card.stars? ' filled':'';
return`<span class="star${filled}">${starSVG}</span>`;
}).join('');
const holoStarsCards= parseInt(fieldData.holoStarsCards)|| 5;
const holoActive= card.stars>= holoStarsCards;
const holoClass= holoActive? 'battle-holo-active':'';
const tiltClass= fieldData.enableTilt!== 'false'? 'battle-tilt':'';
const holoLayers= holoActive
? `<div class="battle-holo-shine"></div>
       <div class="battle-holo-glare"></div>`
:'';
return`
    <div class="battle-main-card ${holoClass} ${tiltClass}" style="background-image: url('${card.image}');">
      ${holoLayers}
      <div class="battle-card-number" style="display: ${fieldData.showNumber=== false? 'none':'flex'}">
        <span>${card.number}</span>
      </div>
      <svg class="battle-corner-svg" style="display: ${fieldData.showCorner=== false? 'none':'block'}" xmlns="http://www.w3.org/2000/svg" width="703" height="703">
        <svg viewBox="0 0 116 114" xmlns="http://www.w3.org/2000/svg">
          <path d="M116 78C116 97.8823 99.8823 114 80 114L-7.62939e-06 114L-8.10418e-07 36C9.27743e-07 16.1177 16.1177 -1.10259e-06 36 6.35572e-07L116 7.62939e-06L116 78Z"/>
        </svg>
      </svg>
      <div class="battle-card-name" style="display: ${fieldData.showCardTitle? 'flex':'none'}">${card.name}</div>
      <div class="battle-card-info-overlay" style="display: ${fieldData.showStars? 'flex':'none'}">
        <div class="battle-card-stars">${starsHTML}</div>
      </div>
    </div>
  `;
}
function addBattleCardTiltListeners(cardElement){
if(fieldData.enableTilt=== 'false')return;
const battleCard= cardElement.querySelector('.battle-main-card');
if(!battleCard|| !battleCard.classList.contains('battle-tilt'))return;
let battleTiltSyncRAF= null;
const startBattleTiltSync= ()=> {
if(battleTiltSyncRAF)cancelAnimationFrame(battleTiltSyncRAF);
const readAnglesFromTransform= ()=> {
if(!battleCard)return{rx:0,ry:0};
const style= getComputedStyle(battleCard);
const t= style.transform;
if(!t|| t=== 'none')return{rx:0,ry:0};
if(t.startsWith('matrix3d(')){
const vals= t.slice(9,-1).split(',').map(Number);
const m11= vals[0],m12= vals[1],m13= vals[2];
const m21= vals[4],m22= vals[5],m23= vals[6];
const m31= vals[8],m32= vals[9],m33= vals[10];
const ry= Math.asin(-m13);
const cy= Math.cos(ry)|| 1;
const rx= Math.atan2(m23,m33);
return{rx:rx* 180/ Math.PI,ry:ry* 180/ Math.PI};
}
return{rx:0,ry:0};
};
let sRx= 0,sRy= 0;
const smooth= (prev,next,a)=> prev+(next-prev)* a;
const SMOOTH_ALPHA= 0.18;
const loop= ()=> {
const{rx,ry}= readAnglesFromTransform();
sRx= smooth(sRx,rx,SMOOTH_ALPHA);
sRy= smooth(sRy,ry,SMOOTH_ALPHA);
battleCard.style.setProperty('--rotate-x',`${sRx.toFixed(2)}deg`);
battleCard.style.setProperty('--rotate-y',`${sRy.toFixed(2)}deg`);
const clamp= (v,min,max)=> Math.max(min,Math.min(max,v));
const maxDegX= 18,maxDegY= 22;
const nX= clamp(sRx/ maxDegX,-1,1);
const nY= clamp(sRy/ maxDegY,-1,1);
const rectNow= battleCard.getBoundingClientRect();
const cardAspect= rectNow.width/ rectNow.height;
const maskMultiplier= cardAspect< 0.8? 1.5:1.0;
const parallax= {
bottom:{x:6.25* maskMultiplier,y:6.25* maskMultiplier},
mid:{x:10.0* maskMultiplier,y:10.0* maskMultiplier},
top:{x:16.25* maskMultiplier,y:16.25* maskMultiplier},
};
battleCard.style.setProperty('--parallax-x-bottom',`${(-nY* parallax.bottom.x).toFixed(2)}%`);
battleCard.style.setProperty('--parallax-y-bottom',`${(nX* parallax.bottom.y).toFixed(2)}%`);
battleCard.style.setProperty('--parallax-x-mid',`${(-nY* parallax.mid.x).toFixed(2)}%`);
battleCard.style.setProperty('--parallax-y-mid',`${(nX* parallax.mid.y).toFixed(2)}%`);
battleCard.style.setProperty('--parallax-x-top',`${(-nY* parallax.top.x).toFixed(2)}%`);
battleCard.style.setProperty('--parallax-y-top',`${(nX* parallax.top.y).toFixed(2)}%`);
const baseMultiplierX= cardAspect< 0.8? 0.08:0.13;
const baseMultiplierY= cardAspect< 0.8? 0.07:0.12;
const bgShiftXpx= (-nY* rectNow.width* baseMultiplierX).toFixed(2);
const bgShiftYpx= (nX* rectNow.height* baseMultiplierY).toFixed(2);
battleCard.style.setProperty('--bg-shift-x',`${bgShiftXpx}px`);
battleCard.style.setProperty('--bg-shift-y',`${bgShiftYpx}px`);
const oblique= clamp((Math.abs(nX)+Math.abs(nY))* 0.7,0,1);
let oBottom= clamp(0.70+oblique* 0.30,0,1);
let oMid= clamp(0.60+oblique* 0.40,0,1);
let oTop= clamp(0.50+oblique* 0.50,0,1);
const boostVar= parseFloat(getComputedStyle(battleCard).getPropertyValue('--holo-boost'));
const boost= isNaN(boostVar)? 1:boostVar;
oBottom= clamp(oBottom* boost,0,1);
oMid= clamp(oMid* boost,0,1);
oTop= clamp(oTop* boost,0,1);
battleCard.style.setProperty('--holo-opacity-bottom',oBottom.toFixed(3));
battleCard.style.setProperty('--holo-opacity-mid',oMid.toFixed(3));
battleCard.style.setProperty('--holo-opacity-top',oTop.toFixed(3));
battleTiltSyncRAF= requestAnimationFrame(loop);
};
loop();
};
const stopBattleTiltSync= ()=> {
if(battleTiltSyncRAF){
cancelAnimationFrame(battleTiltSyncRAF);
battleTiltSyncRAF= null;
}
};
const updateBattlePointerVars= (clientX,clientY)=> {
if(!battleCard)return;
const rect= battleCard.getBoundingClientRect();
const x= clientX-rect.left;
const y= clientY-rect.top;
const nx= Math.max(0,Math.min(1,x/ rect.width));
const ny= Math.max(0,Math.min(1,y/ rect.height));
const pxPerc= nx* 100;
const pyPerc= ny* 100;
const dx= pxPerc-50;
const dy= pyPerc-50;
const dist= clamp(Math.sqrt(dx* dx+dy* dy),0,1);
battleCard.style.setProperty('--pointer-x',`${pxPerc.toFixed(1)}%`);
battleCard.style.setProperty('--pointer-y',`${pyPerc.toFixed(1)}%`);
battleCard.style.setProperty('--pointer-from-left',nx.toFixed(4));
battleCard.style.setProperty('--pointer-from-top',ny.toFixed(4));
battleCard.style.setProperty('--pointer-from-center',dist.toFixed(4));
const centerXPercent= (nx* 100)-50;
const centerYPercent= (ny* 100)-50;
const rotX= -(centerXPercent/ 3.5);
const rotY= (centerYPercent/ 2);
battleCard.style.setProperty('--rotate-x',`${rotX.toFixed(2)}deg`);
battleCard.style.setProperty('--rotate-y',`${rotY.toFixed(2)}deg`);
};
const handleMouseMove= (e)=> {
updateBattlePointerVars(e.clientX,e.clientY);
};
const handleMouseLeave= ()=> {
if(!battleCard)return;
battleCard.style.setProperty('--pointer-x',`50%`);
battleCard.style.setProperty('--pointer-y',`50%`);
battleCard.style.setProperty('--pointer-from-left',`0.5`);
battleCard.style.setProperty('--pointer-from-top',`0.5`);
battleCard.style.setProperty('--pointer-from-center',`0`);
battleCard.style.setProperty('--rotate-x',`0deg`);
battleCard.style.setProperty('--rotate-y',`0deg`);
battleCard.style.setProperty('--bg-shift-x',`0px`);
battleCard.style.setProperty('--bg-shift-y',`0px`);
};
battleCard.addEventListener('mousemove',handleMouseMove);
battleCard.addEventListener('mouseenter',handleMouseMove);
battleCard.addEventListener('mouseleave',handleMouseLeave);
const setBattleCosmosTextures= ()=> {
if(!battleCard)return;
const COSMOS_BOTTOM_URL= 'https://cdn.streamelements.com/uploads/01k4abbjabdjv93y2kjx0ke6kj.png';
const COSMOS_MIDDLE_URL= 'https://cdn.streamelements.com/uploads/01k4abbjb7prarw6z490k5zqd2.png';
const COSMOS_TOP_URL= 'https://cdn.streamelements.com/uploads/01k4abbj6vef4r9smdz5dgp4ww.png';
if(COSMOS_BOTTOM_URL){
battleCard.style.setProperty('--cosmos-bottom',`url("${COSMOS_BOTTOM_URL}")`);
}
if(COSMOS_MIDDLE_URL){
battleCard.style.setProperty('--cosmos-mid',`url("${COSMOS_MIDDLE_URL}")`);
}
if(COSMOS_TOP_URL){
battleCard.style.setProperty('--cosmos-top',`url("${COSMOS_TOP_URL}")`);
}
battleCard.style.setProperty('--card-opacity','1');
battleCard.style.setProperty('--space','3%');
const baseX= 25+Math.random()* 50;
const baseY= 25+Math.random()* 50;
battleCard.style.setProperty('--cosmosbg',`${baseX.toFixed(1)}% ${baseY.toFixed(1)}%`);
battleCard.style.setProperty('--holo-boost','1');
};
setBattleCosmosTextures();
startBattleTiltSync();
battleCard._cleanupTiltSync= stopBattleTiltSync;
}
function cleanupBattle(){
const arena= document.getElementById('battle-arena');
const resultElement= document.getElementById('battle-result');
const challengerCardElement= document.getElementById('challenger-card');
const opponentCardElement= document.getElementById('opponent-card');
const challengerNameElement= document.getElementById('challenger-name');
const opponentNameElement= document.getElementById('opponent-name');
const vsElement= document.getElementById('battle-vs');
stopBattleCountdown();
if(arena){
const battleVid= arena.querySelector('.battle-video');
if(battleVid){
if(battleVid.ended){
battleVid.style.opacity= '0';
battleVid.style.visibility= 'hidden';
try{battleVid.pause&& battleVid.pause();}catch(e){}
}
}
const victoryVid= arena.querySelector('.victory-video');
if(victoryVid){
victoryVid.style.opacity= '0';
victoryVid.style.visibility= 'hidden';
try{victoryVid.pause&& victoryVid.pause();}catch(e){}
}
}
const elementsToFade= [
arena,resultElement,challengerCardElement,opponentCardElement,
challengerNameElement,opponentNameElement,vsElement
];
elementsToFade.forEach(el=> {
if(el){
el.style.transition= 'opacity 400ms ease-out';
el.style.opacity= '0';
}
});
setTimeout(()=> {
arena.classList.remove('show','winner-centered');
resultElement.classList.remove('show');
challengerCardElement.classList.remove('show','clash','winner','loser','centered');
opponentCardElement.classList.remove('show','clash','winner','loser','centered');
challengerNameElement.classList.remove('show');
opponentNameElement.classList.remove('show');
vsElement.classList.remove('show');
},400);
const challengerBattleCard= challengerCardElement.querySelector('.battle-main-card');
const opponentBattleCard= opponentCardElement.querySelector('.battle-main-card');
if(challengerBattleCard&& challengerBattleCard._cleanupTiltSync){
challengerBattleCard._cleanupTiltSync();
}
if(opponentBattleCard&& opponentBattleCard._cleanupTiltSync){
opponentBattleCard._cleanupTiltSync();
}
setTimeout(()=> {
challengerCardElement.innerHTML= '';
opponentCardElement.innerHTML= '';
challengerNameElement.textContent= '';
opponentNameElement.textContent= '';
resultElement.textContent= '';
elementsToFade.forEach(el=> {
if(el){
el.style.opacity= '';
el.style.transition= '';
}
});
battleState.active= false;
battleState.evolution=false;battleState.evoResult=null;battleState.evoAccepting=false;
battleState.challenger= null;
battleState.challengerCard= null;
battleState.opponent= null;
battleState.opponentCard= null;
battleState.targetOpponent= null;
battleState.animationInProgress= false;
if(battleState.timeoutId){
clearTimeout(battleState.timeoutId);
battleState.timeoutId= null;
}
if(battleState.countdownInterval){
clearInterval(battleState.countdownInterval);
battleState.countdownInterval= null;
}
if(battleJobDone)battleJobDone();
},450);
}
let raidPendingStart= null;
let raidPowerVisible= false;
const AUB_POWER_COMPATIBLE= new Set(['card','singular-draw','extra','fusion','trade']);
let aubPowerDone= Promise.resolve();
function aubPowerCompatible(type){return AUB_POWER_COMPATIBLE.has(type);}
function aubPowerPump(){
if(aubPuissanceActive|| !aubPuissancePending.length|| !['idle','signup','fight'].includes(raid.phase)|| raidPendingStart)return;
if(cardDrawing&& !aubPowerCompatible(currentJobType))return;
if(raid.phase==='idle'&& !cardDrawing&& cardQueue.length&& !aubPowerCompatible(typeof cardQueue[0]==='function'?'card':cardQueue[0].type))return;
const username=aubPuissancePending.shift();
aubPuissanceActive=true;raidPowerVisible=true;
aubPowerDone=new Promise(resolve=>{
const finish=()=>{aubPuissanceActive=false;raidPowerVisible=false;resolve();if(raid.phase!=='idle')aubPowerPump();else if(!cardDrawing)processCardQueue();else aubPowerPump();};
Promise.resolve().then(()=>aubPuissanceDisplay(username,finish)).catch(err=>{console.error('[PUISSANCE]',err);finish();});
});
}
function processCardQueue(){
if(tradeCommitInProgress||aubRepairRunning){setTimeout(processCardQueue,250);return;}
cardDrawing=false;currentJobType=null;
if(raid.phase!== 'idle')return;
const nextType=typeof cardQueue[0]==='function'?'card':cardQueue[0]?.type;
if(raidPowerVisible&& (raidPendingStart|| (nextType&& !aubPowerCompatible(nextType))))return;
if(raidPendingStart){const start=raidPendingStart;raidPendingStart=null;cardDrawing=false;currentJobType=null;start();return;}
if(cardQueue.length=== 0){
if(signatureDirty)setTimeout(signatureSchedule,1000);
cardDrawing= false;
currentJobType= null;
aubPowerPump();
return;
}
cardDrawing= true;
const job= cardQueue.shift();
let jobFunction;
let jobDuration;
if(typeof job=== 'function'){
jobFunction= job;
currentJobType= 'card';
const cardScreenTime= (fieldData.cardTime|| 1);
const totalCooldown= (fieldData.cooldownTime|| 1);
const revealStartMs= 2800;
jobDuration= Math.max(totalCooldown* 1000+revealStartMs+cardScreenTime* 1000,revealStartMs+250+6300+200);
}else{
jobFunction= job.fn;
currentJobType= job.type;
jobDuration= job.duration|| 5000;
}
aubPowerPump();
if(currentJobType=== 'battle'){
let advanced= false;
const advance= ()=> {
if(advanced)return;
advanced= true;
clearTimeout(fallbackTimer);
battleJobDone= null;
processCardQueue();
};
const fallbackTimer= setTimeout(advance,getBattleDuration()+15000);
battleJobDone= advance;
try{if(jobFunction()=== false){showAlert('Battle : impossible de démarrer le défi');advance();}}catch(err){console.error('[TCG] BATTLE ERROR',err);showAlert('Battle : erreur JavaScript (voir console OBS)');advance();}
return;
}
if(currentJobType=== "battle-reward"|| currentJobType=== "battle-progress"|| currentJobType=== "cosmic"|| currentJobType=== "singular-draw"|| currentJobType=== "extra"|| currentJobType=== "ranking"|| currentJobType=== "puissance"|| currentJobType=== "dimension"){
Promise.resolve().then(jobFunction).then(ms=>{if(typeof ms==="number"&&ms>0)jobDuration=ms;}).catch(err=> {console.error("[RECOMPENSE]",err);aubNotice("Récompense : sauvegarde indisponible");}).finally(()=> setTimeout(processCardQueue,jobDuration));
return;
}
try{jobFunction();}catch(err){console.error("[TCG] Animation",err);}
setTimeout(()=> {
processCardQueue();
},jobDuration);
}
function aubQueueScene(type,duration,fn){
cardQueue.push({type,duration,fn});
if(!cardDrawing)processCardQueue();
}
function isBattleQueuedOrActive(){
return battleState.active|| currentJobType=== 'battle'|| cardQueue.some(job=> job&& job.type=== 'battle');
}
function startCardLoop(){
if(isLoopActive)return;
isLoopActive= true;
const loopInterval= (fieldData.cooldownTime|| 3)* 1000;
const testDisplayName= "Nickname";
cardLoopInterval= setInterval(()=> {
if(!isLoopActive){
clearInterval(cardLoopInterval);
return;
}
cardQueue.push(()=> drawCard(testDisplayName));
if(!cardDrawing){
processCardQueue();
}
},loopInterval);
}
function cleanupTestData(){
const testKey= 'nickname';
if(revealedCardsByUser[testKey]){
delete revealedCardsByUser[testKey];
}
if(revealedCountsByUser[testKey]){
delete revealedCountsByUser[testKey];
}
testBattleUsers.forEach(username=> {
const key= username.toLowerCase();
if(revealedCardsByUser[key]){
delete revealedCardsByUser[key];
}
if(revealedCountsByUser[key]){
delete revealedCountsByUser[key];
}
});
saveRevealedCards();
saveRevealedCounts();
}
function stopCardLoop(){
if(!isLoopActive)return;
isLoopActive= false;
if(cardLoopInterval){
clearInterval(cardLoopInterval);
cardLoopInterval= null;
}
cleanupTestData();
}
function startBattleLoop(){
if(isBattleLoopActive)return;
isBattleLoopActive= true;
battleLoopState= 'waiting';
ensureTestUsersHaveCards();
const loopInterval= (fieldData.cooldownTime|| 3)* 1000+2000;
battleLoopInterval= setInterval(()=> {
if(!isBattleLoopActive){
clearInterval(battleLoopInterval);
return;
}
executeBattleLoopStep();
},loopInterval);
}
function stopBattleLoop(){
if(!isBattleLoopActive)return;
isBattleLoopActive= false;
battleLoopState= 'waiting';
if(battleLoopInterval){
clearInterval(battleLoopInterval);
battleLoopInterval= null;
}
cleanupTestData();
}
function ensureTestUsersHaveCards(){
if(!fieldData){
return;
}
const totalCards= Math.min(parseInt(fieldData.totalCards)|| 7,AUB_CARD_CAPACITY);
let validCards= 0;
const validCardNumbers= [];
for(let i= 1;i<= totalCards;i++){
const card= getCardByNumber(i);
if(card){
validCards++;
validCardNumbers.push(i);
}
}
if(validCards=== 0){
for(let i= 1;i<= 5;i++){
const name= fieldData[`card${i}Name`];
const image= fieldData[`card${i}Image`];
const stars= fieldData[`card${i}Stars`];
}
return;
}
testBattleUsers.forEach(username=> {
const usernameKey= username.toLowerCase();
if(!revealedCardsByUser[usernameKey]|| revealedCardsByUser[usernameKey].length=== 0){
const numCards= Math.min(3,validCards);
const cardNumbers= [];
const availableCards= [...validCardNumbers];
for(let i= 0;i< numCards;i++){
let randomIndex= Math.floor(Math.random()* availableCards.length);
let cardNum= availableCards[randomIndex];
availableCards.splice(randomIndex,1);
cardNumbers.push(cardNum);
}
revealedCardsByUser[usernameKey]= cardNumbers;
if(!revealedCountsByUser[usernameKey]){
revealedCountsByUser[usernameKey]= {};
}
cardNumbers.forEach(num=> {
revealedCountsByUser[usernameKey][num]= 1;
});
}else{
}
});
saveRevealedCards();
saveRevealedCounts();
}
function executeBattleLoopStep(){
if(battleState.active){
return;
}
const challenger= 'TestUser1';
const accepter= 'TestUser2';
ensureTestUsersHaveCards();
cardQueue.push({
type:'battle',
fn:()=> handleBattleCommand(challenger,accepter,(revealedCardsByUser[String(challenger).toLowerCase()]|| [])[0]),
duration:getBattleDuration()
});
setTimeout(()=> {
if(battleState.active&& battleState.challenger=== challenger){
handleAcceptCommand(accepter,(revealedCardsByUser[String(accepter).toLowerCase()]|| [])[0]);
}
},2000);
if(!cardDrawing){
processCardQueue();
}
}
let collectionTimeout;
let collectionPageInterval;
function getShowCollectionFn(userDisplayName){
return async()=> {
const key=String(userDisplayName||'').toLowerCase();
const wrapper=document.querySelector('.card-wrapper');
if(!wrapper)return;
const list=wrapper.querySelector('.card-mini-list'),info=wrapper.querySelector('.card-info'),title=wrapper.querySelector('.user-text');
if(!list||!info)return;
const counts=revealedCountsByUser[key]||{};
const owned=[...new Set(revealedCardsByUser[key]||[])].map(Number)
.filter(n=>n>0&&Number(counts[n]||0)>0&&getCardByNumber(n)).sort((a,b)=>a-b);
let absinteIds=[];
try{
if(typeof SE_API!=='undefined'&&SE_API.store){
const saved=await SE_API.store.get(AUB_ABSINTE_KEY);
const raw=saved&&saved[key];
absinteIds=Array.isArray(raw)?raw:[];
}
}catch(err){console.warn('[COLLECTION] Absintes indisponibles (cartes classiques conservées)',err);}
const absintes=AUB_ABSINTE_DEFS.filter(def=>absinteIds.includes(def.id));
const entries=[...owned.map(n=>({kind:'normal',number:n})),...absintes.map(def=>({kind:'absinte',def}))];
const pages=Math.max(1,Math.ceil(entries.length/6));
let page=0;
if(collectionTimeout)clearTimeout(collectionTimeout);
if(collectionPageInterval)clearInterval(collectionPageInterval);
function renderPage(){
list.innerHTML='';
const grid=document.createElement('div');grid.className='auberge-collection-grid';
entries.slice(page*6,(page+1)*6).forEach(entry=>{
const tile=document.createElement('div');tile.className='auberge-collection-tile';
const img=document.createElement('img');
const id=document.createElement('span');id.className='auberge-collection-number';
const name=document.createElement('div');name.className='auberge-collection-name';
if(entry.kind==='absinte'){
tile.classList.add('auberge-collection-absinte');
img.src=aubAbsinteImageUrl(entry.def);img.alt=entry.def.name;
id.textContent='ABSINTE';
name.textContent=entry.def.name;
tile.append(img,id,name);
if(!img.src){img.remove();const missing=document.createElement('div');missing.className='auberge-collection-absinte-missing';missing.textContent='Illustration à renseigner';tile.insertBefore(missing,name);}
}else{
const n=entry.number,card=getCardByNumber(n);
img.src=card.image;img.alt=card.name;
id.textContent='#'+String(n).padStart(2,'0');
const qty=document.createElement('span');qty.className='auberge-collection-qty';qty.textContent='×'+counts[n];
name.textContent=card.name;
tile.append(img,id,qty,name);
}
grid.appendChild(tile);
});
if(!entries.length){const empty=document.createElement('div');empty.className='auberge-collection-empty';empty.textContent='Aucune carte pour le moment';grid.appendChild(empty);}
list.appendChild(grid);
const footer=document.createElement('div');footer.className='auberge-collection-footer';
footer.textContent=entries.length+' carte(s) différente(s) dont '+absintes.length+' Absinte(s) • Page '+(page+1)+'/'+pages;
list.appendChild(footer);
}
if(title){title.textContent='Collection de '+(userDisplayName||'Viewer');title.classList.add('aub-collection-royal');}
wrapper.classList.remove('hid','hidden');wrapper.style.visibility='visible';
info.style.opacity='1';info.style.transform='scale(1)';wrapper.classList.add('collection-mode');
renderPage();
collectionPageInterval=setInterval(()=>{if(page>=pages-1){clearInterval(collectionPageInterval);collectionPageInterval=null;return;}page++;renderPage();},3500);
collectionTimeout=setTimeout(()=>{if(collectionPageInterval)clearInterval(collectionPageInterval);collectionPageInterval=null;wrapper.classList.add('hid');setTimeout(()=>{wrapper.style.visibility='hidden';wrapper.classList.remove('collection-mode');},500);},2800+pages*3500);
};
}
const AUB_DRAW_COMMANDS=Object.freeze({'!carte':'classic','!cartecosmique':'cosmic','!cartechronique':'evolution','!carteastrale':'astral','!carteroyale':'royal'});
function aubDrawSet(id,mode){
 if(mode==='legacy')return true;
 if(mode==='cosmic')return (id>=63&&id<=72)||(id>=74&&id<=86);
 if(mode==='royal')return id>=87&&id<=94;
 if(mode==='astral')return id>=132&&id<=143&&zUnlocked.has(id);
 if(mode==='classic')return id<=62||id===73||(id>=101&&id<=131);
 return false;
}
function aubDrawPool(key,mode){
 const cards=aubExtraCards().filter(c=>c.number<=131&&cosmicDrawable(c.number,key));
 for(const id of zUnlocked){const c=getCardByNumber(id);if(c)cards.push({...c,probability:Number(fieldData[`card${id}Percentage`])||22});}
 return cards.filter(c=>aubDrawSet(c.number,mode));
}
function drawCard(userDisplayName, evolutionPreview = null, drawMode='legacy'){
if(!evolutionPreview&&drawMode!=='legacy'&&!aubDrawPool(String(userDisplayName).toLowerCase(),drawMode).length){aubNotice('Aucune carte disponible dans cette collection');return 100;}
if(!evolutionPreview && !storeLoaded&& !isEditorMode)return;
const usernameKey= userDisplayName?.toLowerCase()|| 'nickname';
if(!evolutionPreview){
if(!revealedCardsByUser[usernameKey]){
revealedCardsByUser[usernameKey]= [];
}
if(!revealedCountsByUser[usernameKey]){
revealedCountsByUser[usernameKey]= {};
}
}
const volume= (parseInt(fieldData?.openingSoundVolume?? 100))/ 100;
const startaudio= new Audio('https://cdn.streamelements.com/uploads/01kg7f67mmb6me323dym7scajz.ogg');
startaudio.volume= volume;
startaudio.play().catch(()=> {});
const cardWrapper= document.querySelector('.card-wrapper');
const mainCard= cardWrapper.querySelector('.main-card');
const miniList= cardWrapper.querySelector('.card-mini-list');
const packageContainer= cardWrapper.querySelector('.package-container');
const tearBorder2Each= cardWrapper.querySelector('.tear-border-2');
const cardBox= cardWrapper.querySelector('.card-box');
const cardLabel= cardWrapper.querySelector('.card-label');
const cardInfo= cardWrapper.querySelector('.card-info');
const radial= cardWrapper.querySelector('.radial-container');
const cardScreenTime= (fieldData.cardTime|| 1);
const revealStartMs= 2800;
if(startTiltSync)startTiltSync();
packageContainer.style.opacity= '0';
cardBox.style.opacity= '0';
cardLabel.style.opacity= '0';
cardLabel.style.visibility= 'hidden';
cardInfo.style.opacity= '0';
radial.style.opacity= '0';
cardInfo.style.transform= 'scale(0)';
cardWrapper.style.visibility= 'visible';
cardWrapper.classList.remove('hidden');
cardWrapper.classList.remove('hid');
if(packageContainer){
packageContainer.classList.remove('tear-enter-scope');
void packageContainer.offsetWidth;
packageContainer.classList.add('tear-enter-scope');
}
if(tearBorder2Each){
tearBorder2Each.classList.remove('tear-enter');
void tearBorder2Each.offsetWidth;
tearBorder2Each.classList.add('tear-enter');
}
packageContainer.style.animation= 'none';
void packageContainer.offsetWidth;
packageContainer.style.animation= 'fadeScaleIn 4.5s ease';
const packageVideoEach= cardWrapper.querySelector('.package-video');
if(packageVideoEach){
packageVideoEach.style.visibility= 'visible';
packageVideoEach.style.opacity= '1';
try{packageVideoEach.currentTime= 0;}catch(e){}
packageVideoEach.muted= true;
setTimeout(()=> {
if(packageVideoEach.play)packageVideoEach.play().catch(()=> {});
},320);
}
cardBox.style.animation= 'none';
void cardBox.offsetWidth;
cardBox.style.animation= 'cardBoxIn 7.5s ease 0.2s forwards';
setTimeout(()=> {
radial.style.opacity= '1';
radial.style.animation= 'pulseRadial 5s ease-in-out infinite';
const radialSvg= radial.querySelector('.radial-svg');
if(radialSvg){
radialSvg.style.animation= 'spinRadialSvg 5s linear infinite';
}
},revealStartMs);
setTimeout(()=> {
},3200);
setTimeout(()=> {
cardInfo.style.opacity= '1';
cardInfo.style.transform= 'scale(1)';
const userText= document.querySelector('.user-text');
if(userText){
const displayName= userDisplayName|| 'Nickname';
userText.classList.remove('aub-collection-royal');
userText.textContent= `${displayName}`;
}
},revealStartMs+200);
let chosenCard=evolutionPreview;
if(!evolutionPreview){
const totalCards= Math.min(parseInt(fieldData.totalCards)|| 7,AUB_CARD_CAPACITY);
const cards= [];
for(let i= 1;i<= Math.min(totalCards,131);i++){
cards.push({
number:i,
image:fieldData[`card${i}Image`],
name:fieldData[`card${i}Name`]|| `Card ${i}`,
probability:parseFloat(fieldData[`card${i}Percentage`])|| 0,
stars:parseInt(fieldData[`card${i}Stars`])|| 1,
});
}
for(const id of zUnlocked){const c=getCardByNumber(id);if(c)cards.push({...c,probability:Number(fieldData[`card${id}Percentage`])||22});}
const eligible= cards.filter(c=>(zUnlocked.has(c.number)||String(fieldData[`card${c.number}Name`]|| "").trim())&& c.image&& c.probability>0&& c.number!==117&& (zUnlocked.has(c.number)||cosmicDrawable(c.number,usernameKey)));
cards.splice(0,cards.length,...eligible.filter(c=>aubDrawSet(c.number,drawMode)));
if(!cards.length)return;
const totalProbability= cards.reduce((sum,c)=> sum+c.probability,0);
const r= Math.random()* totalProbability;
let cumulative= 0;
chosenCard= cards[0];
for(const card of cards){
cumulative+= card.probability;
if(r<= cumulative){
chosenCard= card;
break;
}
}
}
if(AUB_FULL_ART_IDS.has(chosenCard.number)&& chosenCard.image){
setTimeout(()=> aubExtraRevealFullArt(chosenCard,userDisplayName),revealStartMs+250);
}
let isNew=false;
if(!evolutionPreview){
if(!Array.isArray(revealedCardsByUser[usernameKey])){
revealedCardsByUser[usernameKey]= [];
}
isNew= !revealedCardsByUser[usernameKey].includes(chosenCard.number);
if(isNew){
revealedCardsByUser[usernameKey].push(chosenCard.number);
saveRevealedCards();
setTimeout(()=> {
checkSetCompletion(userDisplayName);
},3500);
}
const countsForUser= revealedCountsByUser[usernameKey]|| {};
const prevCount= countsForUser[chosenCard.number]|| 0;
const newCount= prevCount+1;
countsForUser[chosenCard.number]= newCount;
revealedCountsByUser[usernameKey]= countsForUser;
saveRevealedCounts();
cosmicEvent(userDisplayName,"check");
}
if(cardLabel){
cardLabel.classList.remove('label-in','label-out');
if(isNew){
cardLabel.textContent= 'new';
cardLabel.style.visibility= 'visible';
void cardLabel.offsetWidth;
cardLabel.classList.add('label-in');
const hideAt= 4000;
setTimeout(()=> {
cardLabel.classList.remove('label-in');
void cardLabel.offsetWidth;
cardLabel.classList.add('label-out');
setTimeout(()=> {
cardLabel.style.visibility= 'hidden';
cardLabel.classList.remove('label-out');
},650);
},hideAt);
}else{
cardLabel.style.visibility= 'hidden';
}
}
const holoStarsCards= parseInt(fieldData.holoStarsCards)|| 5;
const holoShouldActivate= (chosenCard.stars>= holoStarsCards);
if(mainCard){
if(holoShouldActivate){
mainCard.classList.add('holo-cosmos-active');
mainCard.style.setProperty('--card-opacity','1');
mainCard.style.setProperty('--space','3%');
const baseX= 25+Math.random()* 50;
const baseY= 25+Math.random()* 50;
mainCard.style.setProperty('--cosmosbg',`${baseX.toFixed(1)}% ${baseY.toFixed(1)}%`);
}else{
mainCard.classList.remove('holo-cosmos-active');
mainCard.style.setProperty('--card-opacity','0');
mainCard.style.setProperty('--space','4%');
mainCard.style.removeProperty('--cosmosbg');
}
}
const showcaseVideoEl= document.querySelector('.showcase-video');
const showcaseVideoRareEl= document.querySelector('.showcase-video-rare');
if(showcaseVideoEl){
showcaseVideoEl.style.opacity= '0';
showcaseVideoEl.style.visibility= 'hidden';
}
if(showcaseVideoRareEl){
showcaseVideoRareEl.style.opacity= '0';
showcaseVideoRareEl.style.visibility= 'hidden';
}
setTimeout(()=> {
if(holoShouldActivate){
if(showcaseVideoRareEl){
showcaseVideoRareEl.style.visibility= 'visible';
showcaseVideoRareEl.style.opacity= '1';
showcaseVideoRareEl.muted= true;
if(showcaseVideoRareEl.play)showcaseVideoRareEl.play().catch(()=> {});
}
}else{
if(showcaseVideoEl){
showcaseVideoEl.style.visibility= 'visible';
showcaseVideoEl.style.opacity= '1';
showcaseVideoEl.muted= true;
if(showcaseVideoEl.play)showcaseVideoEl.play().catch(()=> {});
}
}
},3425);
if(mainCard){
setTimeout(()=> {
mainCard.style.setProperty('--card-opacity','0');
mainCard.classList.remove('holo-cosmos-active');
mainCard.style.setProperty('--space','4%');
const sparkles= cardWrapper.querySelectorAll('.sparkles-container');
sparkles.forEach(el=> el.remove());
mainCard.style.removeProperty('--cosmosbg');
stopTiltSync();
setTimeout(()=> {
mainCard.classList.remove('wobble-3d-loop');
},500);
},revealStartMs+cardScreenTime* 1000);
}
if(chosenCard.image){
mainCard.style.backgroundImage= `url('${chosenCard.image}')`;
mainCard.style.backgroundColor= 'transparent';
mainCard.style.setProperty('--holo-boost','1');
fitCardArt(mainCard,chosenCard.image);
try{
const img= new Image();
img.crossOrigin= 'anonymous';
img.onload= ()=> {
try{
const w= 24,h= 24;
const canvas= document.createElement('canvas');
canvas.width= w;canvas.height= h;
const ctx= canvas.getContext('2d');
ctx.drawImage(img,0,0,w,h);
const data= ctx.getImageData(0,0,w,h).data;
let sum= 0;
for(let i= 0;i< data.length;i+= 4){
const r= data[i],g= data[i+1],b= data[i+2];
const lum= 0.2126*(r/255)+0.7152*(g/255)+0.0722*(b/255);
sum+= lum;
}
const avg= sum/ (w*h);
let boost= 1;
if(avg> 0.85)boost= 1.55;
else if(avg> 0.70)boost= 1.30;
mainCard.style.setProperty('--holo-boost',String(boost));
}catch(e){
mainCard.style.setProperty('--holo-boost','1');
}
};
img.onerror= ()=> {mainCard.style.setProperty('--holo-boost','1');};
img.src= chosenCard.image;
}catch(e){
mainCard.style.setProperty('--holo-boost','1');
}
}else{
mainCard.style.backgroundImage= 'none';
mainCard.style.backgroundColor= 'white';
mainCard.style.setProperty('--holo-boost','1');
fitCardArt(mainCard,'');
}
if(mainCard){
setTimeout(()=> {
mainCard.classList.add('wobble-3d-loop');
},1500);
}
setTimeout(()=> {
mainCard.classList.remove('wobble-3d');
void mainCard.offsetWidth;
mainCard.classList.add('wobble-3d');
const onAnimEnd= ()=> {
mainCard.classList.remove('wobble-3d');
mainCard.removeEventListener('animationend',onAnimEnd);
};
mainCard.addEventListener('animationend',onAnimEnd);
},1500);
const infoOverlay= mainCard.querySelector('.card-info-overlay');
const starSVG= `
    <svg viewBox="56 56 32 32" xmlns="http://www.w3.org/2000/svg">
      <path fill="currentColor" d="M80.488 74.147L78.1953 75.6084C77.5585 76.0146 77.0849 76.6293 76.8549 77.3465L76.0239 79.9328C75.3241 82.1078 72.6496 82.8935 70.8826 81.4422L68.783 79.7169C68.2007 79.2376 67.4686 78.9781 66.7144 78.9806L63.9956 78.99C61.7072 78.9987 60.1334 76.6988 60.9698 74.5735L61.9646 72.0469C62.2401 71.3457 62.2621 70.5695 62.0267 69.8538L61.1763 67.275C60.4616 65.104 62.1647 62.8987 64.4471 63.0367L67.161 63.1998C67.9138 63.245 68.6595 63.0255 69.268 62.5817L71.4619 60.9725C73.3063 59.6233 75.934 60.5591 76.5096 62.7702L77.193 65.3994C77.3821 66.1284 77.822 66.769 78.433 67.2105L80.6394 68.7992C82.4942 70.1356 82.4155 72.9195 80.488 74.1488L80.488 74.147Z"/>
    </svg>
  `;
if(infoOverlay){
const nameEl= mainCard.querySelector('.card-name');
if(nameEl)nameEl.textContent= chosenCard.name;
const starsWrap= infoOverlay.querySelector('.card-stars');
const count= Math.max(0,Math.min(5,chosenCard.stars|| 0));
const five= Array.from({length:5},(_,i)=> {
const filled= i< count? ' filled':'';
return`<span class="star${filled}">${starSVG}</span>`;
}).join('');
starsWrap.innerHTML= five;
const svgs= starsWrap.querySelectorAll('svg');
svgs.forEach(svg=> {
svg.removeAttribute('width');
svg.removeAttribute('height');
svg.style.width= '';
svg.style.height= '';
svg.style.display= '';
});
if(nameEl){
nameEl.style.display= fieldData.showCardTitle? 'flex':'none';
}
if(starsWrap){
starsWrap.style.display= fieldData.showStars? 'flex':'none';
}
}
for(let i= 1;i<= AUB_CARD_CAPACITY;i++){
const span= mainCard.querySelector(`.card-number-${i} span`);
if(span)span.textContent= '';
}
const number1= mainCard.querySelector('.card-number-1 span');
const number2= mainCard.querySelector('.card-number-2 span');
if(number1)number1.textContent= chosenCard.number;
if(number2)number2.textContent= chosenCard.number;
if(miniList)miniList.replaceChildren();
setTimeout(()=> {
cardWrapper.classList.add('hid');
setTimeout(()=> {
cardWrapper.style.visibility= 'hidden';
},500);
},revealStartMs+cardScreenTime* 1000);
}
const tradeOffers= new Map();
const tradeLifetimeMs= 60000;
let tradeOverlayTimer= null;
let tradeCommitInProgress= false;
function tradeUserKey(name){
return String(name|| '').replace(/^@/,'').trim().toLowerCase();
}
function tradeCardList(){
const count= Math.min(parseInt(fieldData.totalCards,10)|| 7,AUB_CARD_CAPACITY);
const cards= [];
for(let n= 1;n<= count;n++){
const card= getCardByNumber(n);
if(card&& !cosmicProtected(n))cards.push(card);
}
for(const id of zUnlocked){const c=getCardByNumber(id);if(c)cards.push(c);}
return cards;
}
function tradeCardMatch(value){
const normalized= String(value|| '').trim().toLowerCase();
return tradeCardList().find(card=> String(card.number)=== normalized|| card.name.toLowerCase()=== normalized);
}
function parseTradeCards(value){
const words= String(value|| '').trim();
const cards= tradeCardList();
const possibilities= cards.flatMap(a=> cards.map(b=> ({
a,b,phrase:`${a.name} ${b.name}`.toLowerCase(),
ids:`${a.number} ${b.number}`
})));
const match= possibilities.find(p=> p.phrase=== words.toLowerCase()|| p.ids=== words);
if(match)return[match.a,match.b];
for(const a of cards)for(const b of cards){
for(const aLabel of[a.name,String(a.number)])for(const bLabel of[b.name,String(b.number)]){
if(`${aLabel} ${bLabel}`.toLowerCase()=== words.toLowerCase())return[a,b];
}
}
return null;
}
function tradeCount(username,number){
const counts= revealedCountsByUser[tradeUserKey(username)]|| {};
return Number(counts[number])|| 0;
}
function tradeBusy(key){
for(const offer of tradeOffers.values()){
if(offer.fromKey=== key|| offer.toKey=== key)return true;
}
return false;
}
function tradeEscape(text){
return String(text).replace(/[&<>"']/g,ch=> ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function tradeDisplay(title,offer,subtitle){
if(!title.startsWith('ÉCHANGE RÉUSSI'))return;
if(raid.phase!== 'idle'|| currentJobType!== 'trade'){
aubQueueScene('trade',5600,()=> tradeDisplay(title,offer,subtitle));
return;
}
let el= document.getElementById('auberge-trade');
if(!el){
el= document.createElement('div');
el.id= 'auberge-trade';
document.body.appendChild(el);
}
if(tradeOverlayTimer)clearTimeout(tradeOverlayTimer);
const left= offer.evoLeft||getCardByNumber(offer.give);
const right= offer.evoRight||getCardByNumber(offer.want);
if(!left|| !right)return;
el.classList.remove('visible');
void el.offsetWidth;
el.innerHTML= `<div class="auberge-trade-sparkles" aria-hidden="true">✦ ✧ ✦</div>
    <div class="auberge-trade-title">${tradeEscape(title)}</div>
    <div class="auberge-trade-cards">
      <div class="auberge-trade-side auberge-trade-left"><img src="${tradeEscape(left.image)}" alt=""><div class="auberge-trade-name">${tradeEscape(offer.fromName)}</div><div class="auberge-trade-cardname">${tradeEscape(left.name)} · #${left.number}</div></div>
      <div class="auberge-trade-seal" aria-hidden="true">⇄</div>
      <div class="auberge-trade-side auberge-trade-right"><img src="${tradeEscape(right.image)}" alt=""><div class="auberge-trade-name">${tradeEscape(offer.toName)}</div><div class="auberge-trade-cardname">${tradeEscape(right.name)} · #${right.number}</div></div>
    </div><div class="auberge-trade-subtitle">${tradeEscape(subtitle)}</div>`;
el.classList.add('visible');
tradeOverlayTimer= setTimeout(()=> {el.classList.remove('visible');},5000);
}
let tradeFeedbackTimer= null;
function tradeFeedback(message,kind= 'error'){
console.warn('[TRADE]',message);
let el= document.getElementById('auberge-trade-feedback');
if(!el){
el= document.createElement('div');
el.id= 'auberge-trade-feedback';
Object.assign(el.style,{
position:'fixed',left:'50%',top:'13%',transform:'translateX(-50%)',
zIndex:'999999',maxWidth:'min(560px,92vw)',boxSizing:'border-box',
padding:'12px 20px',border:'2px solid #d5a75c',borderRadius:'14px',
background:'linear-gradient(135deg,#102d55,#08172c)',
color:'#ffe5ad',font:'bold 17px Georgia,serif',textAlign:'center',
textShadow:'0 2px 4px #000',boxShadow:'0 6px 24px #000a',
pointerEvents:'none',display:'none'
});
document.body.appendChild(el);
}
el.textContent= (kind=== 'info'? '⚔ ':'⚠ ')+message;
el.style.display= 'block';
clearTimeout(tradeFeedbackTimer);
tradeFeedbackTimer= setTimeout(()=> {el.style.display= 'none';},kind=== 'info'? 8000:5000);
}
async function handleTradeOffer(fromName,input){
if(!storeLoaded){tradeFeedback('Échange impossible : collections en cours de chargement.');return;}
if(tradeCommitInProgress){tradeFeedback('Un échange est en cours de validation. Réessaie.');return;}
const match= String(input).trim().match(/^@?([a-zA-Z0-9_]+)\s+(.+)$/);
if(!match){tradeFeedback('Format : !échange @Pseudo 18 3');return;}
const toName= match[1];
const fromKey= tradeUserKey(fromName);
const toKey= tradeUserKey(toName);
if(!fromKey|| !toKey){tradeFeedback('Pseudo Twitch invalide.');return;}
if(!(await cosmicTradeAllowed(fromKey,toKey))){tradeFeedback("Échange : délai de 1 minute");return;}
if(fromKey=== toKey){tradeFeedback('Impossible d’échanger avec soi-même.');return;}
if(tradeBusy(fromKey)|| tradeBusy(toKey)){tradeFeedback('Un des deux joueurs a déjà un échange en attente.');return;}
const pair= parseTradeCards(match[2].trim());
if(!pair){tradeFeedback('Cartes inconnues. Format : !échange @Pseudo 18 3');return;}
if(pair[0].number=== pair[1].number){tradeFeedback('Choisis deux cartes différentes.');return;}
const[give,want]= pair;
if(tradeCount(fromKey,give.number)< 1){
tradeFeedback('@'+fromName+' ne possède pas la carte #'+give.number+'.');return;
}
if(tradeCount(toKey,want.number)< 1){
tradeFeedback('@'+toName+' ne possède pas la carte #'+want.number+'.');return;
}
const offer= {fromName,toName,fromKey,toKey,give:give.number,want:want.number,
expires:Date.now()+tradeLifetimeMs};
tradeOffers.set(toKey,offer);
setTimeout(()=> {
if(tradeOffers.get(toKey)=== offer){
tradeOffers.delete(toKey);
tradeFeedback('Échange expiré entre @'+fromName+' et @'+toName+'.');
}
},tradeLifetimeMs);
tradeFeedback('@'+toName+' : @'+fromName+' propose #'+give.number+
' contre #'+want.number+'. Tape !échangeOK ou !échangePASOK sous 60 s.','info');
console.log('[TRADE] Offre créée',offer);
}
function aubergeTradeStore(){
const api= (typeof SE_API!== 'undefined'&& SE_API&& SE_API.store)
? SE_API
:(typeof window!== 'undefined'&& window.SE_API&& window.SE_API.store? window.SE_API:null);
return api&& api.store&& typeof api.store.set=== 'function'&& typeof api.store.get=== 'function'
? api.store:null;
}
async function handleTradeResponse(toName,accepted){
const key= tradeUserKey(toName);
const offer= tradeOffers.get(key);
if(!offer){tradeFeedback('Aucun échange en attente pour @'+toName+'.');return;}
if(tradeCommitInProgress){tradeFeedback('Un échange est déjà en cours de validation.');return;}
if(Date.now()> offer.expires){
tradeOffers.delete(key);
tradeFeedback('Échange expiré. Il faut refaire !échange.');return;
}
if(!accepted){
tradeOffers.delete(key);
tradeFeedback('@'+toName+' a refusé l’échange.');return;
}
if(!storeLoaded){
tradeFeedback('Échange en attente : collections non chargées. Réessaie !échangeOK avant expiration.');return;
}
if(tradeCount(offer.fromKey,offer.give)< 1|| tradeCount(offer.toKey,offer.want)< 1){
tradeOffers.delete(key);
tradeFeedback('Échange annulé : une carte n’est plus disponible.');return;
}
let tradeStore= aubergeTradeStore();
if(!tradeStore){
for(let attempt= 0;attempt< 8&& Date.now()< offer.expires;attempt++){
await new Promise(resolve=> setTimeout(resolve,500));
tradeStore= aubergeTradeStore();
if(tradeStore)break;
}
}
if(!tradeStore){
console.warn('[TRADE] Stockage inaccessible : proposition conservée jusqu’à expiration.');
tradeFeedback('Sauvegarde StreamElements indisponible : aucun transfert. Réessaie !échangeOK avant expiration.');
return;
}
if(tradeOffers.get(key)!== offer|| Date.now()> offer.expires){
tradeFeedback('Échange expiré pendant la vérification. Recommence !échange.');return;
}
if(!(await cosmicTradeAllowed(offer.fromKey,offer.toKey))){tradeFeedback("Échange : délai de 1 minute");return;}
if(tradeCommitInProgress|| tradeOffers.get(key)!==offer)return;
if(cardDrawing||cardQueue.length||aubRepairRunning||raid.phase!=='idle'){tradeFeedback("Échange : attends la fin de l’activité puis réessaie !échangeOK");return;}
await aubMutationQueue;
if(cardDrawing||tradeCommitInProgress||aubRepairRunning||tradeOffers.get(key)!==offer||Date.now()>offer.expires||raid.phase!=='idle')return;
// Revalidate after waiting for earlier collection mutations.
if(![tradeCount(offer.fromKey,offer.give),tradeCount(offer.toKey,offer.want)].every(n=>Number.isSafeInteger(n)&&n>=1)){
tradeOffers.delete(key);tradeFeedback('Échange annulé : une carte n’est plus disponible ou sa quantité est invalide.');return;
}
tradeCommitInProgress= true;
const oldCounts= JSON.parse(JSON.stringify(revealedCountsByUser));
const oldUnique= JSON.parse(JSON.stringify(revealedCardsByUser));
try{
tradeOffers.delete(key);
for(const k of[offer.fromKey,offer.toKey]){
if(!revealedCountsByUser[k]|| typeof revealedCountsByUser[k]!== 'object')revealedCountsByUser[k]= {};
if(!Array.isArray(revealedCardsByUser[k]))revealedCardsByUser[k]= [];
}
revealedCountsByUser[offer.fromKey][offer.give]-= 1;
revealedCountsByUser[offer.toKey][offer.want]-= 1;
if(revealedCountsByUser[offer.fromKey][offer.give]=== 0)delete revealedCountsByUser[offer.fromKey][offer.give];
if(revealedCountsByUser[offer.toKey][offer.want]=== 0)delete revealedCountsByUser[offer.toKey][offer.want];
revealedCountsByUser[offer.fromKey][offer.want]= tradeCount(offer.fromKey,offer.want)+1;
revealedCountsByUser[offer.toKey][offer.give]= tradeCount(offer.toKey,offer.give)+1;
for(const k of[offer.fromKey,offer.toKey]){
revealedCardsByUser[k]= [...new Set([...revealedCardsByUser[k],offer.give,offer.want])]
.filter(n=> tradeCount(k,n)> 0);
}
await tradeStore.set('revealedCountsByUser',revealedCountsByUser);
await tradeStore.set('revealedCardsByUser',revealedCardsByUser);
try{await cosmicTradeCommit(offer);}catch(e){console.error("[COSMIC] Échange effectué, compteur non sauvegardé",e);}
console.log('[TRADE] Échange confirmé',offer);
tradeDisplay('ÉCHANGE RÉUSSI !',offer,'Les deux collections ont été mises à jour');
}catch(error){
revealedCountsByUser= oldCounts;
revealedCardsByUser= oldUnique;
try{
await tradeStore.set('revealedCountsByUser',oldCounts);
await tradeStore.set('revealedCardsByUser',oldUnique);
}catch(restoreError){console.error('[TRADE] Restauration impossible',restoreError);}
console.error('[TRADE] Échec de sauvegarde',error);
tradeFeedback('Échange échoué : sauvegarde impossible. Vérifie les collections.');
}finally{
tradeCommitInProgress= false;
}
}
function showTradeVisualTest(kind){
if(raid.phase!=='idle'|| cardDrawing|| isBattleQueuedOrActive()){
console.log('[TRADE TEST] Attendre la fin de l’animation en cours.');
return;
}
const cards= tradeCardList();
if(cards.length< 2){
console.warn('[TRADE TEST] Configurez au moins deux cartes dans Fields.');
return;
}
const give= cards.find(c=> String(c.name).toLowerCase()=== 'kaze')|| cards[0];
const want= cards.find(c=> String(c.name).toLowerCase()=== 'mortimerre'&& c.number!== give.number)
|| cards.find(c=> c.number!== give.number);
if(!want)return;
const offer= {
fromName:'Tormod (TEST)',toName:'Mrmorse (TEST)',
give:give.number,want:want.number
};
if(kind=== 'proposal'){
console.log('[TRADE TEST] Proposition : volontairement invisible sur OBS.');
}else if(kind=== 'accepted'){
tradeDisplay('ÉCHANGE RÉUSSI !',offer,'Simulation uniquement • collections inchangées');
}else if(kind=== 'expired'){
console.log('[TRADE TEST] Expiration : volontairement invisible sur OBS.');
}
console.log('[TRADE TEST] Simulation visuelle seulement :',kind);
}
const AUB_EXTRA_KEY= 'aubergeExtraWeeklyV1';
const AUB_EXTRA_PERIOD= 3* 24* 60* 60* 1000;
const AUB_FULL_ART_IDS= new Set([19,20,21,24,30,34,39,40,41,43,49,50,56,57,87,88,89,90,92,93,112,117,119,131,161,162]);
let aubExtraCooldowns= {};
let aubExtraLoaded= false;
let aubExtraLoading= null;
let aubExtraSaveChain= Promise.resolve();
const aubExtraPending= new Set();
let aubExtraNoticeTimer= null;
let aubExtraDiagnosticPrinted= false;
function aubExtraApi(){
if(typeof SE_API!== 'undefined'&& SE_API&& SE_API.store)return SE_API;
if(typeof window!== 'undefined'&& window.SE_API&& window.SE_API.store)return window.SE_API;
return null;
}
function aubExtraDiagnostic(){
if(aubExtraDiagnosticPrinted)return;
aubExtraDiagnosticPrinted= true;
const api= aubExtraApi();
console.warn('[EXTRA DIAGNOSTIC V3]',{
globalSE_API:typeof SE_API,
windowSE_API:typeof window!== 'undefined'? typeof SE_API:'window absent',
store:!!api?.store,
get:typeof api?.store?.get,
set:typeof api?.store?.set,
storeLoaded,
isEditorMode
});
}
function aubExtraCards(){
const count= Math.min(Number(fieldData.totalCards)|| 7,AUB_CARD_CAPACITY);
return Array.from({length:count},(_,i)=>i+1).map(number=>({
number,
name:String(fieldData[`card${number}Name`]|| '').trim(),
image:fieldData[`card${number}Image`]|| '',
probability:Math.max(0,Number(fieldData[`card${number}Percentage`])|| 0),
stars:Number(fieldData[`card${number}Stars`])|| 1
})).filter(c=>c.name&& c.image&& c.probability>0&& c.number!==117&& c.number!==157);
}
function aubExtraPickThree(cards,random=Math.random){
const available= cards.slice();
const picked= [];
for(let n=0;n<3;n++){
const total=available.reduce((s,c)=>s+c.probability,0);
if(total<=0)throw new Error('Pas assez de cartes actives pour !extra');
let r=random()*total,index=available.length-1;
for(let i=0;i<available.length;i++){r-=available[i].probability;if(r<=0){index=i;break;}}
picked.push(available.splice(index,1)[0]);
}
return picked;
}
function aubExtraIsMissingKey(err){
const code=String(err?.code|| err?.status|| '').toLowerCase();
const msg=String(err?.message|| err|| '').toLowerCase();
return code==='404'|| code==='not_found'|| code==='notfound'||
/(?:key|item|entry|resource|data).{0,35}(?:not found|does not exist|missing|introuvable)/.test(msg)||
/(?:not found|does not exist|missing|introuvable).{0,35}(?:key|item|entry|resource|data)/.test(msg);
}
async function aubExtraLoad(){
if(aubExtraLoading)return aubExtraLoading;
aubExtraLoading=(async()=>{
for(let i=0;i<15&& !storeLoaded;i++)await new Promise(r=>setTimeout(r,400));
for(let i=0;i<8;i++){
try{
const extraApi= aubExtraApi();
if(typeof extraApi?.store?.get!== 'function'|| typeof extraApi?.store?.set!== 'function'){aubExtraDiagnostic();throw Error('Stockage indisponible (voir EXTRA DIAGNOSTIC V3)');}
let saved;
try{
saved=await aubExtraApi().store.get(AUB_EXTRA_KEY);
}catch(readErr){
if(!aubExtraIsMissingKey(readErr))throw readErr;
console.info('[EXTRA] Premiere utilisation : creation de la cle hebdomadaire');
try{saved=await aubExtraApi().store.get(AUB_EXTRA_KEY);}
catch(secondErr){
if(!aubExtraIsMissingKey(secondErr))throw secondErr;
await aubExtraApi().store.set(AUB_EXTRA_KEY,{});
saved=await aubExtraApi().store.get(AUB_EXTRA_KEY);
}
}
if(saved==null){
await aubExtraApi().store.set(AUB_EXTRA_KEY,{});
saved=await aubExtraApi().store.get(AUB_EXTRA_KEY);
}
if(!saved|| typeof saved!=='object'|| Array.isArray(saved))
throw Error('Format ou confirmation du stockage EXTRA invalide');
aubExtraCooldowns=saved;
aubExtraLoaded=true;
console.info('[EXTRA] Delais hebdomadaires charges');
return;
}catch(err){
console.warn('[EXTRA] stockage non pret, tentative '+(i+1)+'/8',err);
await new Promise(r=>setTimeout(r,Math.min(1000*(i+1),4000)));
}
}
aubExtraDiagnostic();
console.error('[EXTRA] Echec stockage hebdomadaire. !extra bloque pour proteger les collections.');
})();
return aubExtraLoading;
}
function aubExtraNotice(message){
const el=document.getElementById('aub-extra-notice');
if(!el)return;
if(raid.phase!=='idle'|| cardDrawing|| battleState.active|| battleState.animationInProgress)return;
if(aubExtraNoticeTimer)clearTimeout(aubExtraNoticeTimer);
el.textContent=message;
el.classList.add('aub-visible');
aubExtraNoticeTimer=setTimeout(()=>el.classList.remove('aub-visible'),1900);
}
function aubExtraRemaining(ms){
const h=Math.ceil(ms/3600000),d=Math.floor(h/24),hours=h%24;
return d? `${d}j ${hours}h`:`${Math.max(1,h)}h`;
}
function aubExtraEscape(value){
return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function aubExtraRevealFullArt(card,username){
const el=document.getElementById('aub-fullart-overlay');
if(!el|| !card?.image)return;
el.innerHTML=`<div class="aub-fa-light"></div><div class="aub-fa-content"><div class="aub-fa-heading">✦ FULL ART ✦</div><img src="${aubExtraEscape(card.image)}" alt=""/><div class="aub-royal-seal"><span class="aub-seal-name">${aubExtraEscape(username)}</span></div></div>`;
if(!document.getElementById('aub-fa-single-seal-style')){
const style= document.createElement('style');
style.id= 'aub-fa-single-seal-style';
style.textContent= 'body.aub-fa-single-seal .card-wrapper .user-text, body.aub-fa-single-seal #aub-extra-overlay .aub-royal-seal { visibility:hidden !important; opacity:0 !important; }';
document.head.appendChild(style);
}
document.body.classList.add('aub-fa-single-seal');
clearTimeout(el._aubSingleSealTimer);
el.classList.remove('aub-fa-on');void el.offsetWidth;el.classList.add('aub-fa-on');
el._aubSingleSealTimer= setTimeout(()=>{
el.classList.remove('aub-fa-on');
document.body.classList.remove('aub-fa-single-seal');
},6300);
}
function aubExtraTimeline(cards){
let t=2100;
const reveal=[];
for(const card of cards){reveal.push(t);t+=AUB_FULL_ART_IDS.has(card.number)?6900:2500;}
return{reveal,duration:t+4300};
}
async function aubExtraCommit(username,cards){
const key=username.toLowerCase();
if(!storeLoaded|| !aubExtraLoaded)throw Error('Stockage non chargé');
const oldCards=JSON.parse(JSON.stringify(revealedCardsByUser));
const oldCounts=JSON.parse(JSON.stringify(revealedCountsByUser));
const oldExtras=JSON.parse(JSON.stringify(aubExtraCooldowns));
const timestamp=Date.now();
if(timestamp-Number(aubExtraCooldowns[key]||0)<AUB_EXTRA_PERIOD)throw Error('EXTRA déjà utilisé');
if(!Array.isArray(revealedCardsByUser[key]))revealedCardsByUser[key]=[];
if(!revealedCountsByUser[key]|| typeof revealedCountsByUser[key]!=='object')revealedCountsByUser[key]={};
for(const card of cards){
if(card.number===86&& cosmicOwn(key,86))throw Error("Anomalie déjà possédée");
if([95,96,97].includes(card.number)?!dimAvailable(key,card.number):(card.number!==86&& cosmicProtected(card.number)&& !cosmicDrawable(card.number,key)))throw Error("Territoire déjà possédé");
}
for(const card of cards){
if(!revealedCardsByUser[key].includes(card.number))revealedCardsByUser[key].push(card.number);
revealedCountsByUser[key][card.number]=(Number(revealedCountsByUser[key][card.number])||0)+1;
}
const gifts=cards.some(c=>c.number===86)?singularGrant(key,revealedCountsByUser,revealedCardsByUser):[];
aubExtraCooldowns[key]=timestamp;
try{
await aubExtraApi().store.set('revealedCountsByUser',revealedCountsByUser);
await aubExtraApi().store.set('revealedCardsByUser',revealedCardsByUser);
await aubExtraApi().store.set(AUB_EXTRA_KEY,aubExtraCooldowns);
cosmicEvent(username,"check");
return gifts;
}catch(err){
console.error('[EXTRA] sauvegarde partielle, tentative restauration',err);
revealedCardsByUser=oldCards;revealedCountsByUser=oldCounts;aubExtraCooldowns=oldExtras;
try{
await aubExtraApi().store.set('revealedCountsByUser',oldCounts);
await aubExtraApi().store.set('revealedCardsByUser',oldCards);
await aubExtraApi().store.set(AUB_EXTRA_KEY,oldExtras);
}catch(rollbackErr){console.error('[EXTRA] restauration incomplète : intervention requise',rollbackErr);}
throw err;
}
}
async function aubExtraShow(username,cards,timeline){
const el=document.getElementById('aub-extra-overlay');
if(!el)return;
el.innerHTML=`<div class="aub-extra-title">✦ EXTRA DE ${aubExtraEscape(username)} ✦</div><div class="aub-royal-seal"><span class="aub-seal-name">${aubExtraEscape(username)}</span></div><div class="aub-extra-cards">${cards.map((card,i)=>`<div class="aub-extra-slot" id="aub-extra-slot-${i}"><div class="aub-extra-back">✦<span>L'AUBERGE</span></div><img src="${aubExtraEscape(card.image)}" alt=""/><div class="aub-extra-cardname">${aubExtraEscape(card.name)}</div></div>`).join('')}</div>`;
el.classList.add('aub-extra-on');
timeline.reveal.forEach((ms,i)=>setTimeout(()=>{
const slot=document.getElementById(`aub-extra-slot-${i}`);
if(slot)slot.classList.add('aub-revealed');
if(AUB_FULL_ART_IDS.has(cards[i].number))aubExtraRevealFullArt(cards[i],username);
},ms));
setTimeout(()=>{el.classList.remove('aub-extra-on');el.replaceChildren();},timeline.duration-350);
}
function aubExtraTest(username){
if(String(username|| '').trim().toLowerCase()!== 'latrentaine31')return;
const pool= aubExtraCards();
if(pool.length< 3){aubExtraNotice('TEST EXTRA · cartes indisponibles');return;}
let cards;
try{cards= aubExtraPickThree(pool);}
catch(err){console.error('[TEST EXTRA] tirage impossible',err);return;}
const timeline= aubExtraTimeline(cards);
cardQueue.push({
type:'extra-test',
duration:timeline.duration+500,
fn:()=> {
console.info('[TEST EXTRA] animation seule : aucune collection ou limite modifiee');
aubExtraShow(username,cards,timeline);
}
});
if(!cardDrawing)processCardQueue();
}
function aubExtraRequest(username,event){
const key=String(username||'').toLowerCase();
if(!hasPermission(event))return;
if(!storeLoaded|| !aubExtraLoaded){aubExtraNotice('EXTRA · chargement…');return;}
if(aubExtraPending.has(key)){aubExtraNotice('EXTRA · déjà en attente');return;}
const remain=AUB_EXTRA_PERIOD-(Date.now()-Number(aubExtraCooldowns[key]||0));
if(remain>0){aubExtraNotice(`@${username} · EXTRA dans ${aubExtraRemaining(remain)}`);return;}
const pool=aubExtraCards().filter(c=>cosmicDrawable(c.number,key));
if(pool.length<3){aubExtraNotice('EXTRA · cartes indisponibles');return;}
let cards;
try{cards=aubExtraPickThree(pool);}catch(err){console.error(err);return;}
const timeline=aubExtraTimeline(cards);
aubExtraPending.add(key);
cardQueue.push({type:'extra',duration:timeline.duration+2500,fn:()=>{
return singularExtra(username,cards,timeline)
.catch(err=>{console.error('[EXTRA] ouverture annulée',err);aubExtraNotice('EXTRA · sauvegarde impossible');})
.finally(()=>setTimeout(()=>aubExtraPending.delete(key),timeline.duration+200));
}});
if(!cardDrawing)processCardQueue();
}
const RAID_TEST_HTML="<div id=\"raid\" class=\"hidden\"><div class=\"raid-head\"><b>⚔ RAID DE L'AUBERGE</b><span id=\"raid-status\"></span></div><div class=\"raid-main\"><section><div id=\"raid-players\"></div></section><aside><div id=\"raid-boss-icon\">❄️</div><img id=\"raid-boss-portrait\" alt=\"Portrait du boss\" style=\"display:none\"><b id=\"raid-boss-name\"></b><div class=\"hp\"><div id=\"raid-hp-fill\"></div></div><small id=\"raid-hp\"></small></aside></div><div id=\"raid-log\"></div><div id=\"raid-footer\"></div></div>\n";
const RAID_BOSSES=[{name:'Symon le Maléfique',hp:5500,min:250,max:450,targets:1,icon:'❄️',imageKey:'raidBossSymonImage'},{name:'Le Roi Café',hp:9000,min:350,max:550,targets:2,icon:'☕',imageKey:'raidBossCafeImage'},{name:'La Reine Bouillotte',hp:13500,min:450,max:700,targets:3,icon:'🔥',imageKey:'raidBossBouillotteImage'},{name:'VOD Pistes Audios',hp:18000,min:550,max:850,targets:3,icon:'📼',imageKey:'raidBossVodImage'},{name:'WC Gangster',hp:21000,min:650,max:950,targets:4,icon:'🚽',imageKey:'raidBossWCImage'},{name:"L'Astrarque",hp:30000,min:750,max:1100,targets:4,icon:'✦',imageKey:'raidBossAstrarqueImage'}];
const astralRaidId=id=>Number(id)>=144&&Number(id)<=155&&Number.isInteger(Number(id));
const astralRaid=()=>raid.boss===RAID_BOSSES[5];
const raidCapacity=b=>b===DIM_BOSS?10:b===RAID_BOSSES[5]?6:5;
const RAID_STATS={1:[180,180,450],2:[270,270,600],3:[400,400,800],4:[580,580,1000],5:[850,850,1250]};
const RAID_SIGNATURE_IDS=new Set([7,8,9,13,16,18,29,35,47,48,58,59,60,62,157,159,160]);
function raidCardStats(id,stars){if(Number(id)===156)return[4000,4000,2500];if(Number(id)===85)return[3000,3000,3500];if(astralRaidId(id)||[91,94,99,100].includes(Number(id)))return[2000,2000,1800];if(String(id).startsWith('absinte:'))return[1900,1900,1700];if(AUB_FULL_ART_IDS.has(Number(id)))return[1800,1800,1600];if(RAID_SIGNATURE_IDS.has(Number(id)))return[850,850,1250];return RAID_STATS[stars]||RAID_STATS[1];}
const RAID_PRESTIGE_LIMITS=[1,2,3,4,5];
function raidPrestige(id){return[85,91,94,99,100,156].includes(Number(id))||String(id).startsWith('absinte:')||AUB_FULL_ART_IDS.has(Number(id));}
function raidCanJoin(players,key,id,difficulty){if(difficulty===5)return Number(id)===85||astralRaidId(id);return(!cosmicProtected(id)||[85,91,94,99,100,117,156,157,158,159,160,161,162].includes(Number(id)))&&(difficulty===-1||!raidPrestige(id)||players.filter(p=>p.key!==key&&raidPrestige(p.cardId)).length<RAID_PRESTIGE_LIMITS[difficulty]);}
function raidBossHealth(boss,players){const i=RAID_BOSSES.indexOf(boss),base=Math.round(boss.hp*(.25+.75*players.length/raidCapacity(boss)));const damage=players.reduce((sum,p)=>sum+raidCardStats(p.cardId,p.stars)[0],0);return Math.max(base,Math.min(Math.ceil(damage*(boss===DIM_BOSS?4.2:[2.8,3,3.2,3.5,3.8,4][i])),Math.ceil(base*2.2)));}
function raidDamage(p,dmg){p.hp=Math.max(0,p.hp-dmg);return p.hp===0;}
function raidLossProtected(p){return!p||!p.key||(cosmicProtected(p.cardId)&&![158,159,160,161,162].includes(Number(p.cardId)))||p.isAbsinte||String(p.cardId).startsWith('absinte:');}
const raidFullArtPending=new Map();
const RAID_MAX_TURNS=6;
const raid={phase:'idle',players:[],boss:null,hp:0,maxHp:0,turn:0,deadline:0,timer:null,token:0,cycle:0,demo:false,lossQueue:Promise.resolve()};
const raidEl=id=>document.getElementById(id);
const raidRnd=(a,b)=>Math.floor(Math.random()*(b-a+1))+a;
function raidShortPV(value){
const n=Number(value)||0,abs=Math.abs(n);
if(abs<1000)return Math.round(n).toLocaleString('fr-FR');
const units=[[1e12,'Bn'],[1e9,'Md'],[1e6,'M'],[1e3,'k']];
const unit=units.find(([limit])=>abs>=limit);
if(!unit)return Math.round(n).toLocaleString('fr-FR');
const scaled=n/unit[0];
return new Intl.NumberFormat('fr-FR',{maximumFractionDigits:scaled<10?1:0}).format(scaled)+' '+unit[1];
}
function raidTeamExpectedDamage(){return raid.players.reduce((sum,p)=>{
const stats=raidCardStats(p.cardId,p.stars);
return sum+(stats[0]+stats[1])/2;
},0);}
const raidSafe=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function raidDraw(message=''){
const root=raidEl('raid');
if(!root)return;
dimInstallLayout();
root.dataset.bossTheme= raid.boss===DIM_BOSS?'galactique':raid.boss?.name=== 'Symon le Maléfique'? 'symon':raid.boss?.name=== 'Le Roi Café'? 'cafe':raid.boss?.name=== 'La Reine Bouillotte'? 'bouillotte':raid.boss?.name=== 'VOD Pistes Audios'? 'vod':raid.boss?.name=== 'WC Gangster'? 'wc':'symon';
aubPowerPosition();
root.classList.toggle('hidden',['idle','rewarding','stopping'].includes(raid.phase));
if(['idle','rewarding','stopping'].includes(raid.phase))return;
raidEl('raid-status').textContent=raid.phase==='signup'
? `Inscriptions ${Math.max(0,Math.ceil((raid.deadline-Date.now())/1000))} s · ${raid.players.length}/${raidCapacity(raid.boss)}`
:raid.phase==='fight'?`Tour ${raid.turn}/${RAID_MAX_TURNS}`:'Terminé';
raidEl('raid-boss-icon').textContent=raid.boss.icon;
const portrait=raidEl('raid-boss-portrait');
const bossImg=String((typeof fieldData!=='undefined'&&fieldData[raid.boss.imageKey])||'').trim();
if(portrait){
portrait.style.display=bossImg?'block':'none';
portrait.src=bossImg;
raidEl('raid-boss-icon').style.display=bossImg?'none':'block';
}
raidEl('raid-boss-name').textContent=raid.boss.name;
raidEl('raid-boss-name').style.setProperty('color',raid.boss.name==='WC Gangster'?'#ffd36a':'',raid.boss.name==='WC Gangster'?'important':'');
raidEl('raid-hp').textContent=`${raidShortPV(raid.hp)} / ${raidShortPV(raid.maxHp)} PV`;
raidEl('raid-hp-fill').style.width=(100*raid.hp/raid.maxHp)+'%';
raidEl('raid-players').innerHTML=raid.players.map((p,i)=>
`<div ${raid.boss===DIM_BOSS?`style="--orbit-x:${50+42*Math.cos(-Math.PI/2+2*Math.PI*i/10)}%;--orbit-y:${50+39*Math.sin(-Math.PI/2+2*Math.PI*i/10)}%"`:""} class="raid-player ${Number(p.cardId)===85?'dim-absolute':''} ${p.hp<=0?'dead':''}">
      <div class="raid-player-art">${p.image?`<img src="${raidSafe(p.image)}" alt="${raidSafe(p.cardName)}">`:'<span class="raid-player-fallback">🎴</span>'}</div>
      <div class="raid-player-identity"><span class="name">${raidSafe(p.name)}</span><small>${raidSafe(p.cardName)}</small><span class="raid-card-pv" aria-label="Points de vie de la carte">♥ ${Math.max(0,Number(p.hp)||0)} / ${Math.max(0,Number(p.maxHp)||0)} PV</span></div>
    </div>`).join('');
if(message)raidEl('raid-log').textContent=message;
if(raid.boss===DIM_BOSS)raidEl('raid-status').textContent+=' · '+(raid.demo?'MODE TEST':dimAttemptLabel);
raidEl('raid-footer').textContent=raid.phase==='signup'
?`${astralRaid()?"!attaquer [144-155 ou 85] · 3 à 6 joueurs":"!attaquer [numéro] ou !attaquer Absinte [1-7] · "+raidCapacity(raid.boss)+" places"} · !bossgo`
:raid.phase==='fight'
?(raid.demo||astralRaid()?'Aucune perte de carte':'Une carte KO perd un exemplaire')
:(raid.demo?'DÉMONSTRATION terminée':'Cartes survivantes conservées');
}
function raidHide(){
const root=raidEl('raid');if(root){root.classList.add('hidden');root.classList.remove('raid-strike');}
}
function raidStop(resume=true){
raidPendingStart=null;raidFullArtPending.clear();clearInterval(raid.timer);raid.timer=null;
if(['done','rewarding','stopping'].includes(raid.phase)){if(raid.phase==='done')raid.phase='rewarding';raidHide();return;}
const wasFight=raid.phase==='fight';raid.token++;raid.players=[];raidHide();
if(wasFight){raid.phase='stopping';raid.lossQueue.catch(e=>console.error('[RAID]',e)).finally(()=>{raid.phase='idle';if(resume&&!cardDrawing)processCardQueue();});}
else{raid.phase='idle';if(resume&&!cardDrawing)processCardQueue();}
}
function raidStart(index=0){if(raid.phase!=='idle')return;if(cardDrawing||raidPowerVisible){if(!raidPendingStart)raidPendingStart=()=>raidStart(index);return;}raidStop(false);raid.token++;raid.cycle=index%RAID_BOSSES.length;raid.boss=index===-1?DIM_BOSS:RAID_BOSSES[raid.cycle];if(index===-1)raid.cycle=dimClassicCycle;raid.players=[];raid.demo=fieldData.aubTestSafeMode===true;raid.turn=0;raid.phase='signup';raid.deadline=Date.now()+(raid.boss===DIM_BOSS?120000:60000);raid.maxHp=raid.boss.hp;raid.hp=raid.maxHp;raidDraw(raid.demo?'SIMULATION — aucune carte perdue ni récompense enregistrée.':astralRaid()?'Astrales originelles et Symon Absolu uniquement. Aucune perte.':'⚠ Une carte éliminée par riposte perd un exemplaire.');const token=raid.token;raid.timer=setInterval(()=>{if(token!==raid.token)return;if(Date.now()>=raid.deadline){clearInterval(raid.timer);raid.timer=null;raidGo();}else raidDraw();},250);}
function raidJoin(user,card){if(raid.phase!=='signup'||!user||!card||(cosmicProtected(card.id)&&![85,91,94,99,100,117,156,157,158,159,160,161,162].includes(Number(card.id))&&!(astralRaid()&&astralRaidId(card.id))))return;const key=user.toLowerCase();if(!raidCanJoin(raid.players,key,card.id,RAID_BOSSES.indexOf(raid.boss))){raidDraw(`${user} : carte non autorisée ou limite de prestige atteinte.`);return;}let p=raid.players.find(x=>x.key===key);if(!p&&raid.players.length>=(raidCapacity(raid.boss)))return;const stars=Math.max(1,Math.min(5,Number(card.stars)||1)),maxHp=raidCardStats(card.id,stars)[2];const entry={key,name:user,cardId:card.id,cardName:card.name,image:card.image||'',stars,maxHp,hp:maxHp,isAbsinte:String(card.id).startsWith('absinte:')};if(p)Object.assign(p,entry);else raid.players.push(entry);raidDraw(`${user} engage ${card.name} (${stars}★).`);}
function raidGo(){if(raid.phase!=='signup')return;clearInterval(raid.timer);raid.timer=null;if(raid.players.length<(astralRaid()?3:1)){raidStop();return;}raid.phase='fight';raid.dimResultId=raid.boss===DIM_BOSS?`${Date.now()}-${raid.token}-${Math.random().toString(36).slice(2)}`:null;const n=raid.players.length;raid.maxHp=raidBossHealth(raid.boss,raid.players);raid.hp=raid.maxHp;raidDraw(`Combat lancé avec ${n} participant(s) !`);const token=raid.token;setTimeout(()=>raidNext(token),2200);}
function raidNext(token){if(token!==raid.token||raid.phase!=='fight')return;raid.turn++;if(raid.boss===DIM_BOSS)dimSound('strike');const alive=raid.players.filter(p=>p.hp>0);if(!alive.length)return raidEnd(false);let dealt=0;for(const p of alive){const[min,max]=raidCardStats(p.cardId,p.stars);dealt+=raidRnd(min,max);}raid.hp=Math.max(0,raid.hp-dealt);raidDraw(`Tour ${raid.turn} : les cartes infligent ${dealt} dégâts !`);const raidRoot=raidEl('raid');if(raidRoot){raidRoot.classList.remove('raid-strike');void raidRoot.offsetWidth;raidRoot.classList.add('raid-strike');setTimeout(()=>{if(raid.token===token)raidRoot.classList.remove('raid-strike');},950);}if(!raid.hp)return raidEnd(true);if(raid.turn>=RAID_MAX_TURNS)return setTimeout(()=>{if(token===raid.token)raidEnd(false);},2200);setTimeout(()=>raidRetaliate(token),2200);}
async function raidApplyLoss(p){
if(raid.demo|| isEditorMode|| raidLossProtected(p))return;
if(!storeLoaded)throw new Error('Stockage des collections non chargé : perte non appliquée');
if(!SE_API?.store?.get|| !SE_API?.store?.set)throw new Error('Stockage inaccessible');
const key=String(p.key).toLowerCase(),id=String(p.cardId);
const counts=await SE_API.store.get('revealedCountsByUser');
if(!counts|| typeof counts!=='object'|| !counts[key]|| Number(counts[key][id])<1){
console.warn('[RAID] Aucune carte à retirer',key,id);return;
}
const cards=await SE_API.store.get('revealedCardsByUser');
if(!cards|| typeof cards!=='object')throw new Error('Collection indisponible');
const updatedCounts=JSON.parse(JSON.stringify(counts));
const updatedCards=JSON.parse(JSON.stringify(cards));
const remaining=Number(updatedCounts[key][id])-1;
if(remaining>0)updatedCounts[key][id]=remaining;
else{
delete updatedCounts[key][id];
if(Array.isArray(updatedCards[key]))updatedCards[key]=updatedCards[key].filter(n=>Number(n)!==Number(id));
}
await SE_API.store.set('revealedCountsByUser',updatedCounts);
try{await SE_API.store.set('revealedCardsByUser',updatedCards);}catch(e){
await SE_API.store.set('revealedCountsByUser',counts).catch(err=>console.error('[RAID] Restauration impossible',err));
throw e;
}
revealedCountsByUser=updatedCounts;revealedCardsByUser=updatedCards;
console.log('[RAID] Exemplaire retiré :',key,id);
}
function raidRetaliate(token){if(token!==raid.token||raid.phase!=='fight')return;if(raid.boss===DIM_BOSS)dimSound('retaliate');const alive=raid.players.filter(p=>p.hp>0);const maxTargets=raid.boss.targets;const count=raidRnd(1,Math.min(maxTargets,alive.length));const pool=[...alive],fallen=[];for(let i=0;i<count;i++){const p=pool.splice(raidRnd(0,pool.length-1),1)[0];const dmg=raidRnd(raid.boss.min,raid.boss.max);if(raidDamage(p,dmg)){fallen.push(p.name);if(!raid.demo)raid.lossQueue=raid.lossQueue.then(()=>raidApplyLoss(p)).catch(e=>{console.error('[RAID] Perte non enregistrée',e);raidDraw('⚠ Perte de carte non sauvegardée : vérifier le stockage StreamElements.');});}}raidDraw(`Riposte sur ${count} carte(s). ${fallen.length?`Éliminées : ${fallen.join(', ')}.`:'Aucune élimination.'}`);if(raid.turn>=RAID_MAX_TURNS||!raid.players.some(p=>p.hp>0))return setTimeout(()=>{if(token===raid.token)raidEnd(false);},2200);setTimeout(()=>raidNext(token),2800);}
async function raidEnd(win){
if(raid.phase!=='fight')return;
raid.phase='done';clearInterval(raid.timer);raid.timer=null;
const token=raid.token,boss=raid.boss,players=raid.players.slice(),demo=raid.demo;
const resultId=raid.dimResultId;
const closing=new Promise(resolve=>setTimeout(()=>{if(raid.token===token){raid.phase='rewarding';raidHide();}resolve();},12000));
try{
raidDraw(win?'🏆 VICTOIRE ! Le boss est vaincu.':'💀 DÉFAITE ! Le boss a résisté.');
if(win&&!demo&&boss!==DIM_BOSS)raid.cycle=(RAID_BOSSES.indexOf(boss)+1)%RAID_BOSSES.length;
await raid.lossQueue.catch(e=>console.error('[RAID] Pertes non sauvegardées',e));
let drops=[];
if(boss===DIM_BOSS&&!demo){drops=await dimRaidResult(win,players,resultId);}
else if(win&&!demo){
for(const p of players)cosmicEvent(p.name,'boss',RAID_BOSSES.indexOf(boss));
drops=await aubRaidDistributeDrops(boss,players);
}
await closing;
if(boss===DIM_BOSS&&!demo){if(win){dimVisual('LE NAUFRAGE SPECTRAL',drops.map(p=>p.name).join(' · ')||'Corsaire vaincu',['vaisseau'],15000);await new Promise(r=>setTimeout(r,15050));}else if(!(await dimRead()).series.length){dimVisual('L’IMPLOSION · tentatives épuisées','Nouvelle convergence nécessaire',[],12000);await new Promise(r=>setTimeout(r,12050));}}else for(const{name,def}of drops){try{await aubAbsinteReveal(name,def,false);}catch(e){console.error('[ABSINTE] Révélation',e);}}
}catch(e){console.error('[RAID] Fin de combat / récompenses',e);}
finally{
await closing;
if(raid.token===token){raidHide();raid.token++;raid.players=[];raidFullArtPending.clear();raid.phase='idle';if(!cardDrawing)processCardQueue();}
}
}
function raidTestTen(){
if(raid.phase!=='idle')return;
if(cardDrawing||raidPowerVisible){if(!raidPendingStart)raidPendingStart=raidTestTen;return;}
raidStart(raid.cycle%RAID_BOSSES.length);
raid.demo=true;
const ids=astralRaid()?[144,145,146,147,148,85]:[1,7,12,24,15];
ids.forEach((id,i)=>{
let c=null;
try{c=getCardByNumber(id);}catch(e){console.warn('[RAID TEST10] carte',id,e);}
if(c)raidJoin('TestViewer'+String(i+1).padStart(2,'0'),{id:c.number||id,name:c.name||('Carte '+id),image:c.image||'',stars:c.stars||1});
});
raidDraw('🧪 DÉMO — aucune collection modifiée. Tape !bossgo pour lancer le combat.');
}
window.addEventListener('onEventReceived',event=>{const d=event.detail||{};if(d.listener!=='message')return;const m=d.event?.data||d.event||{};const user=m.displayName||m.nick||m.name||'';const txt=String(m.text||m.message||'').trim();const cmd=txt.split(/\s+/)[0]?.toLowerCase();const tags=m.tags||{};const badges=tags.badges||m.badges||'';
const badgeText=typeof badges==='string'?badges:JSON.stringify(badges);
const privileged=!!(m.isModerator||m.isBroadcaster||tags.mod===1||tags.mod==='1'||badgeText.includes('broadcaster')||badgeText.includes('moderator')||String(user).toLowerCase()==='latrentaine31');if(['!boss','!bossgo','!bossstop','!bosstest5','!testtop5'].includes(cmd)&&!privileged)return;if(cmd==='!testtop5'){aubQueueScene('ranking',5800,async()=>{await aubergeLoadRanking();await aubergeRankingSaveQueue;try{const saved=await aubFusionApi().store.get(AUBERGE_RANKING_KEY);const same=!!saved&&Object.keys(saved).length===Object.keys(aubergeBattleRanking).length&&Object.keys(aubergeBattleRanking).every(k=>saved[k]?.wins===aubergeBattleRanking[k].wins&&saved[k]?.losses===aubergeBattleRanking[k].losses);aubNotice(same?'TOP5 : stockage vérifié':'TOP5 : stockage non confirmé');}catch(e){aubNotice(aubExtraIsMissingKey(e)&&aubergeRankingLoaded&&!Object.keys(aubergeBattleRanking).length?'TOP5 : aucun combat enregistré':'TOP5 : lecture impossible');}});}else if(cmd==='!bosstest5'){raidTestTen();}else if(cmd==='!boss'){const arg=txt.split(/\s+/)[1];if(arg!==undefined&&!/^[1-6]$/.test(arg))return;raidStart(arg===undefined?raid.cycle:Number(arg)-1);}else if(cmd==='!bossgo')raidGo();else if(cmd==='!bossstop')raidStop();else if(cmd==='!attaquer'&&raid.phase==='signup'){
const parts=txt.split(/\s+/);const requested=String(parts[1]||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
if(requested==='absinte'||requested==='absintes'){if(astralRaid())return;
const selection=String(parts.slice(2).join(' ')||'').trim().toLowerCase();
const key=String(user||'').trim().toLowerCase();
if(!key){raidDraw('Absinte : pseudo Twitch non identifié.');return;}
const token=raid.token;
(async()=>{
try{
const saved=await aubFusionStorage('get',AUB_ABSINTE_KEY);
if(raid.phase!=='signup'||raid.token!==token)return;
const raw=saved&& saved[key];
const owned=Array.isArray(raw)?raw:[];
const available=AUB_ABSINTE_DEFS.filter(def=>owned.includes(def.id));
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const chosen=AUB_ABSINTE_DEFS.find((def,i)=>
selection===String(i+1)||selection===def.id||normalize(selection)===normalize(def.name));
const def=chosen||(!selection&&available.length===1?available[0]:null);
if(!def){
raidDraw(!selection&&available.length>1
?`${user} : tu possèdes plusieurs Absinte. Tape !attaquer Absinte [1-7].`
:`${user} : aucune Absinte disponible ou sélection inconnue.`);
return;
}
if(!owned.includes(def.id)){
raidDraw(`${user} : tu ne possèdes pas ${def.name}.`);return;
}
raidJoin(user,{id:'absinte:'+def.id,name:def.name,image:aubAbsinteImageUrl(def),stars:5});
}catch(err){
console.error('[RAID V3.26] Lecture des Absinte impossible',err);
if(raid.phase==='signup'&&raid.token===token)
raidDraw(`${user} : impossible de vérifier tes Absinte (stockage indisponible).`);
}
})();
return;
}
const id=Number(parts[1]);if(!Number.isInteger(id)||id<1||(id>Number(fieldData.totalCards||58)&&id!==156&&![157,158,159,160,161,162].includes(id)&&!(astralRaid()&&astralRaidId(id))))return;
if(!storeLoaded|| !aubOwnsPlayable(user,id,true)){console.info('[RAID TEST] Carte non possédée ou collection indisponible :',user,id);return;}
if(astralRaid()&&id!==85&&!astralRaidId(id))return;
const card=getCardByNumber(id);
if(card){
const key=user.toLowerCase();
if(AUB_FULL_ART_IDS.has(id)&& raidFullArtPending.get(key)!==id){
raidFullArtPending.set(key,id);
raidDraw(`⚠ ${user} : Full Art à risque ! Retape !attaquer ${id} pour confirmer.`);
return;
}
raidFullArtPending.delete(key);
raidJoin(user,{id:card.number,name:card.name,image:card.image,stars:card.stars});
}}});
window.addEventListener('onWidgetLoad',()=>{
if(!document.getElementById('raid')){
const wrapper=document.createElement('div');
wrapper.innerHTML=RAID_TEST_HTML;
document.body.appendChild(wrapper.firstElementChild);
}
raidDraw();
});
const AUB_TEST_SAFE=()=>fieldData.aubTestSafeMode===true||fieldData.aubTestSafeMode==='true';
const AUB_ABSINTE_KEY='aubergeAbsintesV1';
const AUB_ABSINTE_DEFS=[
{id:'auberge',name:"L'Auberge",field:'aubAbsinte1Image'},
{id:'absinte2',name:'Grand Theft Auberge',field:'aubAbsinte2Image'},
{id:'absinte3',name:'Infini Rawend',field:'aubAbsinte3Image'},
{id:'bromance',name:'Bromance',field:'aubAbsinte4Image'},
{id:'darkoutos',name:'Darkoutos Le Saron',field:'aubAbsinte5Image'},
{id:'vaisseau',name:'Le Vaisseau',field:'aubAbsinte6Image'},{id:'terresenglouties',name:'Terres Englouties',field:'aubAbsinte7Image'}
];
const AUB_FUSION_CLASSIC=new Set([6,11,15,17,28,44,46,51,61,73,111,114]);
const AUB_FUSION_SIGNATURE=new Set([7,8,9,13,16,18,29,35,47,48,58,59,60,62]);
const AUB_FUSION_WEIGHTS={1:[[2,70],[3,20],[4,8],[5,1.8],[6,.2]],2:[[3,70],[4,24],[5,5],[6,1]],3:[[4,75],[5,20],[6,5]],4:[[5,85],[6,15]],5:[[6,100]],6:[[6,100]]};
let aubMutationQueue=Promise.resolve();
const aubClone=v=>JSON.parse(JSON.stringify(v));
function aubTier(card){
if(!card)return 0;
const id=Number(card.number);
if([91,94].includes(id)||AUB_FULL_ART_IDS.has(id))return 6;
if([157,159,160].includes(id)||AUB_FUSION_SIGNATURE.has(id))return 5;
if(AUB_FUSION_CLASSIC.has(id))return 4;
return Math.max(1,Math.min(3,Number(card.stars)||1));
}
function aubAllCards(){const out=[];for(let id=1;id<=Math.min(AUB_CARD_CAPACITY,Number(fieldData.totalCards)||57);id++){const c=getCardByNumber(id);if(c)out.push(c);}return out;}
function aubNotice(message){
if(raid.phase!=='idle'){aubQueueScene('notice',5800,()=>aubNotice(message));return;}
let el=document.getElementById('aub-fusion-notice');
if(!el){el=document.createElement('div');el.id='aub-fusion-notice';document.body.appendChild(el);}
el.textContent=message;el.classList.add('visible');
clearTimeout(el._timer);el._timer=setTimeout(()=>el.classList.remove('visible'),5500);
}
function aubFusionVisual(username,source,reward,isTest,cost=3){
let root=document.getElementById('aub-fusion-scene');
if(!root){root=document.createElement('div');root.id='aub-fusion-scene';document.body.appendChild(root);}
const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cardHtml=(card,cls)=>`<div class="fusion-card ${cls}">${card.image?`<img src="${safe(card.image)}" alt="">`:'<div style="font-size:110px">🎴</div>'}<span>${safe(card.name)}</span></div>`;
root.innerHTML=`<div class="fusion-panel"><div class="fusion-title">✦ RITUEL DE L'AUBERGE ✦</div><div class="fusion-cards">${cardHtml(source,'source')}<div class="fusion-spark"></div>${cardHtml(reward,'reward')}</div><div class="aub-royal-seal"><span class="aub-seal-label">FUSION RÉALISÉE PAR</span><span class="aub-seal-name">${safe(username)}</span></div><div class="fusion-foot">${cost===3?"3 doublons sacrifiés · 1 nouvelle carte découverte":"7 cartes sacrifiées · 1 carte choisie"}</div>${isTest?'<div class="fusion-test">MODE TEST — aucune collection modifiée</div>':''}</div>`;
root.classList.remove('visible');void root.offsetWidth;root.classList.add('visible');
clearTimeout(root._timer);root._timer=setTimeout(()=>{root.classList.remove('visible');if(AUB_FULL_ART_IDS.has(reward.number))aubExtraRevealFullArt(reward,username);},7500);
}
function aubWeightedChoice(options){const total=options.reduce((s,o)=>s+o.weight,0);let n=Math.random()*total;for(const o of options){n-=o.weight;if(n<0)return o;}return options[options.length-1];}
function aubFusionPlan(key,id,counts){
const source=getCardByNumber(id);
if(cosmicProtected(id))return{error:"Carte de progression non sacrifiable"};
if(!source)return{error:'Numéro de carte inconnu'};
const owned=Number(counts[key]?.[id]||0);
if(owned<4)return{error:'Il faut au moins 4 exemplaires (3 sacrifiés, 1 conservé)'};
const tier=aubTier(source),pool=aubAllCards().filter(c=>c.number!==117&&!cosmicProtected(c.number));
const options=AUB_FUSION_WEIGHTS[tier].map(([t,weight])=>({tier:t,weight,cards:pool.filter(c=>aubTier(c)===t)}));
if(options.some(o=>!o.cards.length))return{error:'Une rareté de récompense est indisponible : fusion annulée'};
const selected=aubWeightedChoice(options);
const missing=selected.cards.filter(c=>Number(counts[key]?.[c.number]||0)<1);
const candidates=missing.length?missing:selected.cards;
const reward=candidates[Math.floor(Math.random()*candidates.length)];
return{source,reward};
}
const AUB_FUSION_COOLDOWN_MS= 2* 60* 1000;
const AUB_FUSION_COOLDOWN_KEY= 'aubergeFusionCooldownV1';
function aubFusionWait(ms){
const sec=Math.ceil(ms/1000),min=Math.floor(sec/60),rem=sec%60;
return min+' min '+String(rem).padStart(2,'0')+' s';
}
function aubFusionApi(){
const api=typeof aubExtraApi==='function'?aubExtraApi():
(typeof SE_API!=='undefined'?SE_API:(typeof window!=='undefined'?SE_API:null));
if(!api|| !api.store|| typeof api.store.get!=='function'|| typeof api.store.set!=='function')
throw Error('API StreamElements indisponible');
return api;
}
function aubFusionObject(value,label){
if(value===null|| value===undefined|| typeof value!=='object'|| Array.isArray(value))
throw Error(label+' absent ou invalide');
return value;
}
async function aubFusionStorage(op,key,value){
const api=aubFusionApi();let lastError;
for(let attempt=1;attempt<=3;attempt++){
try{return op==='get'?await api.store.get(key):await api.store.set(key,value);}
catch(err){lastError=err;console.warn('[FUSION V3.19]',op,key,'tentative',attempt,err);
if(attempt<3)await new Promise(resolve=>setTimeout(resolve,350*attempt));}
}
throw Error('Échec '+(op==='get'?'lecture':'écriture')+' '+key+': '+String(lastError?.message||lastError));
}
function aubChosenPlan(key,id,target,counts){
 const source=getCardByNumber(id),reward=getCardByNumber(target);
 const eligible=c=>c&&!cosmicProtected(c.number)&&[1,2,3,4,6].includes(aubTier(c))&&Number(fieldData[`card${c.number}Percentage`])>0;
 if(!eligible(source)||!eligible(reward)||({1:2,2:3,3:4,4:6})[aubTier(source)]!==aubTier(reward))return {error:'Cartes ordinaires de raretés successives requises'};
 const n=counts[key]?.[id];if(!Number.isSafeInteger(n)||n<7)return {error:'7 exemplaires identiques requis'};
 return {source,reward};
}
async function aubFusionRequest(username,id,target=null){
const chosen=target!==null,cost=chosen?7:3;
const makePlan=(key,id,counts)=>chosen?aubChosenPlan(key,id,target,counts):aubFusionPlan(key,id,counts);
if(chosen&&(!/^[a-z0-9_]{1,25}$/i.test(username)||!cosmicReal(username)||!Number.isInteger(target)||target<1||target>AUB_CARD_CAPACITY))return;
const key=String(username||'').trim().toLowerCase();
if(!key||!Number.isInteger(id)||id<1||id>AUB_CARD_CAPACITY){aubNotice('Utilisation : !fusion numéro');return;}
if(raid.phase==='signup'||raid.phase==='fight'||battleState.active){aubNotice('Fusion indisponible pendant un combat');return;}
if(!storeLoaded){aubNotice('Collection en cours de chargement');return;}
if(AUB_TEST_SAFE()){
const plan=makePlan(key,id,revealedCountsByUser);
if(plan.error)aubNotice(`FUSION TEST · ${plan.error}`);else aubQueueScene('fusion-test',AUB_FULL_ART_IDS.has(plan.reward.number)?15000:8000,()=>aubFusionVisual(username,plan.source,plan.reward,true));
return;
}
aubMutationQueue=aubMutationQueue.catch(()=>{}).then(async()=>{
if(chosen){if(!cosmicReal(username)||battleState.active||raid.phase!=='idle'||tradeCommitInProgress||tradeOffers.size)throw Error('Widget au repos requis');await dimAssertStoredCollections(revealedCountsByUser,revealedCardsByUser);}
const counts=aubFusionObject(await aubFusionStorage('get','revealedCountsByUser'),'Quantités de collection');
const cards=aubFusionObject(await aubFusionStorage('get','revealedCardsByUser'),'Liste de collection');
const rawCooldowns=await aubFusionStorage('get',AUB_FUSION_COOLDOWN_KEY);
const cooldowns=rawCooldowns==null?{}:aubFusionObject(rawCooldowns,'Délais de fusion');
const remaining=Number(cooldowns[key]||0)-Date.now();
if(remaining>0){aubNotice(`${username} · Prochaine fusion dans ${aubFusionWait(remaining)}`);return;}
const plan=makePlan(key,id,counts);
if(plan.error){aubNotice(`FUSION · ${plan.error}`);return;}
const nextCounts=aubClone(counts),nextCards=aubClone(cards);
if(!nextCounts[key]|| typeof nextCounts[key]!=='object')throw Error('Collection du joueur introuvable');
nextCounts[key][id]=Number(nextCounts[key][id]||0)-cost;
if(chosen&&nextCounts[key][id]===0)dimRemove(nextCounts,nextCards,key,id);
nextCounts[key][plan.reward.number]=Number(nextCounts[key][plan.reward.number]||0)+1;
if(!Array.isArray(nextCards[key]))nextCards[key]=[];
if(!nextCards[key].some(n=>Number(n)===plan.reward.number))nextCards[key].push(plan.reward.number);
const nextCooldowns={...cooldowns,[key]:Date.now()+AUB_FUSION_COOLDOWN_MS};
const oldLivreState=await dimRead(),nextLivreState=aubClone(oldLivreState),lp=livrePlayer(nextLivreState,key);
let livreFusionChanged=false;
if(!chosen&&lp.transmutation){const pool=livrePool(nextCounts,nextCards,key,'epic');if(pool.length){const original=plan.reward.number;plan.reward=pool[Math.floor(Math.random()*pool.length)];nextCounts[key][original]--;if(!nextCounts[key][original])dimRemove(nextCounts,nextCards,key,original);dimGrant(nextCounts,nextCards,key,plan.reward.number);delete lp.transmutation;livreFusionChanged=true;}}
if(chosen){
 const writes=[['revealedCountsByUser',nextCounts,counts],['revealedCardsByUser',nextCards,cards],[AUB_FUSION_COOLDOWN_KEY,nextCooldowns,cooldowns]];
 const attempted=[];
 try{for(const entry of writes){attempted.push(entry);await aubFusionStorage('set',entry[0],entry[1]);}await dimVerifyCollections3427(nextCounts,nextCards);if(!aubRepairEqual(await aubFusionStorage('get',AUB_FUSION_COOLDOWN_KEY),nextCooldowns))throw Error('Délai non confirmé');}
 catch(err){for(const [k,v,old] of attempted.reverse())try{const current=await aubFusionStorage('get',k);if(aubRepairEqual(current,v))await aubFusionStorage('set',k,old);else if(!aubRepairEqual(current,old))console.error('[FUSION CHOISIE] état concurrent',k);}catch(e){console.error('[FUSION CHOISIE] restauration non confirmée',e);}throw err;}
 }else{
let wroteCounts=false,wroteCards=false,wroteCooldown=false;
try{
await aubFusionStorage('set','revealedCountsByUser',nextCounts);wroteCounts=true;
await aubFusionStorage('set','revealedCardsByUser',nextCards);wroteCards=true;
await aubFusionStorage('set',AUB_FUSION_COOLDOWN_KEY,nextCooldowns);wroteCooldown=true;if(livreFusionChanged)await aubFusionStorage('set',DIM_KEY,nextLivreState);
}catch(err){
if(livreFusionChanged)try{await aubFusionStorage('set',DIM_KEY,oldLivreState);}catch(e){console.error('[LIVRE] restauration',e);}
console.error('[FUSION V3.19] Sauvegarde incomplète : restauration ciblée',err);
if(wroteCounts||!wroteCards)try{await aubFusionStorage('set','revealedCountsByUser',counts);}catch(e){console.error('[FUSION] Restauration quantités impossible',e);}
if(wroteCards||wroteCounts)try{await aubFusionStorage('set','revealedCardsByUser',cards);}catch(e){console.error('[FUSION] Restauration liste impossible',e);}
if(wroteCooldown||wroteCards)try{await aubFusionStorage('set',AUB_FUSION_COOLDOWN_KEY,cooldowns);}catch(e){console.error('[FUSION] Restauration délai impossible',e);}
throw err;
}
}
revealedCountsByUser=nextCounts;revealedCardsByUser=nextCards;
cosmicEvent(username,'fusions');
console.info('[FUSION V3.19] Succès sauvegardé',key,id,'=>',plan.reward.number);
aubQueueScene('fusion',AUB_FULL_ART_IDS.has(plan.reward.number)?15000:8000,()=>aubFusionVisual(username,plan.source,plan.reward,false,cost));
}).catch(e=>{
console.error('[FUSION V3.19] Échec détaillé',e);
const reason=String(e?.message||'erreur inconnue');
aubNotice('Fusion annulée : '+reason.slice(0,105));
});
await aubMutationQueue;
}
async function aubRaidDistributeDrops(boss,players){
const idx=RAID_BOSSES.indexOf(boss),def=AUB_ABSINTE_DEFS[idx===5?6:idx];
const chance=[.30,.20,.15,.10,.08,.25][idx];
if(!def||AUB_TEST_SAFE())return[];
const task=aubMutationQueue=aubMutationQueue.catch(()=>{}).then(async()=>{
const old=await SE_API.store.get(AUB_ABSINTE_KEY)||{};
const next=aubClone(old),winners=[];const collective=idx===5?Math.random()<chance:null;
for(const p of players){const key=p.key;if((next[key]||[]).includes(def.id))continue;if(idx===5?collective:Math.random()<chance){next[key]=[...(next[key]||[]),def.id];winners.push(p.name);}}
if(!winners.length)return[];
await SE_API.store.set(AUB_ABSINTE_KEY,next);
for(const name of winners)cosmicSchedule(name);
return winners.map(name=>({name,def}));
});
return task;
}
window.addEventListener('onEventReceived',event=>{
const d=event.detail||{};if(d.listener!=='message')return;
const m=d.event?.data||d.event||{},username=m.displayName||m.nick||m.name||'';
const txt=String(m.text||m.message||'').trim();
const match=/^!fusion(?:\s+(\d+))?\s*$/i.exec(txt);
if(match)aubFusionRequest(username,match[1]===undefined?NaN:Number(match[1]));
const selected=/^!fusionchoisie\s+(\d+)\s+(\d+)$/i.exec(txt);if(selected)void aubFusionRequest(username,Number(selected[1]),Number(selected[2]));
});
const AUB_ABSINTE_REVEAL_DURATION= 9000;
let aubAbsinteRevealQueue= Promise.resolve();
function aubAbsinteImageUrl(def){
const raw= fieldData&& fieldData[def.field];
return String(typeof raw=== 'string'? raw:(raw&& (raw.url|| raw.src|| raw.value))|| '').trim();
}
function aubAbsinteReveal(username,def,isTest){
return new Promise(resolve=> {
const url= aubAbsinteImageUrl(def);
if(!url){
console.warn('[ABSINTE] Illustration manquante dans Fields :',def.field);
aubNotice('ABSINTE : illustration non renseignée ('+def.name+')');
resolve();
return;
}
let root= document.getElementById('aub-absinte-test-reveal');
if(!root){
root= document.createElement('div');
root.id= 'aub-absinte-test-reveal';
document.body.appendChild(root);
}
root.classList.remove('visible');
root.replaceChildren();
const portal= document.createElement('div');
portal.className= 'aub-absinte-portal';
for(let i= 0;i< 3;i++){
const ring= document.createElement('span');
ring.className= 'aub-absinte-ring aub-absinte-ring-'+(i+1);
portal.appendChild(ring);
}
const sparks= document.createElement('div');
sparks.className= 'aub-absinte-sparks';
for(let i= 0;i< 22;i++){
const spark= document.createElement('i');
spark.style.setProperty('--a',(i* 360/ 22)+'deg');
spark.style.setProperty('--delay',((i%7)* -.19)+'s');
sparks.appendChild(spark);
}
const title= document.createElement('div');
title.className= 'aub-absinte-test-title';
title.textContent= 'ABSINTE OBTENUE !';
const img= document.createElement('img');
img.className= 'aub-absinte-test-card';
img.alt= def.name+' — Absinte';
img.src= url;
const seal= document.createElement('div');
seal.className= 'aub-royal-seal';
const name= document.createElement('span');
name.className= 'aub-seal-name';
name.textContent= username;
seal.append(name);
root.append(portal,sparks,title,img,seal);
if(isTest){
const foot= document.createElement('div');
foot.className= 'aub-absinte-test-foot';
foot.textContent= 'MODE TEST — aucune récompense attribuée';
root.appendChild(foot);
}
void root.offsetWidth;
root.classList.add('visible');
setTimeout(()=> {
root.classList.remove('visible');
setTimeout(resolve,350);
},AUB_ABSINTE_REVEAL_DURATION);
});
}
function aubAbsinteQueueReveal(username,def,isTest){
return new Promise(resolve=> {
aubQueueScene('absinte',AUB_ABSINTE_REVEAL_DURATION+650,()=> {
aubAbsinteReveal(username,def,isTest)
.catch(err=> console.error('[ABSINTE] Animation',err))
.finally(resolve);
});
});
}
window.addEventListener('onEventReceived',event=> {
const d= event.detail|| {};
if(d.listener!== 'message')return;
const m= d.event?.data|| d.event|| {};
const txt= String(m.text|| m.message|| '').trim();
const absinteTestMatch= /^!testabsinte(?:\s+([1-7]))?\s*$/i.exec(txt);
if(!absinteTestMatch)return;
const username= String(m.displayName|| m.nick|| m.name|| '');
const tags= m.tags|| {};
const badges= tags.badges|| m.badges|| '';
const badgeText= typeof badges=== 'string'? badges:JSON.stringify(badges);
const privileged= !!(m.isModerator|| m.isBroadcaster|| tags.mod=== 1||
tags.mod=== '1'|| badgeText.includes('broadcaster')||
badgeText.includes('moderator')|| username.toLowerCase()=== 'latrentaine31');
if(!privileged)return;
aubAbsinteQueueReveal(username,AUB_ABSINTE_DEFS[Number(absinteTestMatch[1]|| 1)-1],true);
});
const AUB_PUISSANCE_DURATION= 10000;
let aubPuissanceTimer= null;
let aubPuissanceActive= false;
const aubPuissancePending= [];
function aubPuissanceSafe(value){
return String(value== null? '':value).replace(/[&<>"']/g,ch=>
({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
async function aubPuissanceCards(username){
const key= String(username|| '').toLowerCase();
const list= revealedCardsByUser[key]|| [];
const counts= revealedCountsByUser[key]|| {};
const ordinary= [...new Set(list.map(Number))]
.filter(id=> Number.isInteger(id)&& aubOwnsPlayable(key,id,true))
.map(id=> {
const card= getCardByNumber(id);
if(!card)return null;
const stars= Math.max(1,Math.min(5,Number(card.stars)|| 1));
const[minDamage,maxDamage,hp]= raidCardStats(id,stars);
return{ ...card,id,stars,hp,minDamage,maxDamage,
score:(minDamage+maxDamage)/ 2+hp,
copies:counts[id]=== undefined? 1:Number(counts[id])};
}).filter(Boolean);
let absintes= [];
try{
if(typeof SE_API!== 'undefined'&& SE_API.store){
const saved= await SE_API.store.get(AUB_ABSINTE_KEY);
const raw= saved&& saved[key];
const ownedIds= Array.isArray(raw)? raw:[];
absintes= AUB_ABSINTE_DEFS.filter(def=> ownedIds.includes(def.id))
.map((def,index)=> ({
id:null,kind:'absinte',name:def.name,image:aubAbsinteImageUrl(def),
hp:1700,minDamage:1900,maxDamage:1900,
score:3600,sortIndex:index
}));
}
}catch(err){
console.warn('[PUISSANCE] Lecture des Absinte indisponible ; cartes classiques conservees',err);
}
return ordinary.concat(absintes)
.sort((a,b)=> b.score-a.score|| b.maxDamage-a.maxDamage|| b.hp-a.hp||
(a.kind=== 'absinte'? a.sortIndex:a.id)-(b.kind=== 'absinte'? b.sortIndex:b.id))
.slice(0,5);
}
function aubPuissancePanel(){
let panel= document.getElementById('aub-puissance-panel');
if(!panel){
panel= document.createElement('section');
panel.id= 'aub-puissance-panel';
panel.setAttribute('aria-live','polite');
panel.className= 'aub-puissance-hidden';
document.body.appendChild(panel);
}
return panel;
}
async function aubPuissanceDisplay(username,finish){
const panel= aubPuissancePanel();
let readTimer;
const cards= await Promise.race([aubPuissanceCards(username),new Promise((_,reject)=>{readTimer=setTimeout(()=>reject(Error("Lecture puissance expirée")),15000);})]).finally(()=>clearTimeout(readTimer));
const rows= cards.map((card,i)=> `
    <div class="aub-puissance-row">
      <span class="aub-puissance-rank">${i+1}</span>
      <img class="aub-puissance-art" src="${aubPuissanceSafe(card.image)}" alt="">
      <div class="aub-puissance-details">
        <div class="aub-puissance-name">${aubPuissanceSafe(card.name)}</div>
      </div>
      <span class="aub-puissance-number">${card.kind=== 'absinte'? 'ABSINTE':'#'+String(card.id).padStart(2,'0')}</span>
    </div>`).join('');
panel.innerHTML= `<div class="aub-puissance-heading">⚜ MES 5 CARTES LES PLUS PUISSANTES</div>
    <div class="aub-puissance-user">${aubPuissanceSafe(username)}</div>
    ${cards.length? rows:'<div class="aub-puissance-empty">Aucune carte disponible dans ta collection.</div>'}
    <div class="aub-puissance-footer">Numéros réels ou ABSINTE · Puissance en Raid</div>`;
panel.classList.remove('aub-puissance-hidden');
panel.classList.add('aub-puissance-visible');
aubPowerPosition();
clearTimeout(aubPuissanceTimer);
aubPuissanceTimer= setTimeout(()=> {
panel.classList.remove('aub-puissance-visible');
panel.classList.add('aub-puissance-hidden');
finish();
},AUB_PUISSANCE_DURATION);
}
function aubPowerPosition(){
const p=document.getElementById('aub-puissance-panel'),b=document.getElementById('raid');if(!p)return;
if(b&& ['signup','fight','done'].includes(raid.phase)){
const rect=b.getBoundingClientRect(),left=rect.left-12,right=innerWidth-rect.right-12;
const x=left>=267?left-255:Math.max(0,Math.min(innerWidth-255,rect.right+12));
p.style.setProperty('left',x+'px','important');p.style.setProperty('transform','translateY(-50%)','important');
}else{p.style.removeProperty('left');p.style.removeProperty('transform');}
}
function aubPuissanceRequest(username){
if(!storeLoaded)return;
if(aubPuissancePending.length>=8)return;
const key=username.toLowerCase();
if(Date.now()-(aubPowerLast.get(key)||0)<120000)return;
aubPowerLast.set(key,Date.now());
aubPuissancePending.push(username);
aubPowerPump();
}
window.addEventListener('onEventReceived',event=> {
const detail= event.detail|| {};
if(detail.listener!== 'message')return;
const data= detail.event?.data|| detail.event|| {};
const message= String(data.text|| data.message|| '').trim();
if(!/^!puissance\s*$/i.test(message))return;
const username= String(data.displayName|| data.nick|| data.username|| data.name|| '').trim();
if(username)aubPuissanceRequest(username);
});
const AUB_BATTLE_REWARD_KEY= 'aubergeBattleRewardsV1';
const AUB_BATTLE_REWARD_PAIR_MS= 30*60*1000;
function aubBattleRewardPick(random=Math.random){
const pool=aubExtraCards().filter(c=>!cosmicProtected(c.number));
const groups=[pool.filter(c=>AUB_FUSION_CLASSIC.has(c.number)),pool.filter(c=>AUB_FUSION_SIGNATURE.has(c.number)||c.number===58),pool.filter(c=>AUB_FULL_ART_IDS.has(c.number))];
if(groups.some(g=>!g.length))throw Error('Une rareté de récompense est indisponible');
const r=random(),group=groups[r<.80?0:r<.98?1:2];
return group[Math.floor(random()*group.length)];
}
async function aubBattleRewardRead(){
const api=aubFusionApi();let raw;
try{raw=await api.store.get(AUB_BATTLE_REWARD_KEY);}catch(e){if(!aubExtraIsMissingKey(e))throw e;}
return raw==null?{}:aubFusionObject(raw,'Progression des victoires');
}
function aubBattleRewardSchedule(winner,loser){
if(isEditorMode||AUB_TEST_SAFE()||!winner||!loser)return;
const key=String(winner).trim().toLowerCase(),opponent=String(loser).trim().toLowerCase();
if(!key||!opponent||key===opponent||[key,opponent].some(n=>['testuser','opponent123','testuser1','testuser2'].includes(n)))return;
const time=Date.now();
cardQueue.unshift({type:'battle-reward',duration:7600,fn:()=>aubBattleRewardCommit(winner,key,opponent,time)});
}
async function aubBattleRewardCommit(winner,key,opponent,time){
if(!storeLoaded)throw Error('Collections non chargées');
const state=await aubBattleRewardRead();
const previous=state[key]||{},pairs={...(previous.pairs||{})};
if(time-(Number(pairs[opponent])||0)<AUB_BATTLE_REWARD_PAIR_MS){aubNotice(`${winner} · victoire non comptée : même adversaire (30 min)`);return;}
for(const name of Object.keys(pairs))if(time-Number(pairs[name])>=AUB_BATTLE_REWARD_PAIR_MS)delete pairs[name];
pairs[opponent]=time;
const progress=Math.min(3,Math.max(0,Number(previous.progress)||0)+1);
const next={...state,[key]:{progress,pairs}};
if(progress<3){await aubFusionStorage('set',AUB_BATTLE_REWARD_KEY,next);aubNotice(`${winner} · ${progress}/3 victoires`);return;}
await aubFusionStorage('set',AUB_BATTLE_REWARD_KEY,next);
const reward=aubBattleRewardPick();
const oldCards=aubClone(revealedCardsByUser),oldCounts=aubClone(revealedCountsByUser);
const cards=aubClone(oldCards),counts=aubClone(oldCounts);
if(!Array.isArray(cards[key]))cards[key]=[];
if(!counts[key]||typeof counts[key]!=='object')counts[key]={};
if(!cards[key].some(n=>Number(n)===reward.number))cards[key].push(reward.number);
counts[key][reward.number]=(Number(counts[key][reward.number])||0)+1;
try{
await aubFusionStorage('set','revealedCountsByUser',counts);
await aubFusionStorage('set','revealedCardsByUser',cards);
await aubFusionStorage('set',AUB_BATTLE_REWARD_KEY,{...next,[key]:{progress:0,pairs}});
}catch(e){
for(const[k,v]of[['revealedCountsByUser',oldCounts],['revealedCardsByUser',oldCards],[AUB_BATTLE_REWARD_KEY,next]])try{await aubFusionStorage('set',k,v);}catch(err){console.error('[RECOMPENSE] restauration incomplète',k,err);}
throw e;
}
revealedCardsByUser=cards;revealedCountsByUser=counts;
aubBattleRewardVisual(winner,reward);
cosmicSchedule(winner);
}
function aubBattleRewardVisual(username,card){
if(cosmicProtected(card.number)){aubCosmicVisual(username,card);return;}
if(AUB_FULL_ART_IDS.has(card.number)){aubExtraRevealFullArt(card,username);return;}
const el=document.getElementById('aub-fullart-overlay');if(!el)return;
el.innerHTML=`<div class="aub-fa-light"></div><div class="aub-fa-content"><div class="aub-fa-heading" style="font-size:clamp(24px,4vw,58px)">${cosmicProtected(card.number)?"✦ CONQUÊTE COSMIQUE ✦":"✦ 3 VICTOIRES ✦"}</div><img src="${aubExtraEscape(card.image)}" alt=""/><div class="aub-royal-seal"><span class="aub-seal-name">${aubExtraEscape(username)}</span></div></div>`;
el.classList.remove('aub-fa-on');void el.offsetWidth;el.classList.add('aub-fa-on');setTimeout(()=>el.classList.remove('aub-fa-on'),6300);
}
window.addEventListener('onEventReceived',event=>{
const d=event.detail||{};if(d.listener!=='message')return;
const m=d.event?.data||d.event||{};if(!/^!victoires\s*$/i.test(String(m.text||m.message||'').trim()))return;
const user=String(m.displayName||m.nick||m.username||'').trim();if(!user)return;
aubQueueScene('battle-progress',5500,async()=>{const state=await aubBattleRewardRead();aubNotice(`${user} · ${Number(state[user.toLowerCase()]?.progress)||0}/3 victoires`);});
});
let aubExportRunning=false;
async function aubExportCollections(){
if(aubExportRunning)return;
aubExportRunning=true;
try{
await Promise.resolve();
let mutationError=null;
try{await aubMutationQueue;}catch(e){mutationError=String(e?.message||e);console.warn("[AUBERGE EXPORT] Dernière mutation non confirmée",mutationError);}
const api=aubFusionApi();
const keys=['revealedCardsByUser','revealedCountsByUser',AUB_ABSINTE_KEY,AUBERGE_RANKING_KEY,AUB_BATTLE_REWARD_KEY,AUB_EXTRA_KEY,AUB_FUSION_COOLDOWN_KEY,AUB_COLLECTION_COOLDOWN_KEY,COSMIC_KEY,DIM_KEY,'aubergeEvolutionCollectionsV1','aubergeEvolutionRealJournalV1'];
const storage={},status={};
for(const key of keys){
try{
const value=await api.store.get(key);
storage[key]=value==null?null:aubFusionObject(value,key);
status[key]=value==null?'absent':'ok';
}catch(e){storage[key]=null;status[key]=aubExtraIsMissingKey(e)?'absent':'erreur';}
}
const catalogue=Array.from({length:Math.min(AUB_CARD_CAPACITY,Number(fieldData.totalCards)||0)},(_,i)=>i+1).map(number=>({number,name:String(fieldData[`card${number}Name`]||'').trim(),stars:Number(fieldData[`card${number}Stars`])||1,category:cosmicCategory(number)})).filter(c=>c.name&& getCardByNumber(c.number));
for(const id of [158,159,160,161,162])if(getCardByNumber(id))catalogue.push({number:id,name:getCardByNumber(id).name.trim(),stars:getCardByNumber(id).stars,category:id===158?"commune":[161,162].includes(id)?"fullart":"signature"});
if(getCardByNumber(157))catalogue.push({number:157,name:getCardByNumber(157).name.trim(),stars:getCardByNumber(157).stars,category:"signature"});
const z=storage[DIM_KEY]?.zodiac||AUB_ZODIAC_EMPTY();
const zodiac={clues:z.clues,solved:z.solved,participants:Object.fromEntries(Object.entries(z.participants).map(([k,p])=>[k,{name:p.name,attempted:p.attempted,clues:p.clues,solved:p.solved}])),serpentaire:z.serpentaire};
const diagnostics={mutationError,collectionsMatchLocal:status.revealedCardsByUser=== "ok"&&status.revealedCountsByUser=== "ok"&&aubRepairEqual(storage.revealedCardsByUser,revealedCardsByUser)&&aubRepairEqual(storage.revealedCountsByUser,revealedCountsByUser)};
if(!diagnostics.collectionsMatchLocal)console.warn("[AUBERGE EXPORT] Divergence locale : export du stockage uniquement, aucune réparation automatique");
diagnostics.evolutionJournalStatus= status.aubergeEvolutionRealJournalV1==='ok' ? (storage.aubergeEvolutionRealJournalV1.status || 'inconnu') : status.aubergeEvolutionRealJournalV1;
const payload={diagnostics,zodiac,version:'3.53.0-test4',exportedAt:new Date().toISOString(),status,catalogue,storage};
const json=JSON.stringify(payload,null,2);
console.log('[AUBERGE EXPORT JSON]',json);
const blob=new Blob([json],{type:'application/json'});
const url=URL.createObjectURL(blob);
const a=document.createElement('a');a.href=url;a.download='Collections_Auberge_'+payload.exportedAt.slice(0,10)+'.json';
document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
console.info('[AUBERGE EXPORT] Si téléchargement bloqué, copier le JSON du message précédent. Vérifier status.',status);
}catch(e){console.error('[AUBERGE EXPORT] Échec',e);}
finally{aubExportRunning=false;}
}
window.addEventListener('onEventReceived',event=>{
const d=event.detail||{};if(d.listener!=='message')return;
const m=d.event?.data||d.event||{};
if(!/^!exportcollections$/i.test(String(m.text||m.message||'').trim()))return;
const user=String(m.nick||m.username||m.displayName||'').trim().toLowerCase();
const badges=m.tags?.badges||m.badges||'';
const owner=typeof badges==='string'?/(^|,)broadcaster\/1(,|$)/.test(badges):Array.isArray(badges)?badges.some(b=>b?.type==='broadcaster'||b?.name==='broadcaster'):Object.prototype.hasOwnProperty.call(badges,'broadcaster');
if(user!=='latrentaine31'||!(owner||m.isBroadcaster===true))return;
void aubExportCollections();
});
let aubRepairRunning=false;
function aubRepairPlan(cards,counts,validIds,target=null){
const changes=[];
for(const user of new Set([...Object.keys(cards),...Object.keys(counts)])){
if(!cosmicReal(user)||(target&&user!==target))continue;
const list=cards[user]??[],qty=counts[user]??{};
if(!Array.isArray(list)||typeof qty!=='object'||Array.isArray(qty))throw Error('Compte invalide : '+user);
for(const raw of list){
const id=Number(raw);if(!validIds.has(id))throw Error('Carte inconnue : '+user+' #'+raw);
if(!(Number(qty[id])>0))console.warn('[REPARATION] quantité à confirmer',user,id);
}
for(const[raw,n]of Object.entries(qty)){
if(!(Number(n)>0))continue;
const id=Number(raw);if(!validIds.has(id))throw Error('Carte inconnue : '+user+' #'+raw);
if(!list.some(v=>Number(v)===id)){list.push(id);changes.push(user+' #'+id+' liste');}
}
if(list.length)cards[user]=list;
if(Object.keys(qty).length)counts[user]=qty;
}
return changes;
}
function aubRepairEqual(a,b){
if(a===b)return true;
if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.prototype.hasOwnProperty.call(b,k)&&aubRepairEqual(a[k],b[k]));
}
async function aubRepairCollections29(target=null,cardId=null,minimum=null){
if(aubRepairRunning)return;
aubRepairRunning=true;
try{
const idle=()=>storeLoaded&&!isEditorMode&&!AUB_TEST_SAFE()&&!cardDrawing&&!cardQueue.length&&!battleState.active&&raid.phase==='idle'&&!raidPendingStart&&!tradeCommitInProgress&&!tradeOffers.size&&!cosmicRefreshRunning;
if(!idle())throw Error('Utiliser le widget réel au repos');
await cosmicQueue;await aubMutationQueue;
if(!idle())throw Error('Activité en cours');
const ck='revealedCardsByUser',nk='revealedCountsByUser';
const oldCards=aubFusionObject(await aubFusionStorage('get',ck),ck),oldCounts=aubFusionObject(await aubFusionStorage('get',nk),nk);
const cards=aubClone(oldCards),counts=aubClone(oldCounts);
const validIds=new Set(aubAllCards().map(c=>Number(c.number)));
const changes=aubRepairPlan(cards,counts,validIds,target);
if(cardId!==null){
if(!target||!cosmicReal(target)||!validIds.has(cardId)||!Number.isInteger(minimum)||minimum<1||minimum>100||(cosmicProtected(cardId)&&!(cosmicTerritories.includes(cardId)&&minimum===1)))throw Error('Correction ciblée invalide ou carte protégée');
if(!cards[target]?.some(v=>Number(v)===cardId))throw Error('Carte non présente dans le registre des découvertes');
counts[target]??={};
if(Number(counts[target][cardId]||0)<minimum){counts[target][cardId]=minimum;changes.push(target+' #'+cardId+' minimum '+minimum);}
}
if(!idle())throw Error('Activité en cours');
for(const[k,old,next]of[[nk,oldCounts,counts],[ck,oldCards,cards]]){
if(aubRepairEqual(old,next))continue;
if(!idle()||!aubRepairEqual(await aubFusionStorage('get',k),old))throw Error('Registre modifié pendant la réparation : '+k);
await aubFusionStorage('set',k,next);
if(!aubRepairEqual(await aubFusionStorage('get',k),next))throw Error('Relecture non conforme : '+k);
if(k===nk)revealedCountsByUser=next;else revealedCardsByUser=next;
}
const checkCards=await aubFusionStorage('get',ck),checkCounts=await aubFusionStorage('get',nk);
if(!aubRepairEqual(checkCards,cards)||!aubRepairEqual(checkCounts,counts))throw Error('Vérification finale non conforme');
revealedCardsByUser=cards;revealedCountsByUser=counts;
console.info('[REPARATION V3.40.2]',changes);
aubNotice('Collections réparées et vérifiées : '+changes.length+' corrections');
}catch(e){console.error('[REPARATION V3.40.2]',e);aubNotice('Réparation interrompue : voir console et réexporter');}
finally{aubRepairRunning=false;}
}
window.addEventListener('onEventReceived',event=>{
const d=event.detail||{};if(d.listener!=='message')return;
const m=d.event?.data||d.event||{};
const repairMatch=/^!reparercollections?(?:\s+@?([a-z0-9_]+)(?:\s+(\d+)\s+(\d+))?)?$/i.exec(String(m.text||m.message||'').trim());if(!repairMatch)return;
const user=String(m.nick||m.username||m.displayName||'').trim().toLowerCase();
const badges=m.tags?.badges||m.badges||'';
const owner=typeof badges==='string'?/(^|,)broadcaster\/1(,|$)/.test(badges):Array.isArray(badges)?badges.some(b=>b?.type==='broadcaster'||b?.name==='broadcaster'):Object.prototype.hasOwnProperty.call(badges,'broadcaster');
if(user!=='latrentaine31'||!(owner||m.isBroadcaster===true))return;
void aubRepairCollections29(repairMatch[1]?.toLowerCase()||null,repairMatch[2]?Number(repairMatch[2]):null,repairMatch[3]?Number(repairMatch[3]):null);
});
const COSMIC_KEY='aubergeCosmicProgressV1';
const cosmicTerritories=Array.from({length:10},(_,i)=>63+i);
const cosmicCountries=[74,75,76,77,78];
const cosmicPlanets=[79,80,81],cosmicStars=[82,83],cosmicSymons=[6,42,43,45,48];
const cosmicFinal=[...cosmicTerritories,...cosmicCountries,...cosmicPlanets,...cosmicStars,84,...cosmicSymons];
function cosmicCategory(id){return cosmicTerritories.includes(id)?"territoire":cosmicCountries.includes(id)?"pays":cosmicPlanets.includes(id)?"cosmique":cosmicStars.includes(id)?"stellaire":id===84?"galactique":id===85?"absolue":[86,95,96,97,98].includes(id)?"anomalie":[91,94,99,100].includes(id)?"secrete":"ordinaire";}
function cosmicProtected(id){id=Number(id);return(id>=132&&id<=162)|| cosmicTerritories.includes(id)||cosmicCountries.includes(id)||[79,80,81,82,83,84,85,86,91,94,95,96,97,98,99,100,117].includes(id);}
function cosmicDrawable(id,key){id=Number(id);return!cosmicProtected(id)||(cosmicTerritories.includes(id)&&!cosmicOwn(key,id));}
function cosmicOwn(key,id){return Number(revealedCountsByUser[key]?.[id]||0)>0||(revealedCardsByUser[key]||[]).map(Number).includes(id);}
function cosmicReal(name){return!!name&&!isEditorMode&&!AUB_TEST_SAFE()&&!['testuser','opponent123','testuser1','testuser2','nickname'].includes(String(name).toLowerCase());}
let cosmicQueue=Promise.resolve();
async function cosmicRead(){try{const v=await aubFusionApi().store.get(COSMIC_KEY);return v==null?{}:aubFusionObject(v,COSMIC_KEY);}catch(e){if(aubExtraIsMissingKey(e))return{};throw e;}}
function cosmicSerial(fn){const task=cosmicQueue.catch(()=>{}).then(fn);cosmicQueue=task;return task;}
async function cosmicTradeAllowed(a,b){try{const s=await cosmicRead();return[a,b].every(k=>Date.now()-Number(s[k]?.lastTrade||0)>=60000);}catch(e){console.error('[COSMIC]',e);return false;}}
async function cosmicTradeCommit(offer){if(!cosmicReal(offer.fromName)||!cosmicReal(offer.toName))return;await cosmicSerial(async()=>{const s=await cosmicRead();for(const k of[offer.fromKey,offer.toKey]){const p=s[k]||{};s[k]={...p,trades:(Number(p.trades)||0)+1,lastTrade:Date.now()};}await aubFusionStorage('set',COSMIC_KEY,s);});cosmicEvent(offer.fromName,'check');cosmicEvent(offer.toName,'check');}
function cosmicEvent(name,event,boss){if(!cosmicReal(name))return;const key=String(name).toLowerCase();cosmicSerial(async()=>{const s=await cosmicRead(),p=s[key]||{};if(event==='wins'||event==='fusions')p[event]=(Number(p[event])||0)+1;if(event==='boss')p.bosses=raidBossProgress(p.bosses,boss);s[key]=p;await aubFusionStorage('set',COSMIC_KEY,s);}).then(()=>cosmicSchedule(name)).catch(e=>console.error('[COSMIC]',e));}
function cosmicSchedule(name,manual){if(!cosmicReal(name)||!storeLoaded)return;cardQueue.push({type:'cosmic',duration:100,fn:()=>cosmicEvaluate(name,manual)});if(!cardDrawing)processCardQueue();}
async function cosmicVerifiedMutation(planFn){
const task=aubMutationQueue.catch(()=>{}).then(async()=>{
if(!storeLoaded||isEditorMode||AUB_TEST_SAFE())throw Error('Widget réel non chargé');
const nk='revealedCountsByUser',ck='revealedCardsByUser';
const oldC=aubFusionObject(await aubFusionStorage('get',nk),nk),oldL=aubFusionObject(await aubFusionStorage('get',ck),ck);
if(!aubRepairEqual(oldC,revealedCountsByUser)||!aubRepairEqual(oldL,revealedCardsByUser))throw Error('Collections locales et sauvegardées divergentes : réexporter');
const plan=await planFn(aubClone(oldC),aubClone(oldL));
if(aubRepairEqual(plan.counts,oldC)&&aubRepairEqual(plan.cards,oldL))return plan;
try{
if(!aubRepairEqual(plan.counts,oldC))await aubFusionStorage('set',nk,plan.counts);
if(!aubRepairEqual(plan.cards,oldL))await aubFusionStorage('set',ck,plan.cards);
await dimVerifyCollections3427(plan.counts,plan.cards);
}catch(e){
console.error('[ASCENSION] écriture non confirmée ; arrêter et réexporter',e);
throw e;
}
revealedCountsByUser=plan.counts;revealedCardsByUser=plan.cards;return plan;
});aubMutationQueue=task;return task;
}
async function cosmicEvaluate(name,manual){
const key=String(name).toLowerCase();
try{
const plan=await cosmicVerifiedMutation(async(counts,cards)=>{
const s=await cosmicRead(),abs=await aubFusionApi().store.get(AUB_ABSINTE_KEY)||{};
return cosmicPlan(key,counts,cards,s[key]||{},abs[key]||[],manual,aubAllCards());
});
if(!plan.rewards.length){if(manual)aubNotice('Fusion indisponible ou déjà réalisée');return;}
for(const id of plan.rewards)aubQueueScene('cosmic-reveal',[91,94].includes(id)?15000:id>=82?(id===85?13000:10000):7000,()=>id===94?aubQueensVisual(name,true):id===91?aubQueensVisual(name):aubBattleRewardVisual(name,getCardByNumber(id)));
}catch(e){console.error('[COSMIC V3.42.10]',e);aubNotice('Récompense cosmique non confirmée : vérifier export');}
}
window.addEventListener('onEventReceived',e=>{const d=e.detail||{};if(d.listener!=='message')return;const m=d.event?.data||d.event||{},name=m.displayName||m.nick||m.name||'',t=String(m.text||m.message||'').trim().toLowerCase();if(t==='!fusionterritoires')cosmicSchedule(name,74);if(t==='!fusionpays')cosmicSchedule(name,79);if(t==='!fusionplanetes')cosmicSchedule(name,82);if(t==='!fusionsystemes')cosmicSchedule(name,84);if(t==='!ascension')cosmicSchedule(name,85);if(t==='!fusionreines')cosmicSchedule(name,91);if(t==='!fusionseigneurs')cosmicSchedule(name,94);});
function cosmicTestFusion(name,id){
const card=getCardByNumber(id);
aubQueueScene('cosmic-reveal',id===85?13000:id>=82?10000:7000,()=>{
if(!card){aubNotice(`Image manquante : carte ${id}`);return;}
aubBattleRewardVisual(name,card);
});
}
window.addEventListener('onEventReceived',event=>{
const d=event.detail||{};if(d.listener!=='message')return;
const m=d.event?.data||d.event||{};
const cmd=String(m.text||m.message||'').trim().toLowerCase();
const id=({'!testfusionterritoires':74,'!testfusionpays':79,'!testpays':75,'!testmars':80,'!testvenus':81,'!testsirius':82,'!testproxima':83,'!testgalactique':84,'!testabsolu':85})[cmd]||0;
if(!id)return;
const name=String(m.displayName||m.nick||m.name||'');
const badges=m.tags?.badges||m.badges||'';
const broadcaster=m.isBroadcaster===true||/(?:^|,)broadcaster\/1(?:,|$)/.test(typeof badges==='string'?badges:'')||name.toLowerCase()==='latrentaine31';
if(!broadcaster)return;
cosmicTestFusion(name,id);
});
function aubCosmicVisual(username,card){
if(card.number>=82){aubFinalCosmicVisual(username,card);return;}
const el=document.getElementById('aub-fullart-overlay');if(!el)return;
const planet=card.number>=79,colors=({79:['#80d9ff','#597aff'],80:['#ffb481','#e95b45'],81:['#ffe4a0','#e9a43c']})[card.number]||['#ffe2a0','#bd91ff'];
el.innerHTML=`<div class="aub-fa-light"></div><canvas style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></canvas><div class="aub-fa-content"><div class="aub-fa-heading" style="font-size:clamp(24px,4vw,58px)">✦ ${planet?'CONQUÊTE COSMIQUE':'CONQUÊTE DES PAYS'} ✦</div><img src="${aubExtraEscape(card.image)}" alt=""/><div class="aub-royal-seal"><span class="aub-seal-name">${aubExtraEscape(username)}</span></div></div>`;
el.classList.remove('aub-fa-on');void el.offsetWidth;el.classList.add('aub-fa-on');
const c=el.querySelector('canvas'),g=c.getContext('2d'),w=c.width=el.clientWidth||innerWidth,h=c.height=el.clientHeight||innerHeight,x=w/2,y=h/2,rx=Math.min(w*.42,h*.64),ry=h*.39;
const pts=Array.from({length:planet?76:52},(_,i)=>({a:Math.random()*6.283,r:.78+Math.random()*.4,s:2+Math.random()*4,p:Math.random()*6.283,v:.12+Math.random()*.25,color:colors[i%2]}));
const nodes=Array.from({length:10},(_,i)=>[x+Math.cos(i*.6283)*rx,y+Math.sin(i*.6283)*ry]);
const start=performance.now();let frame;
function star(x,y,r,col,a){g.globalAlpha=Math.max(0,Math.min(1,a));g.fillStyle=col;g.beginPath();for(let i=0;i<8;i++){let z=i*Math.PI/4,rr=i%2?r*.23:r;g.lineTo(x+Math.cos(z)*rr,y+Math.sin(z)*rr);}g.closePath();g.fill();g.globalAlpha=1;}
function draw(now){const t=(now-start)/1000;if(!c.isConnected||t>=6.3)return;g.clearRect(0,0,w,h);const f=Math.min(1,t/.6,(6.3-t)/.7);
if(planet){for(let i=0;i<3;i++){g.save();g.translate(x,y);g.rotate((i-1)*.65+t*.2);g.globalAlpha=f*.45*Math.min(1,t/1.5);g.strokeStyle=colors[i%2];g.lineWidth=2;g.beginPath();g.ellipse(0,0,rx*(.85+i*.07),ry*(.45+i*.12),0,0,6.283);g.stroke();g.restore();}let q=(t-1.1)/1.5;if(q>0&&q<1){g.globalAlpha=f*(1-q)*.85;g.strokeStyle=colors[0];g.lineWidth=4*(1-q)+1;g.beginPath();g.ellipse(x,y,rx*(.2+q),ry*(.2+q),0,0,6.283);g.stroke();}}
else{for(let i=0;i<10;i++){let q=Math.max(0,Math.min(1,(t-.5-i*.19)/.5)),a=nodes[i],b=nodes[(i+1)%10];g.globalAlpha=f*.6;g.strokeStyle=colors[0];g.lineWidth=1.5;g.beginPath();g.moveTo(...a);g.lineTo(a[0]+(b[0]-a[0])*q,a[1]+(b[1]-a[1])*q);g.stroke();star(...a,5+4*Math.exp(-Math.pow((t-3-i*.07)*4,2)),colors[0],f*q);}}
for(const p of pts){let a=p.a+t*p.v*(planet?1:.3),k=planet&&t<1.1?1.35-.65*t/1.1:planet&&t<2.2?.7+.3*(t-1.1)/1.1:1;star(x+Math.cos(a)*rx*p.r*k,y+Math.sin(a)*ry*p.r*k,p.s,p.color,f*(.55+.3*Math.sin(t*2+p.p)));}
for(let i=0;i<3;i++){let q=(t-.7-i*1.4)/.9;if(q<0||q>1)continue;let a=x-rx+q*rx*1.9,b=y-ry*.9+q*ry*.45+i*ry*.12;g.globalAlpha=f*Math.sin(q*Math.PI);g.strokeStyle=colors[0];g.lineWidth=2;g.beginPath();g.moveTo(a-45,b-15);g.lineTo(a,b);g.stroke();star(a,b,5,colors[0],f*Math.sin(q*Math.PI));}g.globalAlpha=1;frame=requestAnimationFrame(draw);}
if(g)frame=requestAnimationFrame(draw);setTimeout(()=>{cancelAnimationFrame(frame);if(c.isConnected){el.classList.remove('aub-fa-on');c.remove();}},6300);
}
function cosmicPlan(key,counts,cards,p,abs,manual,catalogue){
const own=id=>Number(counts[key]?.[id]||0)>0;
const tiers=[0,0,0,0,0,0,0];
for(const c of catalogue)if(!cosmicProtected(c.number)&&own(c.number))tiers[aubTier(c)]++;
const eligible=[...(manual===94&&[87,92,93].every(own)?[94]:[]),...(manual===91&&[88,89,90].every(own)?[91]:[]),...(manual===74&&cosmicTerritories.every(own)?[74]:[]),...(tiers.slice(1).every(n=>n>=5)?[75]:[]),...(Number(p.wins)>=15?[76]:[]),...(RAID_BOSSES.filter((_,n)=>(p.bosses||[]).includes(n)).length>=4?[77]:[]),...(Number(p.trades)>=10?[78]:[]),...(manual===79&&cosmicCountries.every(own)?[79]:[]),...(AUB_ABSINTE_DEFS.slice(0,5).filter(d=>abs.includes(d.id)).length>=4?[80]:[]),...(Number(p.fusions)>=31?[81]:[]),...(manual===82&&cosmicPlanets.every(own)?[82]:[]),...(new Set(catalogue.filter(c=>(AUB_FULL_ART_IDS.has(c.number)||cosmicCountries.includes(c.number))&&own(c.number)).map(c=>c.number)).size>=10?[83]:[]),...(manual===84&&cosmicStars.every(own)?[84]:[]),...(manual===85&&cosmicFinal.every(own)?[85]:[])];
const rewards=eligible.filter(id=>!own(id)&&catalogue.some(c=>c.number===id));
const nextC=aubClone(counts),nextL=aubClone(cards);
if(rewards.length){nextC[key]??={};nextL[key]??=[];for(const id of rewards){nextC[key][id]=1;if(!nextL[key].map(Number).includes(id))nextL[key].push(id);}}
if(rewards.length){const more=cosmicPlan(key,nextC,nextL,p,abs,null,catalogue);return{rewards:rewards.concat(more.rewards),counts:more.counts,cards:more.cards};}
return{rewards,counts:nextC,cards:nextL};
}
function cosmicDiagnostics(catalogue=aubAllCards()){
const results=[],key='simulation';
const test=(name,fn)=>{try{results.push({test:name,ok:!!fn()});}catch(e){results.push({test:name,ok:false,error:String(e)});}};
const run=(ids=[],p={},abs=[],manual)=>{const counts={[key]:Object.fromEntries(ids.map(id=>[id,1]))},cards={[key]:[...ids]};return cosmicPlan(key,counts,cards,p,abs,manual,catalogue);};
const has=(r,id)=>r.rewards.includes(id);
test('94 cartes configurées',()=>catalogue.length===94);
test('25 cartes protégées',()=>Array.from({length:94},(_,i)=>i+1).filter(cosmicProtected).length===25);
test('France : 9 territoires refusés',()=>!has(run(cosmicTerritories.slice(1),{},[],74),74));
test('France : 10 territoires conservés',()=>{const r=run(cosmicTerritories,{},[],74);return has(r,74)&&cosmicTerritories.every(id=>r.counts[key][id]===1&&r.cards[key].includes(id));});
test('France : commande obligatoire',()=>!has(run(cosmicTerritories),74));
test('France : aucun doublon',()=>!has(run([...cosmicTerritories,74],{},[],74),74));
test('Terre : 4 pays refusés',()=>!has(run(cosmicCountries.slice(1),{},[],79),79));
test('Terre : 5 pays conservés',()=>{const r=run(cosmicCountries,{},[],79);return has(r,79)&&cosmicCountries.every(id=>r.counts[key][id]===1&&r.cards[key].includes(id));});
test('Terre : aucun doublon',()=>!has(run([...cosmicCountries,79],{},[],79),79));
const groups=Array.from({length:6},(_,i)=>catalogue.filter(c=>!cosmicProtected(c.number)&&aubTier(c)===i+1).slice(0,5).map(c=>c.number));
test('Allemagne : 5 cartes de chaque rareté',()=>groups.every(g=>g.length===5)&&has(run(groups.flat()),75));
test('Allemagne : territoires exclus',()=>!has(run([...groups.flat().filter(id=>id!==groups[0][0]),...cosmicTerritories]),75));
test('Argentine : seuil 15 victoires',()=>!has(run([],{wins:14}),76)&&has(run([],{wins:15}),76));
test('Chine : quatre boss distincts',()=>!has(run([],{bosses:[0,1,2,2]}),77)&&has(run([],{bosses:[0,1,2,3]}),77)&&has(run([],{bosses:[1,2,3,4]}),77));
test('Maroc : seuil 10 échanges',()=>!has(run([],{trades:9}),78)&&has(run([],{trades:10}),78));
const abs=AUB_ABSINTE_DEFS.slice(0,6).map(d=>d.id);
test('Mars : quatre Absintes',()=>!has(run([],{},abs.slice(2)),80)&&has(run([],{},abs.slice(1)),80)&&has(run([],{},abs.slice(0,4)),80));
test('Vénus : seuil 31 fusions',()=>!has(run([],{fusions:30}),81)&&has(run([],{fusions:31}),81));
test('Récompenses automatiques uniques',()=>run([75,76,77,78,80,81,83,...groups.flat()],{wins:15,trades:10,fusions:31,bosses:[0,1,2,3]},abs).rewards.length===0);
test('Plan sans mutation des entrées',()=>{const c={[key]:{63:1}},l={[key]:[63]},before=JSON.stringify([c,l]);cosmicPlan(key,c,l,{wins:15},[],null,catalogue);return JSON.stringify([c,l])===before;});
test('Sirius : trois planètes et commande',()=>!has(run([79,80],{},[],82),82)&&!has(run(cosmicPlanets),82)&&has(run(cosmicPlanets,{},[],82),82));
const fa=[...AUB_FULL_ART_IDS].slice(0,5).concat(cosmicCountries);
test('Proxima : dix Full Arts distinctes, pays inclus',()=>!has(run(fa.slice(1)),83)&&has(run(fa),83));
test('Voie Lactée : deux Stellaires et commande',()=>!has(run([82],{},[],84),84)&&has(run(cosmicStars,{},[],84),84));
test('Absolu : 26 cartes, commande, aucune consommation',()=>{const r=run(cosmicFinal,{},[],85);return cosmicFinal.length===26&&has(r,85)&&cosmicFinal.every(id=>r.counts[key][id]===1)&&!has(run(cosmicFinal.slice(1),{},[],85),85)&&!has(run(cosmicFinal),85)&&!has(run([...cosmicFinal,85],{},[],85),85);});
return results;
}
window.addEventListener('onEventReceived',event=>{
const d=event.detail||{};if(d.listener!=='message')return;
const m=d.event?.data||d.event||{};if(!/^!testcosmos$/i.test(String(m.text||m.message||'').trim()))return;
const name=String(m.nick||m.username||m.displayName||'').trim().toLowerCase(),badges=m.tags?.badges||m.badges||'';
const owner=m.isBroadcaster===true||(typeof badges==='string'?/(^|,)broadcaster\/1(,|$)/.test(badges):Array.isArray(badges)?badges.some(b=>b?.type==='broadcaster'||b?.name==='broadcaster'):Object.prototype.hasOwnProperty.call(badges,'broadcaster'));
if(name!=='latrentaine31'||!owner)return;
const results=cosmicDiagnostics(),ok=results.filter(r=>r.ok).length;
console.table(results);console.log('[AUBERGE TESTCOSMOS]',JSON.stringify(results));
console.info(`TEST COSMOS : ${ok}/${results.length}`);
});
let cosmicRefreshRunning=false;
async function cosmicRefresh(){
if(cosmicRefreshRunning)return;
cosmicRefreshRunning=true;
try{
if(!storeLoaded||isEditorMode||AUB_TEST_SAFE()||battleState.active||['signup','fight'].includes(raid.phase)||tradeCommitInProgress||tradeOffers.size)throw Error('Actualisation indisponible : utiliser le widget réel au repos');
await cosmicQueue;await aubMutationQueue;
const ck='revealedCardsByUser',nk='revealedCountsByUser';
const oldC=aubFusionObject(await aubFusionStorage('get',nk),nk),oldL=aubFusionObject(await aubFusionStorage('get',ck),ck);
const progress=await cosmicRead(),abs=await aubFusionApi().store.get(AUB_ABSINTE_KEY)||{},catalogue=aubAllCards();
if(![75,76,77,78,80,81,83].every(id=>catalogue.some(c=>c.number===id)))throw Error('Catalogue incomplet');
let counts=oldC,cards=oldL;const changes=[];
for(const key of new Set([...Object.keys(oldC),...Object.keys(oldL),...Object.keys(progress),...Object.keys(abs)])){
if(!cosmicReal(key))continue;
const list=(oldL[key]||[]).map(Number),ids=Object.keys(oldC[key]||{}).filter(id=>Number(oldC[key][id])>0).map(Number);
if(list.some(id=>!ids.includes(id))||ids.some(id=>!list.includes(id)))throw Error('Registres incohérents : '+key);
const plan=cosmicPlan(key,counts,cards,progress[key]||{},abs[key]||[],null,catalogue);
counts=plan.counts;cards=plan.cards;
for(const id of plan.rewards)changes.push({joueur:key,carte:id});
}
if(changes.length){
try{await aubFusionStorage('set',nk,counts);await aubFusionStorage('set',ck,cards);}
catch(e){for(const[k,v]of[[nk,oldC],[ck,oldL]])try{await aubFusionStorage('set',k,v);}catch(err){console.error('[COSMOS ACTUALISATION] restauration échouée',k,err);}throw e;}
revealedCountsByUser=counts;revealedCardsByUser=cards;
}
console.table(changes);console.info('[COSMOS ACTUALISATION]',changes);
aubNotice('COSMOS : '+changes.length+' récompense(s) attribuée(s)');
}catch(e){console.error('[COSMOS ACTUALISATION]',e);aubNotice('COSMOS : actualisation interrompue — voir console');}
finally{cosmicRefreshRunning=false;}
}
window.addEventListener('onEventReceived',event=>{
const d=event.detail||{};if(d.listener!=='message')return;
const m=d.event?.data||d.event||{};if(!/^!actualisercosmos$/i.test(String(m.text||m.message||'').trim()))return;
const name=String(m.nick||m.username||m.displayName||'').trim().toLowerCase(),badges=m.tags?.badges||m.badges||'';
const owner=m.isBroadcaster===true||(typeof badges==='string'?/(^|,)broadcaster\/1(,|$)/.test(badges):Array.isArray(badges)?badges.some(b=>b?.type==='broadcaster'||b?.name==='broadcaster'):Object.prototype.hasOwnProperty.call(badges,'broadcaster'));
if(name!=='latrentaine31'||!owner)return;
if(cardDrawing||cosmicRefreshRunning){aubNotice('COSMOS : attendre la fin des animations');return;}
aubQueueScene('cosmic',100,cosmicRefresh);
});
function raidBossProgress(previous,boss){return[...new Set([...(previous||[]),boss])];}
function raidDiagnostics(){
const results=[];const test=(test,fn)=>{try{results.push({test,ok:!!fn()});}catch(e){results.push({test,ok:false,error:String(e)});}};
const fa=[...AUB_FULL_ART_IDS][0],abs={key:'simulation',cardId:'absinte:auberge',stars:5,hp:1700,isAbsinte:true};
test('Absinte : statistiques',()=>raidCardStats(abs.cardId,5).join(',')==='1900,1900,1700');
test('Absinte : dégâts réels',()=>{const p={...abs};return!raidDamage(p,800)&&p.hp===900;});
test('Absinte : élimination à zéro',()=>{const p={...abs};return raidDamage(p,1800)&&p.hp===0;});
test('Absinte : aucune perte de collection',()=>raidLossProtected(abs));
test('Carte ordinaire : perte autorisée',()=>!raidLossProtected({key:'simulation',cardId:1}));
test('Progression : perte interdite',()=>[63,74,79].every(cardId=>raidLossProtected({key:'simulation',cardId})));
test('Progression : participation interdite',()=>[63,74,79].every(id=>!raidCanJoin([],'simulation',id,0)));
RAID_BOSSES.slice(0,5).forEach((boss,i)=>test(boss.name+' : limite prestige',()=>{const n=RAID_PRESTIGE_LIMITS[i],players=Array.from({length:n},(_,j)=>({key:'p'+j,cardId:fa,stars:5}));return!raidCanJoin(players,'new',abs.cardId,i)&&raidCanJoin(players,'p0',abs.cardId,i)&&raidCanJoin(players,'new',1,i);}));
test('PV : progression des boss',()=>{const team=Array.from({length:5},()=>({cardId:7,stars:5}));const hp=RAID_BOSSES.map(b=>raidBossHealth(b,team));return hp.every((v,i)=>i===0||v>hp[i-1]);});
test('Chine : boss distincts',()=>[0,1,1,2,3].reduce(raidBossProgress,[]).join(',')==='0,1,2,3');
test('Chine : quatre victoires distinctes requises',()=>{const key='simulation',c=aubAllCards();return!cosmicPlan(key,{},{},{bosses:[0,1,2]},[],null,c).rewards.includes(77)&&cosmicPlan(key,{},{},{bosses:[0,1,2,3]},[],null,c).rewards.includes(77);});
return results;
}
window.addEventListener('onEventReceived',event=>{
const d=event.detail||{};if(d.listener!=='message')return;
const m=d.event?.data||d.event||{};if(!/^!testraid$/i.test(String(m.text||m.message||'').trim()))return;
const name=String(m.nick||m.username||m.displayName||'').trim().toLowerCase(),badges=m.tags?.badges||m.badges||'';
const owner=m.isBroadcaster===true||(typeof badges==='string'?/(^|,)broadcaster\/1(,|$)/.test(badges):Array.isArray(badges)?badges.some(b=>b?.type==='broadcaster'||b?.name==='broadcaster'):Object.prototype.hasOwnProperty.call(badges,'broadcaster'));
if(name!=='latrentaine31'||!owner)return;
const results=raidDiagnostics(),ok=results.filter(r=>r.ok).length;console.table(results);
aubQueueScene('raid-diagnostic',5500,()=>aubNotice(`TEST RAID : ${ok}/${results.length} réussis — ${ok===results.length?'OK':'voir console'}`));
});
function aubFinalCosmicVisual(username,card){
const el=document.getElementById('aub-fullart-overlay');if(!el)return;
const mode=card.number===85?3:card.number===84?2:1,duration=mode===3?12000:9000;
const title=['','NAISSANCE STELLAIRE','CONQUÊTE GALACTIQUE','ASCENSION ABSOLUE'][mode];
el.innerHTML=`<canvas style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></canvas><div class="aub-fa-content" style="opacity:0;transition:opacity 1.4s"><div class="aub-fa-heading" style="font-size:clamp(24px,4vw,58px)">✦ ${title} ✦</div><img src="${aubExtraEscape(card.image)}" alt=""/><div class="aub-royal-seal"><span class="aub-seal-name">${aubExtraEscape(username)}</span></div></div>`;
el.classList.remove('aub-fa-on');void el.offsetWidth;el.classList.add('aub-fa-on');
const c=el.querySelector('canvas'),content=el.querySelector('.aub-fa-content'),g=c.getContext('2d'),w=c.width=el.clientWidth||innerWidth,h=c.height=el.clientHeight||innerHeight,x=w/2,y=h/2,R=Math.min(w,h)*.47,start=performance.now();let frame;
const pts=Array.from({length:mode===1?100:mode===2?260:360},(_,i)=>({a:Math.random()*Math.PI*2,r:Math.random(),s:1+Math.random()*2.5,arm:i%4}));
function draw(now){if(!c.isConnected)return;const t=(now-start)/1000;if(t>=duration/1000)return;g.clearRect(0,0,w,h);const f=Math.min(1,t/.6,(duration/1000-t)/.7),q=Math.min(1,t/3);if(t>(mode===3?4:3))content.style.opacity='1';
for(const p of pts){let a=p.a+t*.35,r=R*p.r;if(mode===1)r*=t<2?1.6*(1-t/2)+.08:Math.min(1.25,.08+(t-2)*.65);else if(mode===2){a=p.arm*Math.PI/2+p.r*5+t*.5+p.a*.15;r*=q;}else{a=p.a+t*.15;r*=.5+q*.7;}g.globalAlpha=f*.8;g.fillStyle=mode===1?(card.number===82?'#ffcf9e':'#c2efff'):['#ffe6a0','#b28bff','#8eeaff','#ffffff'][p.arm];g.beginPath();g.arc(x+Math.cos(a)*r,y+Math.sin(a)*r*(mode===2?.65:1),p.s,0,Math.PI*2);g.fill();}
for(let i=0;i<(mode===3?5:3);i++){g.globalAlpha=f*.45;g.strokeStyle=mode===1?'#c9edff':mode===2?'#d8b5ff':'#ffdf8a';g.lineWidth=2;g.beginPath();g.ellipse(x,y,R*(.45+i*.13)*q,R*(mode===3?.7+i*.08:.23+i*.09)*q,t*.2+i*.7,0,Math.PI*2);g.stroke();}g.globalAlpha=1;frame=requestAnimationFrame(draw);}
if(g)frame=requestAnimationFrame(draw);else content.style.opacity='1';setTimeout(()=>{cancelAnimationFrame(frame);if(c.isConnected){el.classList.remove('aub-fa-on');c.remove();}},duration);
}
function singularRoll(name,counts,random=Math.random){return cosmicReal(name)&&!!getCardByNumber(86)?.image&&!Number(counts[String(name).toLowerCase()]?.[86]||0)&&!cosmicOwn(String(name).toLowerCase(),86)&&random()<0.01;}
function singularGrant(key,counts,cards,random=Math.random){
const gifts=[];counts[key]??={};cards[key]??=[];
for(const[ids,max]of[[Array.from(AUB_FULL_ART_IDS).filter(id=>id!==117&&id!==161&&id!==162),5],[cosmicTerritories,5],[cosmicCountries,1]]){
const pool=ids.filter(id=>!Number(counts[key][id]||0)&&!cards[key].map(Number).includes(id)&&getCardByNumber(id)?.image);
for(let i=0;i<max&&pool.length;i++){const id=pool.splice(Math.floor(random()*pool.length),1)[0];counts[key][id]=1;cards[key].push(id);gifts.push(id);}
}return gifts;
}
async function singularDraw(name,mode='legacy'){
if(mode==='evolution'){
 if(!storeLoaded||!cosmicReal(name)||!window.aubEvolutionDraw){aubNotice('Extension Évolution indisponible');return 100;}
 const ms=await window.aubEvolutionDraw.tryDraw(name,true);if(!ms){aubNotice('Tirage Évolution indisponible');return 100;}return ms;
}
if(mode!=='legacy'&&mode!=='cosmic')return drawCard(name,null,mode);
if(mode==='legacy'&&storeLoaded&&cosmicReal(name)&&window.aubEvolutionDraw){const ms=await window.aubEvolutionDraw.tryDraw(name);if(ms)return ms;} 
if(storeLoaded&&cosmicReal(name)){const portal=dimRoll(name.toLowerCase());if(portal){const granted=await dimTransaction((st,c,l)=>{const k=name.toLowerCase();if(DIM_PORTALS.some(i=>dimOwn(c,l,k,i))||Object.keys({...c,...l}).some(u=>dimOwn(c,l,u,portal)))return false;dimGrant(c,l,k,portal);st.discoveries[portal]??={name,at:Date.now()};return true;},{draw:mode==='cosmic'});if(granted){dimVisual("PORTAIL DÉCOUVERT",name,[portal],12000);return 12000;}}}
if(!storeLoaded||!singularRoll(name,revealedCountsByUser)){
 if(mode==='cosmic'&&!aubDrawPool(name.toLowerCase(),mode).length){
  const k=name.toLowerCase();const missing=cosmicTerritories.filter(id=>!cosmicOwn(k,id));
  aubNotice(missing.length?'Cosmique : territoires manquants non configurés':'Cosmique : territoires complets · aucune anomalie tirée');
  console.info('[COSMIC DRAW]',{missing,eligible:aubDrawPool(k,mode).map(c=>c.number)});return 3500;
 }
 return drawCard(name,null,mode);
}
const key=name.toLowerCase(),oldC=aubClone(revealedCountsByUser),oldL=aubClone(revealedCardsByUser),c=aubClone(oldC),l=aubClone(oldL);
c[key]??={};l[key]??=[];c[key][86]=1;l[key].push(86);const gifts=singularGrant(key,c,l);
try{await aubFusionStorage('set','revealedCountsByUser',c);await aubFusionStorage('set','revealedCardsByUser',l);}catch(e){for(const[k,v]of[['revealedCountsByUser',oldC],['revealedCardsByUser',oldL]])try{await aubFusionStorage('set',k,v);}catch(err){console.error('[SINGULARITE] restauration',err);}throw e;}
revealedCountsByUser=c;revealedCardsByUser=l;currentJobType="singularity";await aubPowerDone;singularVisual(name,gifts);cosmicSchedule(name);return 20500;
}
async function singularExtra(name,cards,timeline){
cards=cards.slice();const key=name.toLowerCase();let portal=0,black=false;
for(let i=0;i<cards.length;i++){
const candidate=!portal&&cosmicReal(name)?dimRoll(key):0;
if(candidate){portal=candidate;cards[i]=getCardByNumber(portal);continue;}
if(!black&&singularRoll(name,revealedCountsByUser)){black=true;cards[i]=getCardByNumber(86);}
}
const gifts=await aubExtraCommit(name,cards);
if(portal){await dimTransaction(st=>{st.discoveries[portal]??={name,at:Date.now()};});cardQueue.unshift({type:"dimension",duration:12000,fn:()=>dimVisual("PORTAIL DÉCOUVERT",name,[portal],12000)});}
const rest=cards.filter(c=>c.number!==86&&c.number!==portal);
if(black)singularQueue(name,gifts);
if(rest.length){const t=aubExtraTimeline(rest);aubExtraShow(name,rest,t);return t.duration+2500;}
return 100;
}
function singularQueue(name,gifts){cardQueue.unshift({type:'singularity',duration:20500,fn:()=>singularVisual(name,gifts)});if(!cardDrawing)processCardQueue();}
function singularVisual(name,gifts){
const el=document.createElement('div');el.style.cssText='position:fixed;inset:0;z-index:99999;pointer-events:none;display:grid;place-items:center;color:#ffe4ad;font-family:Georgia;text-align:center';
const canvas=document.createElement('canvas');canvas.width=innerWidth;canvas.height=innerHeight;canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%';el.append(canvas);
const panel=document.createElement('div');panel.style.cssText='position:relative;width:min(90vw,1000px);text-shadow:0 2px 8px #000;opacity:0;transition:opacity 1s';el.append(panel);document.body.append(el);
try{const audio=new Audio(fieldData.openingSound);audio.volume=.25;audio.play().catch(()=>{});}catch(e){}
const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height,start=performance.now();const particles=Array.from({length:180},()=>[Math.random()*6.283,Math.random(),Math.random()*2+1]);
function frame(now){const t=(now-start)/1000;if(!el.isConnected||t>=20)return;g.clearRect(0,0,w,h);const cx=w/2,cy=h/2;const halo=g.createRadialGradient(cx,cy,12,cx,cy,Math.min(w,h)*.42);halo.addColorStop(0,"#000");halo.addColorStop(.24,"#090013");halo.addColorStop(.32,"#9d53dc88");halo.addColorStop(.48,"#50218444");halo.addColorStop(1,"#0000");g.fillStyle=halo;g.fillRect(0,0,w,h);for(const[a,r,z]of particles){const d=((r+1-t*.23)%1+1)%1*Math.min(w,h)*.65,ang=a+t*(1.4+1/(r+.2));g.fillStyle=`rgba(190,120,255,${.25+.65*(1-d/Math.min(w,h))})`;g.beginPath();g.arc(cx+Math.cos(ang)*d,cy+Math.sin(ang)*d*.55,z,0,6.283);g.fill();}requestAnimationFrame(frame);}requestAnimationFrame(frame);
const card=getCardByNumber(86);panel.innerHTML=`<h1 style="font-size:clamp(28px,5vw,62px)">LA SINGULARITÉ</h1><img style="height:48vh;max-width:90%;object-fit:contain" src="${aubExtraEscape(card.image)}"><div class="aub-royal-seal"><span class="aub-seal-name">${aubExtraEscape(name)}</span></div>`;
setTimeout(()=>panel.style.opacity='1',3500);setTimeout(()=>{panel.innerHTML=`<h1>LA SINGULARITÉ</h1><h2>${aubExtraEscape(name)} · ${gifts.length} récompense(s)</h2><div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px">${gifts.map(id=>{const c=getCardByNumber(id);return`<div style="width:15%;opacity:0;transition:opacity .5s,transform .5s;transform:scale(.6)"><img style="width:100%;height:20vh;object-fit:contain" src="${aubExtraEscape(c.image)}"><div>${aubExtraEscape(c.name)}</div></div>`}).join('')}</div>`;Array.from(panel.querySelectorAll('div[style*=opacity]')).forEach((item,i)=>setTimeout(()=>{item.style.opacity='1';item.style.transform='scale(1)';},i*650));},8500);setTimeout(()=>el.remove(),20000);
}
window.addEventListener('onEventReceived',e=>{const d=e.detail||{},m=d.event?.data||d.event||{};if(d.listener==='message'&&String(m.displayName||m.nick||'').toLowerCase()==='latrentaine31'&&String(m.text||m.message||'').trim().toLowerCase()==='!testsingularite')singularQueue('LaTrentaine31',singularGrant('simulation',{},{}));});
function aubQueensVisual(name,lords=false){
const cards=(lords?[87,92,93,94]:[88,89,90,91]).map(getCardByNumber);if(cards.some(c=>!c?.image)){aubNotice('Illustrations indisponibles');return;}
const root=document.createElement('div');root.style.cssText='position:fixed;inset:0;z-index:99999;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff4cf;text-shadow:0 2px 8px #000;font-family:Georgia,serif';
const halo=document.createElement('div');halo.style.cssText='position:absolute;width:75vmin;height:75vmin;border-radius:50%;background:conic-gradient(#168bdc88,#ffc35c88,#9427dc88,#168bdc88);filter:blur(35px);opacity:0';root.append(halo);if(lords)halo.style.background="conic-gradient(#a34cff99,#ff334e99,#26d98899,#a34cff99)";
const title=document.createElement('h1');title.textContent=lords?'✦ FUSION DES SEIGNEURS ✦':'✦ FUSION DES REINES ✦';title.style.cssText='position:relative;font-size:clamp(24px,4vw,60px);margin:0 0 20px';root.append(title);
const stage=document.createElement('div');stage.style.cssText='position:relative;width:90vw;height:57vh;display:flex;align-items:center;justify-content:center';root.append(stage);
const colors=lords?['#a34cff','#ff334e','#26d988']:['#48baff','#ffc36a','#b56bff'];const imgs=cards.slice(0,3).map((c,i)=>{const img=document.createElement('img');img.src=c.image;img.style.cssText=`position:absolute;height:90%;max-width:29%;object-fit:contain;filter:drop-shadow(0 0 20px ${colors[i]});`;stage.append(img);img.animate([{opacity:0,transform:`translateX(${(i-1)*30}vw) scale(.65)`},{opacity:1,transform:`translateX(${(i-1)*27}vw) scale(1)`}],{duration:1200,fill:'forwards'});return img;});
document.body.append(root);halo.animate([{opacity:0,transform:'rotate(0deg) scale(.4)'},{opacity:.8,transform:'rotate(720deg) scale(1)'}],{duration:6500,fill:'forwards'});
setTimeout(()=>imgs.forEach((img,i)=>img.animate([{opacity:1,transform:`translateX(${(i-1)*27}vw) scale(1)`},{opacity:0,transform:'translateX(0) scale(.08) rotate(25deg)'}],{duration:2600,fill:'forwards'})),3200);
setTimeout(()=>{halo.animate([{opacity:.8,transform:'scale(.5)'},{opacity:1,transform:'scale(1.7)'},{opacity:.35,transform:'scale(1)'}],{duration:1800,fill:'forwards'});title.textContent=lords?'✦ LE SEIGNEUR DE LA PERDITION ✦':'✦ LA REINE DES CARTES ✦';const img=document.createElement('img');img.src=cards[3].image;img.style.cssText='height:100%;max-width:85%;object-fit:contain;filter:drop-shadow(0 0 24px #f7d88d)';stage.replaceChildren(img);img.animate([{opacity:0,transform:'scale(.25)',filter:'brightness(3)'},{opacity:1,transform:'scale(1)',filter:'brightness(1) drop-shadow(0 0 24px #f7d88d)'}],{duration:1500,fill:'forwards'});const seal=document.createElement('div');seal.className='aub-royal-seal';const label=document.createElement('span');label.className='aub-seal-name';label.textContent=name;seal.append(label);root.append(seal);},6200);
setTimeout(()=>root.animate([{opacity:1},{opacity:0}],{duration:700,fill:'forwards'}),13800);setTimeout(()=>root.remove(),14500);
}
window.addEventListener('onEventReceived',e=>{const d=e.detail||{},m=d.event?.data||d.event||{};if(d.listener==='message'&&String(m.displayName||m.nick||'').toLowerCase()==='latrentaine31'&&String(m.text||m.message||'').trim().toLowerCase()==='!testfusionreines')aubQueueScene('queens-test',15000,()=>aubQueensVisual('LaTrentaine31'));});
window.addEventListener("onEventReceived",e=>{const d=e.detail||{},m=d.event?.data||d.event||{};if(d.listener==="message"&&String(m.displayName||m.nick||"").toLowerCase()==="latrentaine31"&&String(m.text||m.message||"").trim().toLowerCase()==="!testfusionseigneurs")aubQueueScene("lords-test",15000,()=>aubQueensVisual("LaTrentaine31",true));});
const DIM_KEY='aubergeDimensionV1',DIM_PORTALS=[95,96,97];
const DIM_BOSS={name:'Corsaire Galactique',hp:36000,min:850,max:1250,targets:6,icon:'☠',imageKey:'raidBossGalactiqueImage'};
let dimClassicCycle=0,dimConfirm=null,dimSavoir={},dimBusy=false;
const dimOwn=(c,l,k,id)=>Number(c[k]?.[id]||0)>0||(l[k]||[]).map(Number).includes(id);
function dimAvailable(k,id){return!DIM_PORTALS.some(i=>cosmicOwn(k,i))&&!Object.keys({...revealedCardsByUser,...revealedCountsByUser}).some(u=>cosmicOwn(u,id));}
function dimRoll(k){const n=Math.floor(Math.random()*20);return n<3&&dimAvailable(k,DIM_PORTALS[n])?DIM_PORTALS[n]:0;}
function dimGrant(c,l,k,id){c[k]??={};l[k]??=[];if(!dimOwn(c,l,k,id)){c[k][id]=1;l[k].push(id);}}
function dimRemove(c,l,k,id){delete c[k][id];l[k]=l[k].filter(i=>Number(i)!==id);}
let dimReadQueue=Promise.resolve();
async function dimReadRaw(){let s;try{s=await aubFusionApi().store.get(DIM_KEY);}catch(e){if(!aubExtraIsMissingKey(e))throw e;}return{discoveries:{},voyages:{},initiates:{},series:[],convergences:0,victories:0,travelCount:0,guardian1:0,guardian2:0,gifts:0,sacrifices:0,...s};}
async function dimReadAbsintes(){try{return await aubFusionApi().store.get(AUB_ABSINTE_KEY)||{};}catch(e){if(aubExtraIsMissingKey(e))return{};throw e;}}
async function dimRecoverRaid(st){if(!st.pendingRaid)return st;const next=aubClone(await dimReadAbsintes());for(const k of st.pendingRaid.keys){next[k]??=[];if(!next[k].includes('vaisseau'))next[k].push('vaisseau');}await aubFusionStorage('set',AUB_ABSINTE_KEY,next);const check=await dimReadAbsintes();if(!st.pendingRaid.keys.every(k=>check[k]?.includes('vaisseau')))throw Error('Récompenses galactiques non confirmées');const done={...st};delete done.pendingRaid;await aubFusionStorage('set',DIM_KEY,done);return done;}
function dimRead(){const task=dimReadQueue.catch(()=>{}).then(async()=>dimRecoverRaid(await dimReadRaw()));dimReadQueue=task;return task;}
async function dimTransaction(fn,options={}){const task=aubMutationQueue.catch(()=>{}).then(async()=>{
if(!storeLoaded||isEditorMode||AUB_TEST_SAFE())throw Error('Collections non chargées ou mode test');
if(options.draw)await aubAssertDrawCollections();else await dimAssertStoredCollections(revealedCountsByUser,revealedCardsByUser);
const oldS=await dimRead(),st=aubClone(oldS),oldC=aubClone(revealedCountsByUser),oldL=aubClone(revealedCardsByUser),c=aubClone(oldC),l=aubClone(oldL);
const result=await fn(st,c,l);
if(st.livre)for(const [k,v] of Object.entries(st.livre))if(!Object.hasOwn(oldS.livre||{},k)&&v&&typeof v==='object'&&!Array.isArray(v)&&!Object.keys(v).length)delete st.livre[k];
if(!Object.hasOwn(oldS,'livre')&&st.livre&&!Object.keys(st.livre).length)delete st.livre;
const writes=[['revealedCountsByUser',c,oldC],['revealedCardsByUser',l,oldL],[DIM_KEY,st,oldS]].filter(([,v,old])=>!aubRepairEqual(v,old));
const attempted=[];
try{for(const entry of writes){attempted.push(entry);await aubFusionStorage('set',entry[0],entry[1]);}if(writes.some(([key])=>key===DIM_KEY))await dimVerifyInitiates(st);if(writes.some(([key])=>key!==DIM_KEY))await dimVerifyCollections3427(c,l);}
catch(e){for(const[k,v,old]of attempted.reverse())try{const current=await aubFusionStorage('get',k);if(aubRepairEqual(current,v))await aubFusionStorage('set',k,old);else if(!aubRepairEqual(current,old))console.error('[DIM] restauration refusée : état concurrent',k);}catch(err){console.error('[DIM] restauration',err);}throw e;}
revealedCountsByUser=c;revealedCardsByUser=l;signatureDirty=true;setTimeout(signatureSchedule,1000);return result;});aubMutationQueue=task;return task;}

function aubIndividualSeal(parent,name){parent.classList.add('aub-individual-seal');if(!document.getElementById('aub-individual-seal-style')){const st=document.createElement('style');st.id='aub-individual-seal-style';st.textContent=`.aub-individual-seal .aub-royal-seal {
  box-sizing:border-box !important;
  position:relative !important;
  display:flex !important;
  flex-direction:column !important;
  align-items:center !important;
  justify-content:center !important;
  width:min(440px,92vw) !important;
  max-width:92vw !important;
  min-height:108px !important;
  margin:8px auto 12px !important;
  padding:20px 50px 20px 112px !important;
  background-color:transparent !important;
  background-image:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20800%20190%22%20preserveAspectRatio%3D%22none%22%3E%0A%3Cdefs%3E%0A%20%3ClinearGradient%20id%3D%22gold%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%23fff1b3%22%2F%3E%3Cstop%20offset%3D%22.28%22%20stop-color%3D%22%23f7b94d%22%2F%3E%3Cstop%20offset%3D%22.58%22%20stop-color%3D%22%239a5218%22%2F%3E%3Cstop%20offset%3D%22.78%22%20stop-color%3D%22%23e6a741%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23fff0a5%22%2F%3E%3C%2FlinearGradient%3E%0A%20%3ClinearGradient%20id%3D%22wood%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%235a2c24%22%2F%3E%3Cstop%20offset%3D%22.5%22%20stop-color%3D%22%2327151c%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%234b211d%22%2F%3E%3C%2FlinearGradient%3E%0A%20%3CradialGradient%20id%3D%22gem%22%3E%3Cstop%20stop-color%3D%22%23f3c8ff%22%2F%3E%3Cstop%20offset%3D%22.35%22%20stop-color%3D%22%23d15bff%22%2F%3E%3Cstop%20offset%3D%22.8%22%20stop-color%3D%22%236a16ae%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%232c0b57%22%2F%3E%3C%2FradialGradient%3E%0A%3C%2Fdefs%3E%0A%3C%21--%20carved%20irregular%20silhouette%20--%3E%0A%3Cpath%20d%3D%22M56%2043%20Q91%2016%20150%2028%20Q178%205%20218%2025%20Q350%2020%20382%2010%20L400%200%20418%2010%20Q464%2020%20582%2025%20Q625%205%20650%2028%20Q715%2013%20744%2043%20Q774%2049%20784%2071%20Q792%2092%20779%20110%20Q794%20137%20756%20151%20Q723%20182%20665%20166%20Q635%20186%20598%20164%20Q465%20173%20420%20177%20L400%20190%20380%20177%20Q300%20173%20205%20164%20Q166%20186%20134%20166%20Q77%20182%2043%20151%20Q7%20137%2022%20110%20Q8%2091%2016%2072%20Q24%2048%2056%2043Z%22%20fill%3D%22url%28%23wood%29%22%20stroke%3D%22url%28%23gold%29%22%20stroke-width%3D%2211%22%2F%3E%0A%3Cpath%20d%3D%22M57%2057%20Q94%2030%20154%2043%20Q190%2028%20218%2039%20L375%2028%20400%2016%20425%2028%20582%2039%20Q611%2028%20646%2043%20Q706%2030%20743%2057%20Q767%2078%20761%20109%20Q771%20131%20735%20140%20Q690%20164%20651%20151%20Q614%20166%20590%20152%20L421%20163%20400%20177%20379%20163%20210%20152%20Q180%20166%20148%20151%20Q106%20164%2065%20140%20Q29%20131%2039%20109%20Q31%2077%2057%2057Z%22%20fill%3D%22none%22%20stroke%3D%22%23f1b856%22%20stroke-width%3D%223%22%20opacity%3D%22.85%22%2F%3E%0A%3C%21--%20baroque%20curled%20wings%20on%20both%20sides%20--%3E%0A%3Cg%20fill%3D%22none%22%20stroke%3D%22url%28%23gold%29%22%20stroke-linecap%3D%22round%22%3E%0A%3Cpath%20d%3D%22M58%2099%20Q-10%2032%2050%2018%20Q12%2050%2091%2057%20Q55%2018%20120%209%20Q91%2038%20141%2043%22%20stroke-width%3D%2213%22%2F%3E%0A%3Cpath%20d%3D%22M58%20102%20Q-10%20157%2054%20171%20Q15%20135%2095%20134%20Q63%20174%20123%20180%20Q95%20148%20144%20147%22%20stroke-width%3D%2212%22%2F%3E%0A%3Cpath%20d%3D%22M742%2099%20Q810%2032%20750%2018%20Q788%2050%20709%2057%20Q745%2018%20680%209%20Q709%2038%20659%2043%22%20stroke-width%3D%2213%22%2F%3E%0A%3Cpath%20d%3D%22M742%20102%20Q810%20157%20746%20171%20Q785%20135%20705%20134%20Q737%20174%20677%20180%20Q705%20148%20656%20147%22%20stroke-width%3D%2212%22%2F%3E%0A%3C%2Fg%3E%0A%3C%21--%20purple%20curled%20silk%20accents%20--%3E%0A%3Cg%20fill%3D%22none%22%20stroke%3D%22%238e26b7%22%20stroke-width%3D%2210%22%20opacity%3D%22.88%22%3E%0A%3Cpath%20d%3D%22M84%2030%20Q36%2010%2040%2050%20Q68%2065%2093%2048%22%2F%3E%0A%3Cpath%20d%3D%22M84%20158%20Q36%20179%2040%20140%20Q68%20125%2093%20142%22%2F%3E%0A%3Cpath%20d%3D%22M716%2030%20Q764%2010%20760%2050%20Q732%2065%20707%2048%22%2F%3E%0A%3Cpath%20d%3D%22M716%20158%20Q764%20179%20760%20140%20Q732%20125%20707%20142%22%2F%3E%0A%3C%2Fg%3E%0A%3C%21--%20amethyst%20crests%20--%3E%0A%3Cg%20fill%3D%22url%28%23gem%29%22%20stroke%3D%22url%28%23gold%29%22%20stroke-width%3D%226%22%3E%0A%3Cpath%20d%3D%22M400%201%20L425%2031%20400%2056%20375%2031Z%22%2F%3E%0A%3Cpath%20d%3D%22M400%20137%20L425%20163%20400%20189%20375%20163Z%22%2F%3E%0A%3Cpath%20d%3D%22M39%2078%20L58%2099%2039%20120%2020%2099Z%22%2F%3E%0A%3Cpath%20d%3D%22M761%2078%20L780%2099%20761%20120%20742%2099Z%22%2F%3E%0A%3C%2Fg%3E%0A%3C%21--%20gold%20flourishes%20--%3E%0A%3Cg%20fill%3D%22none%22%20stroke%3D%22%23ffcf74%22%20stroke-width%3D%224%22%20opacity%3D%22.95%22%3E%0A%3Cpath%20d%3D%22M146%2043%20Q173%2016%20202%2044%20Q175%2032%20163%2062%20Q191%2047%20218%2045%22%2F%3E%0A%3Cpath%20d%3D%22M654%2043%20Q627%2016%20598%2044%20Q625%2032%20637%2062%20Q609%2047%20582%2045%22%2F%3E%0A%3Cpath%20d%3D%22M146%20148%20Q173%20175%20202%20148%20Q175%20160%20163%20130%20Q191%20145%20218%20147%22%2F%3E%0A%3Cpath%20d%3D%22M654%20148%20Q627%20175%20598%20148%20Q625%20160%20637%20130%20Q609%20145%20582%20147%22%2F%3E%0A%3C%2Fg%3E%0A%3C%2Fsvg%3E") !important;
  background-position:center !important;
  background-size:100% 100% !important;
  background-repeat:no-repeat !important;
  border:0 !important;
  border-radius:0 !important;
  box-shadow:none !important;
  transform:none !important; transform-origin:top center !important;
  overflow:visible !important;
  color:#ffe6a4 !important;
  text-align:center !important;
  text-shadow:0 2px 3px #160b10,0 0 7px #b25b33 !important;
  animation:none !important;
}
.aub-individual-seal .aub-royal-seal::before {
  content:'🐾' !important;
  position:absolute !important;
  left:42px !important;
  top:50% !important;
  transform:translateY(-50%) !important;
  width:55px !important;
  height:55px !important;
  display:flex !important;
  align-items:center !important;
  justify-content:center !important;
  border:3px ridge #f5ca77 !important;
  border-radius:50% !important;
  background:radial-gradient(circle at 38% 30%,#8434a6,#361143 75%) !important;
  box-shadow:0 0 0 3px #4a2132,0 0 14px #cf6aff99,inset 0 0 8px #e6bb6d !important;
  font:27px/1 sans-serif !important;
}
/* Pseudo seul, comme pour !carte : libellé masqué pour préserver l'espace. */
.aub-individual-seal .aub-royal-seal .aub-seal-label {
  display:none !important;
}
.aub-individual-seal .aub-royal-seal .aub-seal-name {
  display:block !important;
  width:100% !important;
  max-width:100% !important;
  font:bold 26px/1.18 Georgia,serif !important;
  color:#ffe6a4 !important;
  text-align:center !important;
  overflow-wrap:anywhere !important;
  text-shadow:0 2px 3px #160b10,0 0 7px #b25b33 !important;
}

.aub-individual-seal .aub-royal-seal .aub-seal-name {white-space:normal!important;overflow-wrap:anywhere!important;font-size:26px!important;}`;document.head.append(st);}const n=document.createElement('div');n.className='aub-royal-seal';const label=document.createElement('span');label.className='aub-seal-name';label.textContent=name; n.append(label);parent.append(n);return n;}
window.aubIndividualSeal=aubIndividualSeal;
const AUB_NEW_TRAVEL_DEMO=[{"id": "evo-pikenpousse", "name": "Pikenpousse", "stage": 1, "rarity": "commune", "types": ["Plante"], "att": 2, "mana": 1, "defense": 3, "image": "https://latrentaine31.github.io/tcg-auberge-dev/evolution/images/creatures/pikenpousse.webp", "obtention": ["tirage", "starter"], "publicNumber": "E028"}, {"id": "evo-pikenflore", "name": "Pikenflore", "stage": 2, "rarity": "rare", "types": ["Plante"], "att": 4, "mana": 2, "defense": 6, "image": "https://latrentaine31.github.io/tcg-auberge-dev/evolution/images/creatures/pikenflore.webp", "obtention": ["evolution"], "publicNumber": "E029"}];
function aubNewTravelPreview(kind,name,ms=10000,rewards=null){
const config={origine:['LE SANCTUAIRE DES ORIGINES','#142f29','#a9e7ad'],citadelle:['LA CITADELLE DES COURONNES','#29243d','#e9c27a'],ruines:['LES RUINES DE LA PREMIÈRE AUBERGE','#392c25','#ffc98b']}[kind];
const root=document.createElement('div');root.style.cssText='position:fixed;inset:0;z-index:99990;pointer-events:none;display:grid;place-items:center;background:transparent!important';const panel=document.createElement('div');panel.style.cssText=`position:relative;width:min(88vw,900px);height:min(78vh,600px);overflow:visible;background:transparent!important;border:0;box-shadow:none`;root.id='aub-travel-v353';
const shadow=root.attachShadow({mode:'open'});
const reset=document.createElement('style');reset.textContent=`:host{all:initial!important;position:fixed!important;inset:0!important;z-index:99990!important;display:grid!important;place-items:center!important;pointer-events:none!important;background:none!important;border:0!important;box-shadow:none!important} :host::before,:host::after{content:none!important} *,*::before,*::after{box-sizing:border-box} div,svg,h1,img{background:transparent;border:0;box-shadow:none} svg{display:block} `;shadow.append(reset,panel);
const trees=[90,155,565,630].map((x,i)=>`<g><path d="M${x-30} 425 Q${x+5} 340 ${x-5} 190 L${x-18} 115 L${x+8} 160 Q${x+25} 280 ${x+20} 385 L${x+48} 430 L${x+8} 416 L${x-42} 438Z" fill="#304b39" stroke="#79916b" stroke-width="2"/><path d="M${x} 220q-55 -35 -55 -90m55 65q45 -40 48 -85" fill="none" stroke="#536e48" stroke-width="9" stroke-linecap="round"/>${Array.from({length:12},(_,j)=>`<ellipse cx="${x+Math.sin(j*2.4)*48}" cy="${105+j%4*22}" rx="${19+j%3*7}" ry="13" fill="${['#315d42','#467a4d','#71915b'][j%3]}" transform="rotate(${j*27} ${x+Math.sin(j*2.4)*48} ${105+j%4*22})"/>`).join('')}</g>`).join('');
const tower=x=>`<g><path d="M${x} 420V150h100v270l-15 12h-70Z" fill="#655b70" stroke="#bca58b" stroke-width="2"/><path d="M${x-10} 150V125h25v12h20v-12h25v12h20v-12h30v25Z" fill="#95859a" stroke="#e9c27a"/><path d="M${x+37} 205v-24q13 -25 26 0v24Z" fill="#f1ca83"/>${Array.from({length:8},(_,j)=>`<path d="M${x+4} ${230+j*22}h92m-${j%2?25:55} 0v20" stroke="#41394b" fill="none"/>`).join('')}<path d="M${x+22} 225h56v85l-28 18-28-18Z" fill="#59316e" stroke="#d7b16b"/><path d="M${x+34} 260l4-16 12 10 12-10 4 16-4 12h-24Z" fill="#e9c27a"/></g>`;
const art=kind==='origine'?`${trees}<ellipse cx="360" cy="418" rx="188" ry="34" fill="#356b60" stroke="#91d5b4" stroke-width="3"/>${[0,1,2].map(i=>`<ellipse cx="360" cy="418" rx="${70+i*40}" ry="${12+i*7}" fill="none" stroke="#b3f4d0"><animate attributeName="opacity" values=".2;.8;.2" dur="4s" begin="${i}s" repeatCount="indefinite"/></ellipse>`).join('')}<path d="M220 390V210Q220 95 360 85Q500 95 500 210V390" fill="none" stroke="#475c4c" stroke-width="34"/><path d="M220 390V210Q220 95 360 85Q500 95 500 210V390" fill="none" stroke="#a0ae86" stroke-width="23" stroke-dasharray="29 4"/><path d="M205 385q55 -90 0 -155t40 -90m270 245q-55 -90 0 -155t-40 -90" fill="none" stroke="#75a65b" stroke-width="7"/>`:kind==='citadelle'?`${tower(75)}${tower(545)}<path d="M175 400V260h38v-22h30v22h35v-22h30v22H412v-22h30v22h35v-22h30v22h38v140H435V310Q360 215 285 310v90Z" fill="#706478" stroke="#bfa58a" stroke-width="2"/><path d="M285 400V310Q360 215 435 310V400" fill="none" stroke="#c6a37a" stroke-width="13"/><path d="M360 105V32" stroke="#d7b16b" stroke-width="4"/><path d="M360 35q45 -14 95 8l-12 26q-42 -20 -83 -4Z" fill="#733d82" stroke="#e9c27a"><animate attributeName="d" values="M360 35q45 -14 95 8l-12 26q-42 -20 -83 -4Z;M360 35q45 10 95 -4l-12 26q-42 10 -83 8Z;M360 35q45 -14 95 8l-12 26q-42 -20 -83 -4Z" dur="5s" repeatCount="indefinite"/></path>`:`<path d="M70 420V260l35 -18 25 15 30 -40 35 15 25 -45 35 25V420l-40 12-55 -10-45 12Z M465 420V225l35 -35 40 25 30 -40 35 35 45 12V420l-55 12-45 -10-45 12Z" fill="#80715f" stroke="#b29a7a" stroke-width="2"/>${[80,475].map(x=>Array.from({length:7},(_,i)=>`<path d="M${x} ${275+i*20}h165m-${i%2?45:85} 0v20" fill="none" stroke="#51473c"/>`).join('')).join('')}<path d="M220 420V180L360 70l130 105v245M220 180l-45 35m185 -145 25 20m105 85 35 25" fill="none" stroke="#6e4a32" stroke-width="14" stroke-linecap="round"/><g><path d="M160 180h75m-60 0v25m45 -25v25" stroke="#b49a70" stroke-width="3"/><path d="M155 205h85l-5 40h-75Z" fill="#62432c" stroke="#d2aa70"/><text x="197" y="229" text-anchor="middle" font-size="12" fill="#f9d99d">AUBERGE</text><animateTransform attributeName="transform" type="rotate" values="-3 197 180;3 197 180;-3 197 180" dur="5s" repeatCount="indefinite"/></g><ellipse cx="360" cy="423" rx="65" ry="12" fill="#55443a"/><path d="M320 420q-40 -45 5 -95q-5 45 30 25q35 -30 25 -65q65 90 15 135Z" fill="#e6a14f"><animate attributeName="opacity" values=".75;1;.85;.75" dur="2.5s" repeatCount="indefinite"/></path><path d="M345 420q-15 -25 20 -65q35 45 10 65Z" fill="#ffe0a0"/>`;
panel.innerHTML=`<svg viewBox="0 0 720 480" preserveAspectRatio="xMidYMid meet" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible;background:transparent!important"><defs><radialGradient id="aubNewGlow"><stop stop-color="${config[2]}" stop-opacity=".55"/><stop offset="1" stop-color="${config[1]}" stop-opacity="0"/></radialGradient></defs>${art}${Array.from({length:45},(_,i)=>`<circle cx="${(i*137)%720}" cy="${(i*73)%480}" r="${1+i%3}" fill="${config[2]}" opacity=".6"><animate attributeName="opacity" values=".15;.8;.15" dur="${3+i%5}s" repeatCount="indefinite"/><animateTransform attributeName="transform" type="translate" values="0 0;8 -25;0 0" dur="${5+i%4}s" repeatCount="indefinite"/></circle>`).join('')}</svg>`;
const content=document.createElement('div');content.style.cssText='position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;text-align:center;color:#fff0d2;text-shadow:0 2px 6px black;font-family:Georgia';panel.append(content);const h=document.createElement('h1');h.style.cssText='font-size:clamp(20px,3vw,40px);margin:0';h.textContent=config[0];content.append(h);const row=document.createElement('div');row.style.cssText='display:flex;gap:18px;justify-content:center;align-items:center;min-height:45%;opacity:0';content.append(row);const demos=rewards??(kind==='origine'?AUB_NEW_TRAVEL_DEMO:kind==='citadelle'?[getCardByNumber(117),getCardByNumber(118)]:[getCardByNumber(16)]);for(const c of demos.filter(Boolean)){const img=document.createElement('img');img.src=c.image;img.alt=c.name;img.style.cssText=`height:min(48vh,380px);max-width:38vw;object-fit:contain;filter:drop-shadow(0 0 14px ${config[2]})`;row.append(img);}const seal=aubIndividualSeal(content,name);const sealCSS=Array.from(document.querySelectorAll('style')).find(st=>st.textContent.includes('.aub-individual-seal .aub-royal-seal::before'));if(sealCSS){const local=document.createElement('style');local.textContent=sealCSS.textContent;shadow.append(local);}const note=document.createElement('div');note.textContent=rewards?'':'MODE TEST · aucune récompense attribuée';content.append(note);document.body.append(root);console.info("[TCG V3.53.0] SVG isolé",kind);panel.animate([{opacity:0,transform:'scale(.96)'},{opacity:1,transform:'scale(1)'}],{duration:900,fill:'forwards'});setTimeout(()=>row.animate([{opacity:0,transform:'translateY(20px) scale(.9)'},{opacity:1,transform:'translateY(0) scale(1)'}],{duration:1400,easing:"ease-out",fill:'forwards'}),2800);setTimeout(()=>root.remove(),ms);}

function dimVisual(title,name,ids,ms){
if(title==='LA FUSION DE L’AVENTA'){aventaDemo(name).catch(err=>{console.error('Aventa TEST',err);document.getElementById('aub-aventa-test')?.remove();dimVisual('AVENTA · ERREUR TEST',String(err.message||err),[],5000);});return;}
const root=document.createElement('div');root.className='dim-scene dim-cinematic';root.style.cssText='position:fixed;inset:0;z-index:99990;pointer-events:none;overflow:hidden;display:grid;place-items:center;animation:none';
const canvas=document.createElement('canvas');canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%';root.append(canvas);
const content=document.createElement('div');content.style.cssText='position:relative;display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center;max-width:95%;opacity:0;transition:opacity .8s';root.append(content);
const h=document.createElement('h1');h.style.cssText='margin:0;color:#ffe5a0;font:700 clamp(24px,4vw,58px) EB Garamond,Georgia,serif;text-shadow:0 3px 8px black,0 0 24px #a88aff';content.append(h);
const row=document.createElement('div');row.style.cssText='display:flex;gap:12px;justify-content:center;align-items:center';content.append(row);
const n=document.createElement('div');n.style.cssText='color:#ffe6ad;background:linear-gradient(120deg,#21102f,#563078,#21102f);border:2px solid #d5ad65;border-radius:20px;padding:8px 24px;font:700 23px Georgia;text-shadow:0 2px 4px black';n.textContent=name;content.append(n);
if(title.includes('NAUFRAGE')&&ids.includes('vaisseau')){root.id='aub-galactic-reward';n.removeAttribute('style');n.className='aub-royal-seal';const label=document.createElement('span');label.className='aub-seal-name';label.textContent=name;n.replaceChildren(label);}
const mode=title.includes('PORTAIL')?({95:'clock',96:'stars',97:'vortex'}[ids[0]]||'vortex'):title.includes('ALIGNEMENT')?'orbit':title.includes('DÉCHIRURE')?'tear':title.includes('TRÉSORS')?'eyes':title.includes('IMPLOSION')?'collapse':title.includes('TRAVERSÉE')?'tunnel':title.includes('AUBERGE')?'inn':title.includes('BIBLIOTHÈQUE')?'books':title.includes('VILLAGE DE NOËL')?'noel':title.includes('SANCTUAIRE DU TEMPS')?'time':title.includes('GARE DE L’INCONNU')?'station':title.includes('AUTEL')?'altar':title.includes('PACTE')?'pact':title.includes('NAUFRAGE')?'ship':title.includes('CONVERGENCE')?'triangle':'stars';
const compact=['noel','time','station'].includes(mode);
if(compact){
root.classList.add('dim-new-travel');
content.style.gap='8px';content.style.transform='scale(.56)';content.style.maxWidth='none';content.style.width='max-content';
h.style.whiteSpace='nowrap';h.style.fontSize='clamp(22px,3.5vw,50px)';
h.style.textShadow='0 2px 5px #000,0 0 12px #000,0 0 20px #c7a568';
const sealStyle=document.createElement('style');sealStyle.textContent=`.dim-new-travel .aub-royal-seal {
  box-sizing:border-box !important;
  position:relative !important;
  display:flex !important;
  flex-direction:column !important;
  align-items:center !important;
  justify-content:center !important;
  width:min(440px,92vw) !important;
  max-width:92vw !important;
  min-height:108px !important;
  margin:8px auto 12px !important;
  padding:20px 50px 20px 112px !important;
  background-color:transparent !important;
  background-image:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20800%20190%22%20preserveAspectRatio%3D%22none%22%3E%0A%3Cdefs%3E%0A%20%3ClinearGradient%20id%3D%22gold%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%23fff1b3%22%2F%3E%3Cstop%20offset%3D%22.28%22%20stop-color%3D%22%23f7b94d%22%2F%3E%3Cstop%20offset%3D%22.58%22%20stop-color%3D%22%239a5218%22%2F%3E%3Cstop%20offset%3D%22.78%22%20stop-color%3D%22%23e6a741%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23fff0a5%22%2F%3E%3C%2FlinearGradient%3E%0A%20%3ClinearGradient%20id%3D%22wood%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%235a2c24%22%2F%3E%3Cstop%20offset%3D%22.5%22%20stop-color%3D%22%2327151c%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%234b211d%22%2F%3E%3C%2FlinearGradient%3E%0A%20%3CradialGradient%20id%3D%22gem%22%3E%3Cstop%20stop-color%3D%22%23f3c8ff%22%2F%3E%3Cstop%20offset%3D%22.35%22%20stop-color%3D%22%23d15bff%22%2F%3E%3Cstop%20offset%3D%22.8%22%20stop-color%3D%22%236a16ae%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%232c0b57%22%2F%3E%3C%2FradialGradient%3E%0A%3C%2Fdefs%3E%0A%3C%21--%20carved%20irregular%20silhouette%20--%3E%0A%3Cpath%20d%3D%22M56%2043%20Q91%2016%20150%2028%20Q178%205%20218%2025%20Q350%2020%20382%2010%20L400%200%20418%2010%20Q464%2020%20582%2025%20Q625%205%20650%2028%20Q715%2013%20744%2043%20Q774%2049%20784%2071%20Q792%2092%20779%20110%20Q794%20137%20756%20151%20Q723%20182%20665%20166%20Q635%20186%20598%20164%20Q465%20173%20420%20177%20L400%20190%20380%20177%20Q300%20173%20205%20164%20Q166%20186%20134%20166%20Q77%20182%2043%20151%20Q7%20137%2022%20110%20Q8%2091%2016%2072%20Q24%2048%2056%2043Z%22%20fill%3D%22url%28%23wood%29%22%20stroke%3D%22url%28%23gold%29%22%20stroke-width%3D%2211%22%2F%3E%0A%3Cpath%20d%3D%22M57%2057%20Q94%2030%20154%2043%20Q190%2028%20218%2039%20L375%2028%20400%2016%20425%2028%20582%2039%20Q611%2028%20646%2043%20Q706%2030%20743%2057%20Q767%2078%20761%20109%20Q771%20131%20735%20140%20Q690%20164%20651%20151%20Q614%20166%20590%20152%20L421%20163%20400%20177%20379%20163%20210%20152%20Q180%20166%20148%20151%20Q106%20164%2065%20140%20Q29%20131%2039%20109%20Q31%2077%2057%2057Z%22%20fill%3D%22none%22%20stroke%3D%22%23f1b856%22%20stroke-width%3D%223%22%20opacity%3D%22.85%22%2F%3E%0A%3C%21--%20baroque%20curled%20wings%20on%20both%20sides%20--%3E%0A%3Cg%20fill%3D%22none%22%20stroke%3D%22url%28%23gold%29%22%20stroke-linecap%3D%22round%22%3E%0A%3Cpath%20d%3D%22M58%2099%20Q-10%2032%2050%2018%20Q12%2050%2091%2057%20Q55%2018%20120%209%20Q91%2038%20141%2043%22%20stroke-width%3D%2213%22%2F%3E%0A%3Cpath%20d%3D%22M58%20102%20Q-10%20157%2054%20171%20Q15%20135%2095%20134%20Q63%20174%20123%20180%20Q95%20148%20144%20147%22%20stroke-width%3D%2212%22%2F%3E%0A%3Cpath%20d%3D%22M742%2099%20Q810%2032%20750%2018%20Q788%2050%20709%2057%20Q745%2018%20680%209%20Q709%2038%20659%2043%22%20stroke-width%3D%2213%22%2F%3E%0A%3Cpath%20d%3D%22M742%20102%20Q810%20157%20746%20171%20Q785%20135%20705%20134%20Q737%20174%20677%20180%20Q705%20148%20656%20147%22%20stroke-width%3D%2212%22%2F%3E%0A%3C%2Fg%3E%0A%3C%21--%20purple%20curled%20silk%20accents%20--%3E%0A%3Cg%20fill%3D%22none%22%20stroke%3D%22%238e26b7%22%20stroke-width%3D%2210%22%20opacity%3D%22.88%22%3E%0A%3Cpath%20d%3D%22M84%2030%20Q36%2010%2040%2050%20Q68%2065%2093%2048%22%2F%3E%0A%3Cpath%20d%3D%22M84%20158%20Q36%20179%2040%20140%20Q68%20125%2093%20142%22%2F%3E%0A%3Cpath%20d%3D%22M716%2030%20Q764%2010%20760%2050%20Q732%2065%20707%2048%22%2F%3E%0A%3Cpath%20d%3D%22M716%20158%20Q764%20179%20760%20140%20Q732%20125%20707%20142%22%2F%3E%0A%3C%2Fg%3E%0A%3C%21--%20amethyst%20crests%20--%3E%0A%3Cg%20fill%3D%22url%28%23gem%29%22%20stroke%3D%22url%28%23gold%29%22%20stroke-width%3D%226%22%3E%0A%3Cpath%20d%3D%22M400%201%20L425%2031%20400%2056%20375%2031Z%22%2F%3E%0A%3Cpath%20d%3D%22M400%20137%20L425%20163%20400%20189%20375%20163Z%22%2F%3E%0A%3Cpath%20d%3D%22M39%2078%20L58%2099%2039%20120%2020%2099Z%22%2F%3E%0A%3Cpath%20d%3D%22M761%2078%20L780%2099%20761%20120%20742%2099Z%22%2F%3E%0A%3C%2Fg%3E%0A%3C%21--%20gold%20flourishes%20--%3E%0A%3Cg%20fill%3D%22none%22%20stroke%3D%22%23ffcf74%22%20stroke-width%3D%224%22%20opacity%3D%22.95%22%3E%0A%3Cpath%20d%3D%22M146%2043%20Q173%2016%20202%2044%20Q175%2032%20163%2062%20Q191%2047%20218%2045%22%2F%3E%0A%3Cpath%20d%3D%22M654%2043%20Q627%2016%20598%2044%20Q625%2032%20637%2062%20Q609%2047%20582%2045%22%2F%3E%0A%3Cpath%20d%3D%22M146%20148%20Q173%20175%20202%20148%20Q175%20160%20163%20130%20Q191%20145%20218%20147%22%2F%3E%0A%3Cpath%20d%3D%22M654%20148%20Q627%20175%20598%20148%20Q625%20160%20637%20130%20Q609%20145%20582%20147%22%2F%3E%0A%3C%2Fg%3E%0A%3C%2Fsvg%3E") !important;
  background-position:center !important;
  background-size:100% 100% !important;
  background-repeat:no-repeat !important;
  border:0 !important;
  border-radius:0 !important;
  box-shadow:none !important;
  transform:scale(1.3) !important; transform-origin:top center !important;
  overflow:visible !important;
  color:#ffe6a4 !important;
  text-align:center !important;
  text-shadow:0 2px 3px #160b10,0 0 7px #b25b33 !important;
  animation:none !important;
}
.dim-new-travel .aub-royal-seal::before {
  content:'🐾' !important;
  position:absolute !important;
  left:42px !important;
  top:50% !important;
  transform:translateY(-50%) !important;
  width:55px !important;
  height:55px !important;
  display:flex !important;
  align-items:center !important;
  justify-content:center !important;
  border:3px ridge #f5ca77 !important;
  border-radius:50% !important;
  background:radial-gradient(circle at 38% 30%,#8434a6,#361143 75%) !important;
  box-shadow:0 0 0 3px #4a2132,0 0 14px #cf6aff99,inset 0 0 8px #e6bb6d !important;
  font:27px/1 sans-serif !important;
}
/* Pseudo seul, comme pour !carte : libellé masqué pour préserver l'espace. */
.dim-new-travel .aub-royal-seal .aub-seal-label {
  display:none !important;
}
.dim-new-travel .aub-royal-seal .aub-seal-name {
  display:block !important;
  width:100% !important;
  max-width:100% !important;
  font:bold 26px/1.18 Georgia,serif !important;
  color:#ffe6a4 !important;
  text-align:center !important;
  overflow-wrap:anywhere !important;
  text-shadow:0 2px 3px #160b10,0 0 7px #b25b33 !important;
}

.dim-new-travel .aub-royal-seal .aub-seal-name {white-space:nowrap!important;overflow-wrap:normal!important;font-size:26px!important;}`;root.append(sealStyle);
n.removeAttribute('style');n.className='aub-royal-seal';const label=document.createElement('span');label.className='aub-seal-name';label.textContent=name.split(' · ')[0];n.replaceChildren(label);
const status=name.split(' · ').slice(1).join(' · ');if(status){const note=document.createElement('div');note.textContent=status;note.style.cssText='height:22px;line-height:22px;font:700 25.65px/22px Georgia;color:#ffe5a0;text-shadow:0 2px 5px #000;white-space:nowrap;transform:translateY(33px)';content.append(note);}
}
if(!compact&&['tunnel','inn','books','altar','clock','stars','vortex','pact'].includes(mode)&&(/TRAVERSÉE|AUBERGE COSMIQUE|BIBLIOTHÈQUE|AUTEL|PORTAIL DÉCOUVERT|PACTE DU SAVOIR/.test(title))){const [player,...notes]=String(name).split(' · ');n.remove();aubIndividualSeal(content,player);if(notes.length){const note=document.createElement('div');note.textContent=notes.join(' · ');note.style.cssText='font:bold 23px Georgia;color:#ffe5a0;text-shadow:0 2px 5px black';content.append(note);}}
dimSound(title.includes('VICTOIRE')?'victory':mode,ms);
const labels={clock:'FAILLE TEMPORELLE',stars:ids[0]===96?'CONSTELLATION':title,vortex:'VORTEX COSMIQUE',ship:'LE NAUFRAGE SPECTRAL'};h.textContent=labels[mode]||title;
const palette={clock:['#8adfff','#ffd478'],stars:['#fff3c0','#ffffff'],vortex:['#ff526f','#b36aff'],inn:['#a47aff','#ffcf75'],books:['#82dfff','#e9c27a'],altar:['#65ffbc','#ffe18b'],ship:['#67e9ff','#a77aff']};const colors=palette[mode]||['#a98aff','#64e9ff'];
const images=ids.map(id=>{const img=document.createElement('img');img.src=id==='vaisseau'?fieldData.aubAbsinte6Image:fieldData[`card${id}Image`]||'';img.style.cssText='height: min(52vh,480px);width:min(27vw,330px);object-fit:contain;filter:drop-shadow(0 0 22px '+colors[0]+');';if(compact){img.style.width='min(27vw,330px)';img.style.height='min(52vh,480px)';img.style.flex='0 0 auto';}row.append(img);return img;});
document.body.append(root);const w=canvas.width=root.clientWidth||innerWidth,hg=canvas.height=root.clientHeight||innerHeight,g=canvas.getContext('2d'),x=w/2,y=hg/2,R=Math.min(w,hg)*.43*(compact?.56:1),start=performance.now();let frame;
const pts=Array.from({length:220},(_,i)=>({a:Math.random()*6.283,r:Math.random(),z:Math.random(),i}));
function line(a,b,c,d,col,width=2){g.strokeStyle=col;g.lineWidth=width;g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke();}
function ring(r,angle=0,flat=1){g.beginPath();g.ellipse(x,y,Math.max(1,r),Math.max(1,r*flat),angle,0,Math.PI*2);g.stroke();}
function draw(now){if(!root.isConnected)return;const t=(now-start)/1000,D=ms/1000,q=t/D;if(q>=1)return;g.clearRect(0,0,w,hg);const fade=Math.min(1,t/.5,(D-t)/.6);g.globalAlpha=fade;g.shadowBlur=14;g.shadowColor=colors[0];
if(compact)canvas.style.opacity=String(q>.65?Math.max(.22,1-(q-.65)*3):1);
const reveal=['noel','time','station'].includes(mode)?.65:mode==='tunnel'?0:mode==='orbit'?.12:mode==='pact'?.12:.35;content.style.opacity=q>reveal&&q<.96?'1':'0';
for(const p of pts){let a=p.a+t*.25,r=R*p.r;if(mode==='vortex'||mode==='orbit'){a+=p.r*7+t*(1+q);r*=mode==='orbit'?1-q*.8:1;}if(mode==='tunnel')r=R*((p.r+t*.6)%1)**2*2;if(mode==='collapse')r*=1-q;if(mode==='altar')a=p.a;g.fillStyle=colors[p.i%2];g.globalAlpha=fade*(.25+p.z*.6);const px=x+Math.cos(a)*r,py=y+Math.sin(a)*r*.8;g.beginPath();g.arc(px,py,1+p.z*2,0,6.283);g.fill();if(mode==='tunnel')line(px,py,x+(px-x)*.83,y+(py-y)*.83,colors[p.i%2],1);}
g.globalAlpha=fade*.7;g.strokeStyle=colors[1];g.lineWidth=2;
if(['clock','vortex','orbit','tunnel','collapse','pact'].includes(mode)){for(let i=1;i<=5;i++){let r=R*i/5;if(mode==='collapse')r*=1-q;if(mode==='tunnel')r*=((q*4+i/5)%1)+.15;ring(r,t*.3+i*.4,mode==='clock'?1:.55);}if(mode==='clock'){for(let i=0;i<12;i++){const a=i*Math.PI/6+t*.15;line(x+Math.cos(a)*R*.86,y+Math.sin(a)*R*.86,x+Math.cos(a)*R,y+Math.sin(a)*R,colors[1],3);}}}
if(mode==='stars'||mode==='triangle'){const count=mode==='triangle'?3:7;for(let i=0;i<count;i++){const a=i*6.283/count-Math.PI/2,b=(i+1)*6.283/count-Math.PI/2;line(x+Math.cos(a)*R*.8,y+Math.sin(a)*R*.8,x+Math.cos(b)*R*.8,y+Math.sin(b)*R*.8,colors[1]);}}
if(mode==='tear'){for(let j=0;j<3;j++){g.beginPath();g.moveTo(x,y-R);for(let i=0;i<=12;i++)g.lineTo(x+Math.sin(i*2.7+j)*R*.12*Math.sin(i*Math.PI/12),y-R+i*R/6);g.strokeStyle=colors[j%2];g.lineWidth=3+j*2;g.stroke();}}
if(mode==='eyes'){for(const k of[-1,1]){g.fillStyle=colors[0];g.beginPath();g.ellipse(x+k*R*.32,y-R*.25,R*.12,R*.035*(.6+.4*Math.sin(t*3)),k*.2,0,6.283);g.fill();}}
if(mode==='altar'){const grad=g.createLinearGradient(x,y-R,x,y+R);grad.addColorStop(0,'#ffe9a000');grad.addColorStop(.7,'#ffe9a077');grad.addColorStop(1,'#65ffbc00');g.fillStyle=grad;g.fillRect(x-R*.12,y-R,R*.24,R*2);g.fillStyle='#594d55';g.fillRect(x-R*.3,y+R*.65,R*.6,R*.12);}
if(mode==='inn'){g.fillStyle='#33243d';g.beginPath();g.ellipse(x,y+R*.5,R*.48,R*.15,0,0,6.283);g.fill();g.fillRect(x-R*.28,y-R*.1,R*.56,R*.6);g.beginPath();g.moveTo(x-R*.35,y-R*.1);g.lineTo(x,y-R*.48);g.lineTo(x+R*.35,y-R*.1);g.fill();g.fillStyle='#ffcf75';for(let i=-1;i<=1;i++)g.fillRect(x+i*R*.16-R*.04,y+R*.08,R*.08,R*.13);}
if(['noel','time','station'].includes(mode)){
g.save();g.translate(x,y);g.scale(R/250,R/250);g.shadowBlur=0;g.globalAlpha=fade*(q>.65?Math.max(.15,1-(q-.65)*4):1);
const rect=(a,b,c,d,col)=>{const gr=g.createLinearGradient(a,b,a+c,b+d);gr.addColorStop(0,col);gr.addColorStop(1,col);g.fillStyle=gr;g.fillRect(a,b,c,d);g.strokeStyle='#e7c68b44';g.lineWidth=.8;g.strokeRect(a+.5,b+.5,c-1,d-1);};
const poly=(pts,col)=>{g.fillStyle=col;g.beginPath();pts.forEach(([a,b],i)=>i?g.lineTo(a,b):g.moveTo(a,b));g.closePath();g.fill();};
const disk=(a,b,r,col)=>{g.fillStyle=col;g.beginPath();g.arc(a,b,r,0,Math.PI*2);g.fill();};
const stroke=(a,b,c,d,col,ww=2)=>{g.strokeStyle=col;g.lineWidth=ww;g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke();};
const text=(str,a,b,size,col)=>{g.font=`bold ${size}px Georgia`;g.textAlign='center';g.fillStyle=col;g.fillText(str,a,b);};
const bg=g.createRadialGradient(0,0,20,0,0,330);bg.addColorStop(0,mode==='noel'?'#142e4b66':'#35244477');bg.addColorStop(1,'#00000000');g.fillStyle=bg;g.fillRect(-360,-330,720,660);
for(const p of pts.slice(0,90))disk((p.r-.5)*710,(p.z-.5)*420,1+p.r,'#d7c7ed');
if(mode==='noel'){
g.shadowColor='#ffe4a0';g.shadowBlur=18;disk(265,-155,25,'#f8e6c1');g.shadowBlur=0;
poly([[-330,85],[-240,-105],[-100,45],[20,-85],[160,50],[290,-115],[340,85],[160,105],[-160,105]],'#435b78');
poly([[-290,-12],[-240,-105],[-172,-32],[-222,-49],[-240,-65],[-255,-37]],'#b9d1e5');poly([[245,-35],[290,-115],[321,-25],[290,-60],[277,-45]],'#c5d9ea');
const snowbank=g.createRadialGradient(0,90,25,0,90,340);snowbank.addColorStop(0,'#c7dce5bb');snowbank.addColorStop(1,'#dcebf600');g.fillStyle=snowbank;g.beginPath();g.ellipse(0,100,340,43,0,0,Math.PI*2);g.fill();
for(const[a,b,k]of[[-280,90,1],[-155,65,.75],[155,65,.75],[275,95,1]]){g.save();g.translate(a,b);g.scale(k,k);rect(-47,-75,94,75,'#573b40');rect(22,-115,15,45,'#65464c');poly([[-60,-72],[0,-133],[60,-72]],'#4d3546');poly([[-60,-74],[0,-138],[60,-74],[44,-76],[0,-121],[-44,-76]],'#d9e8ef');rect(-12,-34,24,34,'#473040');for(const z of[-35,19]){rect(z,-56,18,24,'#ffce78');stroke(z+9,-56,z+9,-32,'#73533d');stroke(z,-44,z+18,-44,'#73533d');}g.restore();}
rect(-9,38,18,55,'#73503a');for(let i=0;i<3;i++){const a=35+i*24,b=-145+i*55;poly([[0,b],[-a,b+95],[a,b+95]],['#1c5944','#21684c','#29785a'][i]);stroke(-a*.8,b+83,a*.8,b+83,'#d9ecee',4);}for(let i=0;i<24;i++){const b=-90+i*6,a=Math.sin(i*9)*(25+i*2);g.globalAlpha=fade*(.6+.4*Math.sin(t*4+i));disk(a,b,3.8,['#ffce72','#ff627a','#a4e7ff'][i%3]);}g.globalAlpha=fade;disk(0,-147,9,'#ffe19a');
const drop=Math.max(0,1-t/2);g.save();g.translate(0,135-drop*180);rect(-35,-30,70,55,'#b52e43');rect(-6,-30,12,55,'#f1c96e');g.save();const open=Math.max(0,Math.min(1,(q-.43)*8));g.translate(open*45,-open*70);g.rotate(open*.2);rect(-41,-39,82,15,'#e34d59');rect(-6,-39,12,15,'#f1c96e');g.restore();if(open){g.globalAlpha=fade*open*.6;disk(0,-25,55+Math.sin(t*6)*8,'#ffe4a0');}g.restore();g.globalAlpha=fade;for(const p of pts.slice(0,100)){const sx=(p.r-.5)*720,sy=((p.z*440+t*(35+p.r*40))%440)-220;g.globalAlpha=fade*Math.max(0,1-Math.hypot(sx/370,sy/245))*.85;disk(sx,sy,1+p.r*2,'#ffffff');}g.globalAlpha=fade;
}else if(mode==='time'){
for(const a of[-300,-210,210,300]){rect(a-22,-155,44,310,'#51445d');rect(a-30,-160,60,12,'#b89b70');rect(a-30,150,60,12,'#b89b70');}
for(const[a,b,r]of[[-190,60,47],[190,60,55]]){g.save();g.translate(a,b);g.rotate(-t*.45);disk(0,0,r,'#b29668');for(let i=0;i<12;i++){g.rotate(Math.PI/6);rect(-6,-r-6,12,14,'#b29668');}disk(0,0,r*.65,'#30263e');stroke(-r*.6,0,r*.6,0,'#b29668',8);stroke(0,-r*.6,0,r*.6,'#b29668',8);g.restore();}
disk(0,-15,132,'#19182e');g.strokeStyle='#c9a76e';g.lineWidth=4;g.beginPath();g.arc(0,-15,132,0,Math.PI*2);g.stroke();for(let i=0;i<12;i++){const a=i*Math.PI/6;text(['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'][i],Math.sin(a)*110,-10-Math.cos(a)*110,14,'#e7c583');}g.save();g.translate(0,-15);g.rotate(-t*1.6);stroke(0,0,0,-94,'#e5bf75',4);stroke(0,0,65,0,'#e5bf75',5);g.restore();
g.strokeStyle='#d5c6ef';g.lineWidth=3;g.beginPath();g.moveTo(-50,-90);g.bezierCurveTo(-50,-45,50,5,50,80);g.lineTo(-50,80);g.bezierCurveTo(-50,5,50,-45,50,-90);g.closePath();g.stroke();poly([[-42,-80],[42,-80],[0,-23]],'#e3b970');poly([[-42,75],[0,42],[42,75]],'#e3b970');for(let i=0;i<18;i++)disk(Math.sin(i*7)*4,65-((t*55+i*9)%140),2,'#ffe4a0');rect(-60,-100,120,12,'#c7a46d');rect(-60,80,120,12,'#c7a46d');
}else{
disk(270,0,100,'#7047ad');disk(270,0,78+Math.sin(t*3)*6,'#251a45');rect(-360,-130,540,20,'#967956');for(const a of[-300,-100,100]){rect(a,-110,10,220,'#77647a');rect(a-5,-90,20,25,'#f6d18b');}rect(-140,-100,210,52,'#171725');text('PROCHAINS DÉPARTS',-35,-80,13,'#e8c78b');text('??:??  INCONNU',-35,-59,17,'#e8c78b');g.fillStyle='#50435499';g.beginPath();g.ellipse(0,145,340,30,0,0,Math.PI*2);g.fill();for(let i=-360;i<360;i+=30)rect(i,122,10,45,'#766478');rect(-360,126,720,5,'#c2b5a4');rect(-360,157,720,5,'#c2b5a4');
const pos=q<.3?-650*(1-q/.3):q<.58?0:900*((q-.58)/.42)**1.4;g.save();g.translate(pos,0);for(const a of[-290,-145]){rect(a,36,135,75,'#51334e');rect(a-4,28,143,12,'#b18c60');for(let i=0;i<3;i++)rect(a+12+i*40,49,28,28,'#e7c17f');}rect(0,20,70,91,'#533a58');rect(8,32,40,33,'#f1cf8e');rect(70,50,135,61,'#604263');rect(155,17,25,35,'#987450');rect(148,13,39,8,'#c1a06c');poly([[205,80],[235,115],[205,115]],'#b38f63');disk(205,62,8,'#fff0bd');for(const a of[-265,-180,-120,-35,25,85,145,190]){disk(a,115,17,'#b18c60');disk(a,115,12,'#292438');g.save();g.translate(a,115);g.rotate(pos/17);stroke(-11,0,11,0,'#b18c60',3);stroke(0,-11,0,11,'#b18c60',3);g.restore();}for(let i=0;i<6;i++){const f=(t*.7+i/6)%1;g.globalAlpha=fade*(1-f)*.5;disk(166-f*65,12-f*85,10+f*20,'#d3c4e3');}g.restore();g.globalAlpha=fade;
}
g.restore();
}
if(mode==='books'){for(let i=0;i<12;i++){const a=i*6.283/12+t*.5;g.save();g.translate(x+Math.cos(a)*R*.8,y+Math.sin(a)*R*.65);g.rotate(a+t);g.fillStyle='#e9cda3';g.fillRect(-14,-20,28,40);g.restore();}}
if(mode==='pact'){g.font='bold '+Math.round(R*.3)+'px Georgia';g.textAlign='center';g.fillStyle=colors[1];g.fillText('VII',x,y+R*.85);images.forEach(img=>img.style.opacity=String(Math.max(0,1-q*1.5)));}
if(mode==='orbit')images.forEach((img,i)=>{const a=t*1.1+i*6.283/3;img.style.transform=`translate(${Math.cos(a)*R*.18*(1-q)}px,${Math.sin(a)*R*.25*(1-q)}px) scale(${1-q*.7})`;img.style.opacity=String(Math.min(1,(1-q)*4));});
if(mode==='ship'){g.fillStyle='#18394d';g.beginPath();g.moveTo(x-R*.5,y+R*.1+q*R*.6);g.lineTo(x+R*.5,y+R*.1+q*R*.6);g.lineTo(x+R*.25,y+R*.3+q*R*.6);g.lineTo(x-R*.3,y+R*.3+q*R*.6);g.fill();}
g.globalAlpha=1;frame=requestAnimationFrame(draw);}
if(g)frame=requestAnimationFrame(draw);else content.style.opacity='1';setTimeout(()=>{cancelAnimationFrame(frame);root.remove();},ms);
}
function dimQueue(fn){aubQueueScene('dimension',100,async()=>{if(!storeLoaded)return;return fn();});}
function dimHolders(){return DIM_PORTALS.map(id=>Object.keys({...revealedCardsByUser,...revealedCountsByUser}).find(k=>cosmicOwn(k,id)));}
function dimConverge(name){const k=name.toLowerCase(),holders=dimHolders();if(holders.some(x=>!x)||new Set(holders).size!==3||!holders.includes(k))return aubNotice('CONVERGENCE · trois détenteurs distincts requis');if(!dimConfirm||Date.now()>dimConfirm.until||dimConfirm.holders.join()!==holders.join())dimConfirm={holders,until:Date.now()+150000,yes:new Set()};if(!dimConfirm.yes.has(k))dimSound('triangle');dimConfirm.yes.add(k);dimShowConfirm(dimConfirm);if(dimConfirm.yes.size!==3)return;const confirmed=dimConfirm;dimConfirm=null;dimHideConfirm();dimQueue(async()=>{await dimTransaction((st,c,l)=>{if(!holders.every((u,i)=>dimOwn(c,l,u,DIM_PORTALS[i])))throw Error('Convergence expirée');holders.forEach((u,i)=>{dimRemove(c,l,u,DIM_PORTALS[i]);dimGrant(c,l,u,98);});st.convergences++;st.series.push(3);});dimVisual('ALIGNEMENT ASTRAL',holders.join(' · '),DIM_PORTALS,15000);setTimeout(()=>dimVisual('LA DÉCHIRURE',holders.join(' · '),[98],12000),15000);setTimeout(()=>dimVisual('LES TRÉSORS DE L’AUTRE MONDE','3 nouvelles tentatives disponibles',[],12000),27000);return 39000;});}
const DIM_TRAVEL_PLACES=[['inn',10],['books',15],['altar',10],['noel',10],['temps',5],['gare',10],['origine',20],['citadelle',10],['ruines',10]];
const DIM_TRAVEL_TITLES={inn:'L’AUBERGE COSMIQUE',books:'LA BIBLIOTHÈQUE DU SYMON',altar:'L’AUTEL DE LA PROVIDENCE',noel:'LE VILLAGE DE NOËL',temps:'LE SANCTUAIRE DU TEMPS',gare:'LA GARE DE L’INCONNU',origine:'LE SANCTUAIRE DES ORIGINES',citadelle:'LA CITADELLE DES COURONNES',ruines:'LES RUINES DE LA PREMIÈRE AUBERGE'};
const dimTravelWait=ms=>new Promise(r=>setTimeout(r,ms));
function dimTravelPick(active,excluded=[],rng=Math.random){const pool=DIM_TRAVEL_PLACES.filter(([id])=>!excluded.includes(id));let r=rng()*pool.reduce((n,x)=>n+x[1],0);for(const[id,w]of pool){r-=w;if(r<0)return id;}return pool.at(-1)[0];}
const DIM_PERMANENT=253402300799000;
function dimInitiate(st,c,l,k){if(dimOwn(c,l,k,100)||Number(st.initiates[k]||0)>0)st.initiates[k]=DIM_PERMANENT;return Number(st.initiates[k]||0)>Date.now();}
function dimTravelPlan(st,c,l,extras,name,now,rng=Math.random,chosen=null,evo=null,catalog=[]){const k=name.toLowerCase(),out=[];for(const u of new Set([...Object.keys(st.initiates),...Object.keys(c),...Object.keys(l)]))dimInitiate(st,c,l,u);
const ordinary=aubAllCards().filter(x=>!cosmicProtected(x.number)&&Number(fieldData[`card${x.number}Percentage`])>0);
const fa=ordinary.filter(x=>aubTier(x)===6),legend=ordinary.filter(x=>aubTier(x)===4),epic=ordinary.filter(x=>aubTier(x)===3);
const themed=kind=>aubAllCards().filter(x=>(kind==='noel'?x.number>=101&&x.number<=128&&![117,118,119].includes(x.number):x.number>=63&&x.number<=94&&![85,86,91,94].includes(x.number))&&Number(fieldData[`card${x.number}Percentage`])>0);
function give(scene,pool,n=1,missingOnly=false){for(let i=0;i<n;i++){let missing=pool.filter(x=>!dimOwn(c,l,k,x.number));let candidates=missing.length?missing:missingOnly?[]:pool;if(!candidates.length)break;const id=candidates[Math.floor(rng()*candidates.length)].number;c[k]??={};l[k]??=[];c[k][id]=Number(c[k][id]|| (l[k].includes(id)?1:0))+1;if(!l[k].includes(id))l[k].push(id);scene.ids.push(id);}}
function visit(excluded=[],forced=null){const kind=forced||dimTravelPick(false,excluded,rng),scene={kind,ids:[],note:''};out.push(scene);st.travelDestinations??={};st.travelDestinations[kind]=(st.travelDestinations[kind]||0)+1;let reward=ordinary;
if(kind==='origine'){if(!evo)throw Error('Évolution indisponible');const q=rng(),stages=q<.5?[1]:q<.7?[1,1]:q<.95?[2]:[1,2];if(dimOwn(c,l,k,99)&&rng()<.25)stages.push(1);evo[k]??={};scene.evo=[];for(const stage of stages){const pool=catalog.filter(x=>x.stage===stage&&x.rarity===(stage===1?'commune':'rare')&&x.obtention?.includes(stage===1?'tirage':'evolution'));if(!pool.length)throw Error('Catalogue Évolution incomplet');const card=pool[Math.floor(rng()*pool.length)];evo[k][card.id]=Number(evo[k][card.id]||0)+1;scene.evo.push(card);}return scene;}
if(kind==='citadelle'){reward=ordinary.filter(x=>[87,88,89,90,92,93].includes(x.number));const q=rng();give(scene,reward,q<.65?1:q<.95?2:3);if(!scene.ids.length)throw Error('Cartes royales indisponibles');}
if(kind==='ruines'){const q=rng(),tier=q<.35?2:q<.7?3:q<.95?4:6;reward=ordinary.filter(x=>x.number<=62&&aubTier(x)===tier);give(scene,reward);if(!scene.ids.length)throw Error('Cartes classiques indisponibles');}
if(kind==='inn'||kind==='books'){const id=kind==='inn'?99:100;reward=kind==='inn'?fa:legend;const active=dimInitiate(st,c,l,k);if(!dimOwn(c,l,k,id)&&!(kind==='books'&&active)&&rng()<.7){dimGrant(c,l,k,id);scene.ids.push(id);st[id===99?'guardian1':'guardian2']++;st.discoveries[id]??={name,at:now};dimInitiate(st,c,l,k);}else give(scene,reward);if(kind==='books'&&dimInitiate(st,c,l,k)){scene.livre=true;scene.note='Le Livre des Choix';}}
if(kind==='altar'||kind==='noel'){reward=themed(kind);const q=rng(),n=q<.2?1:q<.7?2:3;give(scene,reward,n,kind==='altar');if(kind==='altar'){st.gifts+=scene.ids.length;give(scene,ordinary,n-scene.ids.length);}else st.noelGifts=(st.noelGifts||0)+scene.ids.length;}
if(kind==='temps'){reward=epic;give(scene,reward);if(now-Number(extras[k]||0)<AUB_EXTRA_PERIOD){delete extras[k];scene.note='!extra de nouveau disponible';st.extraResets=(st.extraResets||0)+1;}else{scene.note='!extra déjà disponible · un voyage offert';visit(['temps','gare']);}}
if(kind==='gare'){reward=legend;give(scene,reward);scene.note='Deux destinations supplémentaires';visit(['gare']);visit(['gare']);}
if(!scene.ids.length)give(scene,ordinary);if(!scene.ids.length)throw Error('Aucune carte éligible');if(dimOwn(c,l,k,99)&&rng()<.25){const before=scene.ids.length;give(scene,reward.length?reward:ordinary,1,kind==='altar');if(scene.ids.length===before)give(scene,ordinary);}return scene;}
visit([],chosen);st.travelCount++;st.bonusTravelCount=(st.bonusTravelCount||0)+out.length-1;return out;}
// V3.45.7 : ne jamais écraser une collection locale divergente.
async function dimAssertStoredCollections(c,l){
 const actualC=await aubFusionStorage('get','revealedCountsByUser'),actualL=await aubFusionStorage('get','revealedCardsByUser');
 if(!aubRepairEqual(actualC,c)||!aubRepairEqual(actualL,l))throw Error('Collections divergentes avant transaction dimensionnelle : actualiser OBS et réexporter');
}
// Vérification complète, avec diagnostic des chemins et récupération d'une écriture tardive.
async function dimTravelSnapshot(writes,c,l,st){
 const differences=[];
 for(const [key,expected] of [['revealedCountsByUser',c],['revealedCardsByUser',l],...writes.filter(([key])=>key!==DIM_KEY&&key!=='revealedCountsByUser'&&key!=='revealedCardsByUser')]){
  const actual=await aubFusionStorage('get',key);
  dimDifferencePaths(actual,expected,key,differences);
 }
 const actual=await dimReadRaw();
 for(const key of new Set([...Object.keys(actual),...Object.keys(st)]))dimDifferencePaths(dimComparable(key,actual[key]),dimComparable(key,st[key]),DIM_KEY+'.'+key,differences);
 return differences;
}
async function dimConfirmTravel(writes,c,l,st){
 let consecutive=0,differences=[];
 for(const delay of [0,350,700,1400,2800,4000,4000]){
  if(delay)await dimTravelWait(delay);
  differences=await dimTravelSnapshot(writes,c,l,st);
  consecutive=differences.length?0:consecutive+1;
  if(consecutive>=2)return;
 }
 const details=[];const expectedMap=Object.fromEntries(writes.map(([key,value])=>[key,value]));expectedMap.revealedCountsByUser=c;expectedMap.revealedCardsByUser=l;expectedMap[DIM_KEY]=st;
 const actualMap={};for(const key of new Set(differences.map(path=>path.split('.')[0])))actualMap[key]=key===DIM_KEY?await dimReadRaw():await aubFusionStorage('get',key);
 const at=(obj,path)=>path.split('.').reduce((v,k)=>v?.[k],obj);
 for(const path of differences)details.push({path,expected:at(expectedMap,path),actual:at(actualMap,path)});
 console.error('[VOYAGE V3.45.7] divergences exactes',details);
 throw Error('Voyage non confirmé : '+(differences.join(', ')||'relectures instables'));
}
async function dimRollbackTravel(attempted){
 for(const [key,value,old] of [...attempted].reverse())try{
  const current=await aubFusionStorage('get',key);
  if(aubRepairEqual(current,value))await aubFusionStorage('set',key,old);
  else if(!aubRepairEqual(current,old))console.error('[VOYAGE] restauration refusée : état concurrent',key);
 }catch(e){console.error('[VOYAGE] restauration non confirmée',key,e);}
}
// V3.45.7 : identité et tirage stables pour un même message Twitch.
function dimTravelEvent(m,k,cmd){
 const tags=m.tags||{}, id=tags.id||m.msgId||m.messageId||m.id;
 const raw=Number(tags['tmi-sent-ts']||m.timestamp||0);
 const at=raw>1e12?raw:raw>1e9?raw*1000:0;
 return {id:id?String(id):at?k+'|'+cmd+'|'+at:null,at};
}
function dimTravelRng(seed){let h=2166136261;for(const ch of seed){h=Math.imul(h^ch.charCodeAt(0),16777619);}return ()=>{h=(h+0x6D2B79F5)|0;let t=Math.imul(h^(h>>>15),1|h);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
const dimTravelSeen=new Set();
async function dimTravelCommit(name,chosen=null,event=null){if(!window.aubEvolutionDraw?.travelLock)throw Error('Extension Évolution non chargée');return window.aubEvolutionDraw.travelLock((catalog,oldEvo)=>dimTravelCommitLocked(name,chosen,event,catalog,oldEvo));}
async function dimTravelCommitLocked(name,chosen,event,catalog,oldEvo){const k=name.toLowerCase();const task=aubMutationQueue.catch(()=>{}).then(async()=>{if(!storeLoaded||!aubExtraLoaded||isEditorMode||AUB_TEST_SAFE())throw Error('Stockage non chargé');await dimAssertStoredCollections(revealedCountsByUser,revealedCardsByUser);const oldS=await dimRead(),now=event?.at||Date.now();if(event?.id&&oldS.travelEventIds?.includes(event.id))return null;const privilege=oldS.livre?.[k]||{};const bonus=privilege.voyages>0;if(chosen){if(!dimOwn(revealedCountsByUser,revealedCardsByUser,k,99))return null;if(now-Number(privilege.destinationAt||0)<604800000)return null;}else if(!bonus&&now-Number(oldS.voyages[k]||0)<(privilege.exploration>now?1800000:dimOwn(revealedCountsByUser,revealedCardsByUser,k,99)?2700000:3600000))return null;const oldC=aubClone(revealedCountsByUser),oldL=aubClone(revealedCardsByUser),oldE=aubClone(await aubFusionStorage('get',AUB_EXTRA_KEY)||{}),st=aubClone(oldS),c=aubClone(oldC),l=aubClone(oldL),extras=aubClone(oldE);const evo=aubClone(oldEvo);const scenes=dimTravelPlan(st,c,l,extras,name,now,event?.id?dimTravelRng(event.id):Math.random,chosen,evo,catalog);if(event?.id)st.travelEventIds=[...(st.travelEventIds||[]).filter(id=>id!==event.id),event.id].slice(-100);const rewardCounts={};for(const scene of scenes)for(const id of scene.ids)rewardCounts[id]=(rewardCounts[id]||0)+1;for(const id of new Set([...Object.keys(oldC[k]||{}),...Object.keys(c[k]||{}),...Object.keys(rewardCounts)])){const before=Number(oldC[k]?.[id]||((oldL[k]||[]).map(Number).includes(Number(id))?1:0)),after=Number(c[k]?.[id]||0);if(after-before!==Number(rewardCounts[id]||0))throw Error('Voyage : récompense incohérente #'+id);}for(const scene of scenes)scene.zodiacClue=zClue(st,name,scene.kind);if(chosen)livrePlayer(st,k).destinationAt=now;else if(bonus)livrePlayer(st,k).voyages--;else st.voyages[k]=now;const writes=[['revealedCountsByUser',c,oldC],['revealedCardsByUser',l,oldL],[DIM_KEY,st,oldS]];if(JSON.stringify(extras)!==JSON.stringify(oldE))writes.push([AUB_EXTRA_KEY,extras,oldE]);if(!aubRepairEqual(evo,oldEvo))writes.unshift(['aubergeEvolutionCollectionsV1',evo,oldEvo]);const changed=writes.filter(([,v,old])=>!aubRepairEqual(v,old)),attempted=[];try{for(const entry of changed){const [key,val,old]=entry;const current=await aubFusionStorage('get',key);if(key===DIM_KEY){await dimVerifyInitiates(old);}else if(!aubRepairEqual(current,old))throw Error('Voyage : état concurrent '+key);attempted.push(entry);await aubFusionStorage('set',key,val);}await dimConfirmTravel(changed,c,l,st);}catch(e){
 // Une écriture peut être effective malgré une réponse tardive. Ne jamais rejouer les gains.
 try{await dimConfirmTravel(changed,c,l,st);console.warn('[VOYAGE] transaction confirmée après relecture tardive');}
 catch(recheck){console.error('[VOYAGE] état incertain : aucune restauration automatique',recheck);throw recheck;}
 }revealedCountsByUser=c;revealedCardsByUser=l;aubExtraCooldowns=extras;console.info("[VOYAGE V3.45.7] récompenses confirmées",name,scenes.map(({kind,ids})=>({kind,ids:[...ids]})));return scenes;});aubMutationQueue=task;return task;}
async function dimTravelShow(scenes,name){for(const scene of scenes){dimVisual('LA TRAVERSÉE',name,[],5000);await dimTravelWait(5050);const ms=scene.kind==='gare'?12000:10000;const note=scene.note||(!scene.ids.length?'Aucun don':'');if(['origine','citadelle','ruines'].includes(scene.kind))aubNewTravelPreview(scene.kind,name,ms,scene.evo||scene.ids.map(getCardByNumber));else dimVisual(DIM_TRAVEL_TITLES[scene.kind],name+(note?' · '+note:''),scene.ids,ms);await dimTravelWait(ms+50);if(scene.livre)try{console.info("[LIVRE] ouverture après voyage confirmé",name);await livreOffer(name);}catch(e){console.error("[LIVRE] offre non confirmée après voyage",e);aubNotice("Voyage enregistré · Livre des Choix non confirmé");throw e;}if(scene.zodiacClue){zShowClue(scene.zodiacClue);await dimTravelWait(27100);}}}
function dimTravel(name,chosen=null,event=null){if(event?.id){if(dimTravelSeen.has(event.id))return;dimTravelSeen.add(event.id);if(dimTravelSeen.size>200)dimTravelSeen.delete(dimTravelSeen.values().next().value);}dimQueue(async()=>{let scenes;try{scenes=await dimTravelCommit(name,chosen,event);}catch(e){console.error('[VOYAGE V3.41] sauvegarde',e);aubNotice('VOYAGE · sauvegarde impossible, vérifier le stockage');return 5800;}if(!scenes){aubNotice(chosen?'DESTINATION · Gardien #1 requis ou délai de 7 jours':'VOYAGE · délai en cours');return 5800;}try{await dimTravelShow(scenes,name);await dimAssertStoredCollections(revealedCountsByUser,revealedCardsByUser);cosmicSchedule(name);}catch(e){console.error('[VOYAGE V3.41] affichage après sauvegarde',e);aubNotice('Voyage enregistré · affichage échoué');}return 100;});}
async function dimRaidResult(win,players,resultId){const task=aubMutationQueue.catch(()=>{}).then(async()=>{const st=await dimRead();if(!resultId||st.lastRaidResultId===resultId||!st.series.length)return[];st.lastRaidResultId=resultId;const drops=[];if(win){const old=await dimReadAbsintes(),def=AUB_ABSINTE_DEFS[5],keys=[...new Set(players.map(p=>p.key))];for(const p of players)if(!old[p.key]?.includes(def.id))drops.push({name:p.name,def});st.victories++;st.series.shift();st.pendingRaid={keys};}else if(--st.series[0]<=0)st.series.shift();await aubFusionStorage('set',DIM_KEY,st);if(win)await dimRead();return drops;});aubMutationQueue=task;return task;}
window.addEventListener('onEventReceived',e=>{const d=e.detail||{},m=d.event?.data||d.event||{},name=m.displayName||m.nick||m.name||'',k=name.toLowerCase(),cmd=String(m.text||m.message||'').trim().toLowerCase();if(d.listener!=='message'||!cosmicReal(name))return;if(cmd==='!relancegalactique'){if(String(m.nick||m.username||name).toLowerCase()!=='latrentaine31'||raid.phase!=='idle'||raidPendingStart||dimBusy)return;dimBusy=true;const task=aubMutationQueue.catch(()=>{}).then(async()=>{const st=await dimRead();if(st.series.length)st.series[0]++;else st.series.push(1);await aubFusionStorage('set',DIM_KEY,st);aubNotice('Le Corsaire Galactique refait surface. Une nouvelle tentative est disponible !');});aubMutationQueue=task;task.catch(console.error).finally(()=>dimBusy=false);return;}if(cmd==='!diagnosticvoyage'&&k==='latrentaine31'){void (async()=>{const diffs=[];for(const [key,local] of [['revealedCountsByUser',revealedCountsByUser],['revealedCardsByUser',revealedCardsByUser]])dimDifferencePaths(await aubFusionStorage('get',key),local,key,diffs);console.info('[VOYAGE] diagnostic lecture seule',diffs);})().catch(console.error);return;}if(cmd==='!convergence')dimConverge(name);if(cmd==='!voyage')dimTravel(name,null,dimTravelEvent(m,k,cmd));if(cmd==='!savoir'||cmd==='!savoirok'){dimQueue(async()=>{const ok=await dimTransaction((st,c,l)=>dimInitiate(st,c,l,k));aubNotice(ok?'Initié du Symon · permanent':'Gardien #2 requis');return 5800;});}if(cmd==='!destination'){void dimRead().then(st=>{const left=Math.max(0,604800000-(Date.now()-Number(st.livre?.[k]?.destinationAt||0)));aubNotice('1 Auberge · 2 Bibliothèque · 3 Autel · 4 Noël · 5 Temps · 6 Gare · 7 Origines · 8 Citadelle · 9 Ruines · '+(left?Math.ceil(left/3600000)+' h restantes':'disponible'));}).catch(console.error);}const dest=cmd.match(/^!destination\s+([1-9])$/);if(dest)dimTravel(name,DIM_TRAVEL_PLACES[Number(dest[1])-1][0],dimTravelEvent(m,k,cmd));if(cmd==='!bossgalactique'){const tags=m.tags||{},badges=JSON.stringify(tags.badges||m.badges||'');if(!(k==='latrentaine31'||m.isModerator||m.isBroadcaster||String(tags.mod)==='1'||/broadcaster|moderator/.test(badges)))return;if(dimBusy)return;dimBusy=true;dimRead().then(s=>{if(s.series.length&&raid.phase==='idle'){dimAttemptLabel=`${s.series[0]} tentative(s) restante(s) · ${s.series.length-1} série(s) en réserve`;dimClassicCycle=raid.cycle;raidStart(-1);}else aubNotice('CORSAIRE · indisponible');}).catch(console.error).finally(()=>dimBusy=false);}});
const DIM_TEST_COMMANDS=new Set(['testparadoxe','testgenese','testquasar','testconvergence','testalignement','testtroudever','testtresors','testbossgalactique','testvictoiregalactique','testvaisseau','testimplosion','testvoyage','testauberge','testbibliotheque','testautel','testsavoir','testnoel','testtemps','testgare','testfusionaventa','testorigine','testcitadelle','testruines']);
function dimTestRaid(){
if(raid.phase!=='idle'||cardDrawing||raidPowerVisible){if(!raidPendingStart)raidPendingStart=dimTestRaid;return;}
dimClassicCycle=raid.cycle;raidStart(-1);raid.demo=true;
const ids=[85,91,94,99,100,19,20,21,24,30];
ids.forEach((id,i)=>{const c=getCardByNumber(id);if(c)raidJoin('Joueur '+(i+1),{id,name:c.name,image:c.image,stars:c.stars||5});});
raidDraw('MODE TEST — aucune perte ni récompense');
const token=raid.token;setTimeout(()=>{if(raid.token===token&&raid.phase==='signup')raidGo();},5000);
}
window.addEventListener('onEventReceived',e=>{
const d=e.detail||{},m=d.event?.data||d.event||{};if(d.listener!=='message')return;
const name=String(m.nick||m.username||m.displayName||'').trim();if(name.toLowerCase()!=='latrentaine31')return;
const livreMatch=String(m.text||m.message||'').trim().toLowerCase().match(/^!(testlivre|testlivrecompact|testchoix|testambition|testsceau|testselection)(?:\s+(\d+))?$/);if(livreMatch){livreDemoCommand(livreMatch[1]==='testselection'?'choix':livreMatch[1],livreMatch[2],name);return;}
const match=String(m.text||m.message||'').trim().toLowerCase().match(/^!(\w+)(?:\s+([012]))?$/);if(!match||!DIM_TEST_COMMANDS.has(match[1]))return;
const cmd=match[1],arg=match[2];if(['testorigine','testcitadelle','testruines'].includes(cmd)){aubQueueScene('dimension',100,async()=>{dimVisual('LA TRAVERSÉE',name+' · MODE TEST',[],5000);await dimTravelWait(5050);aubNewTravelPreview(cmd.slice(4),name,10000);await dimTravelWait(10050);return 100;});return;}if(cmd==='testbossgalactique'){dimTestRaid();return;}
const label=name+' · MODE TEST';
const scenes=[];const add=(title,ids,ms,who=label)=>scenes.push({title,ids,ms,who});
const travel=(place,ids)=>{add('LA TRAVERSÉE',[],5000);add(place,ids,10000,label+(ids.length?'':' · Aucun don'));};
switch(cmd){
case'testparadoxe':add('PORTAIL DÉCOUVERT',[95],12000);break;
case'testgenese':add('PORTAIL DÉCOUVERT',[96],12000);break;
case'testquasar':add('PORTAIL DÉCOUVERT',[97],12000);break;
case'testconvergence':scenes.push({confirm:true});add('ALIGNEMENT ASTRAL',[95,96,97],15000);add('LA DÉCHIRURE',[98],12000);add('LES TRÉSORS DE L’AUTRE MONDE',[],12000,'3 tentatives · MODE TEST');break;
case'testalignement':add('ALIGNEMENT ASTRAL',[95,96,97],15000);break;
case'testtroudever':add('LA DÉCHIRURE',[98],12000);break;
case'testtresors':add('LES TRÉSORS DE L’AUTRE MONDE',[],12000,'3 tentatives · MODE TEST');break;
case'testvictoiregalactique':add('VICTOIRE · CORSAIRE GALACTIQUE',[],5000);scenes.push({absinte:true,ms:15000});break;
case'testvaisseau':scenes.push({absinte:true,ms:15000});break;
case'testimplosion':add('L’IMPLOSION · 3 tentatives épuisées',[],12000,'Nouvelle convergence nécessaire · MODE TEST');break;
case'testvoyage':{const kind=dimTravelPick(false);const demo=[{kind,ids:kind==='inn'?[99]:kind==='books'?[100]:kind==='altar'?[63]:kind==='noel'?[101]:[],note:kind==='temps'?'!extra de nouveau disponible':kind==='gare'?'Deux nouvelles destinations':''}];if(kind==='gare')demo.push({kind:'inn',ids:[99]},{kind:'noel',ids:[101]});dimQueue(async()=>{await dimTravelShow(demo,label);return 100;});return;}
case'testauberge':travel('L’AUBERGE COSMIQUE',arg==='0'?[]:[99]);break;
case'testbibliotheque':travel('LA BIBLIOTHÈQUE DU SYMON',arg==='0'?[]:[100]);break;
case'testautel':travel('L’AUTEL DE LA PROVIDENCE',arg==='0'?[]:arg==='2'?[63,64]:[63]);break;
case'testnoel':travel('LE VILLAGE DE NOËL',arg==='0'?[]:arg==='2'?[101,102]:[101]);break;
case'testfusionaventa':aubQueueScene('dimension',100,async()=>{try{await aventaDemo(name);}catch(err){console.error('Aventa TEST',err);document.getElementById('aub-aventa-test')?.remove();dimVisual('AVENTA · ERREUR TEST',String(err.message||err),[],5000);await new Promise(r=>setTimeout(r,5050));}return 100;});return;
case'testtemps':add('LE SANCTUAIRE DU TEMPS',[],10000,label+' · !extra de nouveau disponible');break;
case'testgare':add('LA GARE DE L’INCONNU',[],12000,label+' · Deux nouvelles destinations');break;
case'testsavoir':add('LE PACTE DU SAVOIR',[100],15000,label+' · Initié du Symon — 7 jours');break;
}
aubQueueScene('dimension',100,async()=>{for(const s of scenes){if(s.confirm){await dimTestConfirm();}else if(s.absinte){dimVisual('LE NAUFRAGE SPECTRAL',label,['vaisseau'],15000);await new Promise(resolve=>setTimeout(resolve,15050));}else{dimVisual(s.title,s.who,s.ids,s.ms);await new Promise(resolve=>setTimeout(resolve,s.ms+50));}}return 100;});
});
let dimAttemptLabel='Tentative 1/3',dimConfirmTimer=null;
function dimInstallLayout(){
if(document.getElementById('dim-layout-css'))return;
const style=document.createElement('style');style.id='dim-layout-css';style.textContent=`
 html body #raid[data-boss-theme="galactique"]:not(.hidden){width:min(760px,calc(50vw + 148px))!important;max-width:none!important;left:calc(50% - 148px)!important;top:50%!important;right:auto!important;bottom:auto!important;transform:translateY(-50%)!important;overflow:visible!important;background:transparent!important;backdrop-filter:none!important;border:2px solid transparent!important;box-shadow:none!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .raid-main{position:relative!important;display:block!important;height:min(690px,76vh)!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .raid-main section{position:absolute!important;inset:0!important;width:100%!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) #raid-players{position:relative!important;display:block!important;height:100%!important;isolation:isolate;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .raid-player{position:absolute!important;left:var(--orbit-x)!important;top:var(--orbit-y)!important;transform:translate(-50%,-50%)!important;width:15%!important;height:auto!important;min-height:0!important;gap:2px!important;background:transparent!important;border:0!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;min-width:0!important;padding:3px!important;text-align:center!important;z-index:3;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .raid-player-art{width:min(82px,10vw)!important;height:min(110px,12vh)!important;min-width:0!important;flex:none!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .raid-player-art img{width:100%!important;height:100%!important;max-width:none!important;flex:none!important;object-fit:contain!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .raid-player-identity{width:100%!important;overflow:hidden!important;font-size:12px!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .raid-main aside{position:absolute!important;left:50%!important;top:50%!important;transform:translate(-50%,-50%)!important;width:38%!important;height:auto!important;border:0!important;display:flex!important;flex-direction:column!important;align-items:center!important;z-index:2!important;background:transparent!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) #raid-boss-portrait{width:100%!important;height:min(205px,23vh)!important;max-height:none!important;max-width:none!important;object-fit:contain!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) #raid-boss-name{white-space:nowrap!important;overflow-wrap:normal!important;word-break:normal!important;font:700 clamp(14px,2.1vw,23px) 'EB Garamond',Georgia,serif!important;font-variant:small-caps!important;color:#a6f6ff!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .dim-absolute{border:2px solid #ffdc80!important;box-shadow:0 0 14px #ffcf65!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .dead{opacity:.35!important;filter:grayscale(1)!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden).raid-strike .raid-player:not(.dead){animation:dimStrike .9s ease!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) #raid-players::before{content:"";position:absolute;inset:12% 11%;border:1px solid #bca0ff88;border-radius:50%;box-shadow:0 0 25px #7359df88,inset 0 0 25px #43c9ed44;pointer-events:none;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) #raid-players::after{content:"";position:absolute;inset:20% 20%;border:1px dashed #d7ad6688;border-radius:50%;pointer-events:none;animation:dimOrbitPulse 4s ease-in-out infinite;}
 @keyframes dimOrbitPulse{50%{opacity:.35;transform:scale(.94);}}
 @keyframes dimStrike{50%{translate:calc((50% - var(--orbit-x)) * 1.8) calc((50% - var(--orbit-y)) * 1.2);filter:brightness(1.7) drop-shadow(0 0 12px #8dfaff);}}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .raid-player .raid-player-identity{flex:none!important;display:flex!important;flex-direction:column!important;gap:1px!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .raid-player .name{font-size:13px!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;max-width:100%!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .raid-player small{display:none!important;}
 html body #raid[data-boss-theme="galactique"]:not(.hidden) .raid-card-pv{font-size:11px!important;white-space:nowrap!important;}
 #dim-confirm-panel{position:fixed;left:12px;top:12%;width:min(330px,30vw);z-index:99989;pointer-events:none;color:#ffe5a0;background:radial-gradient(ellipse,#322052ee,#0c1027ed);border:2px solid #d5ad65;border-radius:16px;padding:12px;text-align:center;font:700 16px Georgia;box-shadow:0 0 20px #9b6aff77;}
 #dim-confirm-panel .dim-node{position:absolute;width:43%;transform:translate(-50%,-50%);font-size:12px;overflow-wrap:anywhere;}
 #dim-confirm-panel .dim-node img{display:block;height:70px;max-width:100%;object-fit:contain;margin:auto;filter:grayscale(.8);opacity:.65;}
 #dim-confirm-panel .dim-node.ok img{filter:drop-shadow(0 0 8px #f7d780);opacity:1;}
 `;document.head.append(style);
}
function dimHideConfirm(){clearInterval(dimConfirmTimer);dimConfirmTimer=null;document.getElementById('dim-confirm-panel')?.remove();}
function dimShowConfirm(state,test=false){
dimInstallLayout();dimHideConfirm();const root=document.createElement('div');root.id='dim-confirm-panel';document.body.append(root);
const draw=()=>{const left=Math.max(0,Math.ceil((state.until-Date.now())/1000));if(!left){dimHideConfirm();if(!test&&dimConfirm===state)dimConfirm=null;return;}
const positions=[[50,23],[24,77],[76,77]];root.innerHTML=`<div>CONVERGENCE DIMENSIONNELLE</div><small>${test?'MODE TEST · ':''}${state.yes.size}/3 · ${left} s</small><div style="position:relative;height:235px"><svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%"><path d="M50 23 L24 77 L76 77 Z" fill="none" stroke="#aa8cda" stroke-width=".6"/>${positions.map(([x,y],i)=>`<path d="M${x} ${y} L50 59" stroke="${state.yes.has(state.holders[i])?'#ffe39a':'#5a4779'}" stroke-width="1"/>`).join('')}<circle cx="50" cy="59" r="3" fill="#d5ad65"/></svg>${positions.map(([x,y],i)=>`<div class="dim-node ${state.yes.has(state.holders[i])?'ok':''}" style="left:${x}%;top:${y}%"><img src="${raidSafe(getCardByNumber(DIM_PORTALS[i])?.image||'')}"><div>${raidSafe(state.holders[i])}</div><small>${state.yes.has(state.holders[i])?'✓ Confirmé':'En attente'}</small></div>`).join('')}</div>`;};draw();dimConfirmTimer=setInterval(draw,250);
}
async function dimTestConfirm(){if(dimConfirm)return;const state={holders:['Joueur 1','Joueur 2','Joueur 3'],until:Date.now()+120000,yes:new Set()};for(const k of state.holders){state.yes.add(k);dimSound('triangle');dimShowConfirm(state,true);await new Promise(r=>setTimeout(r,2000));if(dimConfirm)return;}dimHideConfirm();}
let dimAudioContext;
function dimSound(mode,duration=1200){
try{
const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
const volume=Number(fieldData.openingSoundVolume??10)/100;if(!volume)return;
const ctx=dimAudioContext||(dimAudioContext=new AC());if(ctx.state==='suspended')ctx.resume().catch(()=>{});
const t=ctx.currentTime+.03,master=ctx.createGain();master.gain.value=Math.min(.18,Math.max(0,volume)*.18);master.connect(ctx.destination);
const motifs={clock:[440,660,880,660],stars:[523,659,784,1047],vortex:[220,330,165,110],orbit:[196,294,392,588],tear:[330,165,82],eyes:[82,110,73],collapse:[220,110,55],tunnel:[110,220,440,880],inn:[392,494,587,784],books:[294,440,587,880],altar:[262,392,523,659],pact:[147,220,294,147],ship:[98,147,196,392],triangle:[523,784],strike:[130,65],retaliate:[95,48],victory:[392,523,659,784]};
const notes=motifs[mode]||motifs.stars,step=Math.min(.48,Math.max(.13,duration/1000/notes.length/3));
notes.forEach((f,i)=>{const o=ctx.createOscillator(),g=ctx.createGain(),a=t+i*step,b=a+step*1.8;o.type=['tear','vortex','retaliate','collapse'].includes(mode)?'triangle':'sine';o.frequency.setValueAtTime(f,a);if(['tear','collapse','strike','retaliate'].includes(mode))o.frequency.exponentialRampToValueAtTime(f*.55,b);g.gain.setValueAtTime(.0001,a);g.gain.exponentialRampToValueAtTime(.38,a+.035);g.gain.exponentialRampToValueAtTime(.0001,b);o.connect(g);g.connect(master);o.start(a);o.stop(b+.02);});
setTimeout(()=>master.disconnect(),(notes.length+2)*step*1000+300);
}catch(e){console.warn('[DIM] Son indisponible',e);}
}
window.addEventListener('onEventReceived',e=>{
const d=e.detail||{},m=d.event?.data||d.event||{};
const match=/^!resetvoyage\s+@?([a-z0-9_]{1,25})$/i.exec(String(m.text||m.message||'').trim());
if(d.listener!=='message'||!match||!cosmicReal(m.nick||m.username||m.displayName))return;
const user=String(m.nick||m.username||m.displayName||'').toLowerCase(),badges=m.tags?.badges||m.badges||'';
const owner=typeof badges==='string'?/(^|,)broadcaster\/1(,|$)/.test(badges):Array.isArray(badges)?badges.some(b=>b?.type==='broadcaster'||b?.name==='broadcaster'):Object.prototype.hasOwnProperty.call(badges,'broadcaster');
if(user!=='latrentaine31'||!(owner||m.isBroadcaster===true))return;
const k=match[1].toLowerCase();if(!cosmicReal(k))return;
dimQueue(async()=>{const task=aubMutationQueue.catch(()=>{}).then(async()=>{
const st=await dimRead();delete st.voyages[k];await aubFusionStorage('set',DIM_KEY,st);
if((await dimRead()).voyages[k])throw Error('Reset voyage non confirmé');
aubNotice('@'+k+' · !voyage disponible');console.info('[RESET VOYAGE]',k);
});aubMutationQueue=task;await task;return 5800;});
});
const livreDemoData=[
['La Providence','3 cartes manquantes de la Conquête cosmique','✿',3],['L’Abondance','5 tirages supplémentaires','▤',5],['L’Évasion','3 voyages supplémentaires','◇',3],['La Renaissance','!extra de nouveau disponible','↻',0],['La Générosité','2 cartes pour toi et 2 pour un autre joueur','♡',4],['La Patience','Une Full Art manquante dans 48 heures','⌛',0],['La Persévérance','!carte : 25 s pendant 24 heures','ϟ',0],['L’Exploration','!voyage : 30 min pendant 12 heures','✥',0],['La Transmutation','Prochaine fusion : manquante épique ou supérieure','△',0],['La Bénédiction du Savoir','2 voyages supplémentaires','∞',0],['L’Ambition','25 % : 3 Full Arts manquantes, sinon rien','◈',3],['Le Sacrifice','Une légendaire contre une Full Art manquante','†',1],['La Malédiction','5 manquantes · !carte bloqué 12 heures','☠',5],['L’Offrande du Savoir','Sacrifie une Full Art · 1 Full Art et 5 ordinaires manquantes','✧',6],['L’Inconnu','Une page inconnue s’ouvre…','?',0]];
function livreGlowSprite(color){const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');const g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,color);g.addColorStop(.24,color);g.addColorStop(1,'transparent');x.fillStyle=g;x.fillRect(0,0,64,64);return c;}
let livreDemoPending=null;
const livreDemoColors=['#e9bd67','#76c9ff','#c48aff'],livreDemoFamilies=['La Bienveillance','La Sagesse','L’Interdit'];
function livreDemoStyle(){if(document.getElementById('livre-demo-css'))return;const st=document.createElement('style');st.id='livre-demo-css';st.textContent=`
#livre-demo,#livre-demo-side{font-family:Georgia,serif;color:#ffe1a3;text-align:center;pointer-events:none;background:transparent!important;box-sizing:border-box}
#livre-demo * ,#livre-demo-side *{box-sizing:border-box}
#livre-demo .ld-stage{position:relative;width:760px;height:510px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:12px;transform:scale(var(--ld-scale));transform-origin:center;flex:none}
#livre-demo h1{font:normal 48px Georgia;margin:0;text-shadow:0 3px 6px #000,0 0 24px #d4a450}
#livre-demo .ld-sub{font:16px Georgia;letter-spacing:3px;text-shadow:0 2px 4px #000}
#livre-demo .ld-name{font:bold 23px Georgia;padding:7px 28px;border:1px solid #bb9654;border-radius:4px 20px;background:linear-gradient(90deg,#241a14,#604324,#241a14);box-shadow:0 0 12px #a67b3866}
#livre-demo .ld-book{position:absolute;width:570px;bottom:15px;left:95px;will-change:transform,opacity;filter:drop-shadow(0 10px 12px #000);animation:ldrise 1.6s both}
#livre-demo .ld-left,#livre-demo .ld-right{transform-origin:250px 85px;animation:ldopen 2s .7s both}
#livre-demo .ld-turn{transform-origin:250px 85px;animation:ldturn 1.2s 1.9s 2 both}
#livre-demo.ld-offer .ld-turn{animation:ldturn 1.1s 1.9s 1 both}
#livre-demo .ld-options{display:flex;gap:22px;justify-content:center;position:absolute;top:135px;left:0;right:0;z-index:3}
#livre-demo .ld-paper{position:relative;width:218px;height:252px;isolation:isolate;will-change:transform,opacity;filter:drop-shadow(0 0 12px var(--accent));animation:ldmanifest 1.3s var(--delay) both,ldfloat 5s calc(var(--delay) + 1.3s) infinite ease-in-out;color:#35251b;padding:20px 10px}
#livre-demo .ld-sheet{position:absolute;inset:0;z-index:-1;background:radial-gradient(ellipse,#fff5dc,#d6b786 65%,#997047);clip-path:polygon(2% 0,17% 3%,34% 1%,57% 3%,80% 0,98% 2%,95% 16%,100% 30%,97% 49%,100% 72%,96% 87%,99% 100%,81% 97%,60% 100%,40% 97%,18% 100%,1% 97%,4% 79%,0 60%,3% 39%,0 17%);box-shadow:inset 0 0 24px #744b27aa}
#livre-demo .ld-blue .ld-sheet{background:radial-gradient(ellipse,#f1f3e9,#b6c8d6 70%,#688ca6)}#livre-demo .ld-purple .ld-sheet{background:radial-gradient(ellipse,#f7e9ef,#c7a6ce 70%,#825b91)}
#livre-demo .ld-roll{position:absolute;left:-3%;width:106%;height:13px;border:1px solid var(--accent);border-radius:8px;background:linear-gradient(#49301e,#bc945b 25%,#f0d7a1 45%,#8d6338 85%)}
#livre-demo .ld-family{background:linear-gradient(90deg,#251b20,#47352c,#251b20);border-block:1px solid var(--accent);padding:7px 1px;color:var(--accent);font-size:17px}
#livre-demo .ld-symbol{width:53px;height:53px;margin:12px auto 8px;border:1px solid #73532c;border-radius:50%;outline:1px dashed #73532c;outline-offset:3px;font-size:34px;line-height:51px}
#livre-demo .ld-title{font:bold 22px Georgia;margin:8px 0}#livre-demo .ld-desc{font:16px/1.25 Georgia}#livre-demo .ld-command{position:absolute;bottom:20px;left:15%;width:70%;border-top:1px solid #795b39;padding-top:5px;font:bold 16px Georgia}
#livre-demo .ld-result{position:absolute;bottom:0;left:0;right:0;font:bold 22px Georgia;text-shadow:0 2px 5px #000,0 0 12px #000;z-index:5}
#livre-demo-side{position:fixed;left:calc(50% - 174px);right:auto;top:50%;transform:translate(-100%,-50%);width:250px;z-index:99989;border:1px solid #aa874d;border-radius:8px;padding:12px;background:linear-gradient(135deg,#21191c,#362a21)!important;box-shadow:0 0 15px #0009;text-align:left;font:16px Georgia}
#livre-demo-side div{margin:8px 0}#livre-demo-side strong{font-size:20px}
@keyframes ldrise{from{opacity:0;transform:translateY(60px) scale(.65)}to{opacity:1;transform:none}}@keyframes ldopen{from{transform:scaleX(.04)}to{transform:scaleX(1)}}@keyframes ldturn{0%{opacity:.9;transform:scaleX(1)}50%{opacity:.8;transform:scaleX(.02)}100%{opacity:0;transform:scaleX(-1)}}@keyframes ldmanifest{from{opacity:0;transform:translateY(100px) scale(.15) rotateY(80deg);}to{opacity:1;transform:none}}@keyframes ldfloat{0%,100%{transform:translateY(0) rotate(-.8deg)}50%{transform:translateY(-9px) rotate(.8deg)}}
#livre-demo .ld-stage{gap:3px}
#livre-demo .ld-heading,#livre-seal-test .ls-heading{position:relative;z-index:6;display:block;width:700px;max-width:100%;margin:0 auto;padding:5px 12px 7px;background:linear-gradient(180deg,#39283e,#19131f);border:2px solid #c9a363;border-radius:12px 3px;box-shadow:inset 0 0 0 3px #241a2a,inset 0 0 0 4px #80623d;text-shadow:0 2px 3px #000;color:#ffe1a3}
#livre-demo h1{font:bold 60px/.95 Georgia;margin:0;text-shadow:0 2px 3px #000}
#livre-demo .ld-sub,#livre-seal-test .ls-sub{font:bold 15px/1.1 Georgia;letter-spacing:2px;color:#d9bd8c}
#livre-demo .ld-paper{filter:drop-shadow(0 0 5px var(--accent));padding:17px 9px;color:#302016}
#livre-demo .ld-family{font:bold 18px/1.1 Georgia;padding:5px 0}
#livre-demo .ld-symbol{width:37px;height:37px;line-height:35px;font-size:26px;margin:7px auto 4px}
#livre-demo .ld-title{font:bold 25px/1.05 Georgia;margin:5px 0}
#livre-demo .ld-desc{font:bold 20px/1.12 Georgia}
#livre-demo .ld-command{bottom:13px;left:9%;width:82%;background:#34252b;color:#ffe4ad;border:1px solid #997344;border-radius:4px;padding:3px;font:bold 20px/1 Georgia}
#livre-demo .ld-result:not(:empty),#livre-seal-test .ls-result{position:absolute;z-index:6;bottom:0;left:30px;right:30px;padding:7px 12px;background:linear-gradient(#35263d,#19131f);border:2px solid #b99559;border-radius:9px 3px;color:#ffe1a3;text-shadow:0 2px 3px #000;font:bold 27px/1.15 Georgia}
#livre-seal-test .ls-heading{height:65px}#livre-seal-test .ls-title{font:bold 48px/1 Georgia}#livre-seal-test .ls-result{bottom:0;padding:5px 10px}#livre-seal-test .ls-status{font:bold 34px/1.05 Georgia;color:#e9caff}#livre-seal-test .ls-desc{font:bold 25px/1.1 Georgia;margin-top:3px}#livre-seal-test .ls-progress{display:flex;gap:6px;width:300px;margin:5px auto 0}
#livre-demo-side strong{display:block;color:#ffe4ad;border-bottom:1px solid #b99559;padding-bottom:5px}#livre-demo-side div{font-weight:bold}

/* Livre TEST 6 : titres libres et Sceau royal original. */
#livre-demo .ld-heading,#livre-seal-test .ls-heading,#livre-demo .ld-result:not(:empty),#livre-seal-test .ls-result{background:none!important;border:0!important;box-shadow:none!important;border-radius:0!important;text-shadow:0 2px 3px #000,0 0 5px #000,0 0 9px #000;-webkit-text-stroke:.45px #382316}
#livre-demo h1,#livre-seal-test .ls-title{color:#ffe1a3;text-shadow:0 2px 3px #000,0 0 6px #000;-webkit-text-stroke:.65px #382316}
#livre-demo .ld-family{background:none;border:0;color:#38251b;text-shadow:none;padding:4px 0;font:bold 18px/1.1 Georgia}
#livre-demo .ld-command{background:none;border:0;color:#38251b;text-shadow:none;font:bold 19px/1 Georgia;bottom:13px}
#livre-demo .ld-title{font:bold 23px/1.05 Georgia;color:#2b1b12}
#livre-demo .ld-desc{font:bold 18px/1.18 Georgia;color:#302016;text-shadow:none}
#livre-demo .ld-paper{filter:drop-shadow(0 0 4px var(--accent));padding:17px 12px}
#livre-demo .ld-name,#livre-seal-test .ls-player {
  box-sizing:border-box !important;
  position:relative !important;
  display:flex !important;
  flex-direction:column !important;
  align-items:center !important;
  justify-content:center !important;
  width:min(440px,92vw) !important;
  max-width:92vw !important;
  min-height:108px !important;
  margin:8px auto 12px !important;
  padding:20px 50px 20px 112px !important;
  background-color:transparent !important;
  background-image:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20800%20190%22%20preserveAspectRatio%3D%22none%22%3E%0A%3Cdefs%3E%0A%20%3ClinearGradient%20id%3D%22gold%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%23fff1b3%22%2F%3E%3Cstop%20offset%3D%22.28%22%20stop-color%3D%22%23f7b94d%22%2F%3E%3Cstop%20offset%3D%22.58%22%20stop-color%3D%22%239a5218%22%2F%3E%3Cstop%20offset%3D%22.78%22%20stop-color%3D%22%23e6a741%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23fff0a5%22%2F%3E%3C%2FlinearGradient%3E%0A%20%3ClinearGradient%20id%3D%22wood%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%235a2c24%22%2F%3E%3Cstop%20offset%3D%22.5%22%20stop-color%3D%22%2327151c%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%234b211d%22%2F%3E%3C%2FlinearGradient%3E%0A%20%3CradialGradient%20id%3D%22gem%22%3E%3Cstop%20stop-color%3D%22%23f3c8ff%22%2F%3E%3Cstop%20offset%3D%22.35%22%20stop-color%3D%22%23d15bff%22%2F%3E%3Cstop%20offset%3D%22.8%22%20stop-color%3D%22%236a16ae%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%232c0b57%22%2F%3E%3C%2FradialGradient%3E%0A%3C%2Fdefs%3E%0A%3C%21--%20carved%20irregular%20silhouette%20--%3E%0A%3Cpath%20d%3D%22M56%2043%20Q91%2016%20150%2028%20Q178%205%20218%2025%20Q350%2020%20382%2010%20L400%200%20418%2010%20Q464%2020%20582%2025%20Q625%205%20650%2028%20Q715%2013%20744%2043%20Q774%2049%20784%2071%20Q792%2092%20779%20110%20Q794%20137%20756%20151%20Q723%20182%20665%20166%20Q635%20186%20598%20164%20Q465%20173%20420%20177%20L400%20190%20380%20177%20Q300%20173%20205%20164%20Q166%20186%20134%20166%20Q77%20182%2043%20151%20Q7%20137%2022%20110%20Q8%2091%2016%2072%20Q24%2048%2056%2043Z%22%20fill%3D%22url%28%23wood%29%22%20stroke%3D%22url%28%23gold%29%22%20stroke-width%3D%2211%22%2F%3E%0A%3Cpath%20d%3D%22M57%2057%20Q94%2030%20154%2043%20Q190%2028%20218%2039%20L375%2028%20400%2016%20425%2028%20582%2039%20Q611%2028%20646%2043%20Q706%2030%20743%2057%20Q767%2078%20761%20109%20Q771%20131%20735%20140%20Q690%20164%20651%20151%20Q614%20166%20590%20152%20L421%20163%20400%20177%20379%20163%20210%20152%20Q180%20166%20148%20151%20Q106%20164%2065%20140%20Q29%20131%2039%20109%20Q31%2077%2057%2057Z%22%20fill%3D%22none%22%20stroke%3D%22%23f1b856%22%20stroke-width%3D%223%22%20opacity%3D%22.85%22%2F%3E%0A%3C%21--%20baroque%20curled%20wings%20on%20both%20sides%20--%3E%0A%3Cg%20fill%3D%22none%22%20stroke%3D%22url%28%23gold%29%22%20stroke-linecap%3D%22round%22%3E%0A%3Cpath%20d%3D%22M58%2099%20Q-10%2032%2050%2018%20Q12%2050%2091%2057%20Q55%2018%20120%209%20Q91%2038%20141%2043%22%20stroke-width%3D%2213%22%2F%3E%0A%3Cpath%20d%3D%22M58%20102%20Q-10%20157%2054%20171%20Q15%20135%2095%20134%20Q63%20174%20123%20180%20Q95%20148%20144%20147%22%20stroke-width%3D%2212%22%2F%3E%0A%3Cpath%20d%3D%22M742%2099%20Q810%2032%20750%2018%20Q788%2050%20709%2057%20Q745%2018%20680%209%20Q709%2038%20659%2043%22%20stroke-width%3D%2213%22%2F%3E%0A%3Cpath%20d%3D%22M742%20102%20Q810%20157%20746%20171%20Q785%20135%20705%20134%20Q737%20174%20677%20180%20Q705%20148%20656%20147%22%20stroke-width%3D%2212%22%2F%3E%0A%3C%2Fg%3E%0A%3C%21--%20purple%20curled%20silk%20accents%20--%3E%0A%3Cg%20fill%3D%22none%22%20stroke%3D%22%238e26b7%22%20stroke-width%3D%2210%22%20opacity%3D%22.88%22%3E%0A%3Cpath%20d%3D%22M84%2030%20Q36%2010%2040%2050%20Q68%2065%2093%2048%22%2F%3E%0A%3Cpath%20d%3D%22M84%20158%20Q36%20179%2040%20140%20Q68%20125%2093%20142%22%2F%3E%0A%3Cpath%20d%3D%22M716%2030%20Q764%2010%20760%2050%20Q732%2065%20707%2048%22%2F%3E%0A%3Cpath%20d%3D%22M716%20158%20Q764%20179%20760%20140%20Q732%20125%20707%20142%22%2F%3E%0A%3C%2Fg%3E%0A%3C%21--%20amethyst%20crests%20--%3E%0A%3Cg%20fill%3D%22url%28%23gem%29%22%20stroke%3D%22url%28%23gold%29%22%20stroke-width%3D%226%22%3E%0A%3Cpath%20d%3D%22M400%201%20L425%2031%20400%2056%20375%2031Z%22%2F%3E%0A%3Cpath%20d%3D%22M400%20137%20L425%20163%20400%20189%20375%20163Z%22%2F%3E%0A%3Cpath%20d%3D%22M39%2078%20L58%2099%2039%20120%2020%2099Z%22%2F%3E%0A%3Cpath%20d%3D%22M761%2078%20L780%2099%20761%20120%20742%2099Z%22%2F%3E%0A%3C%2Fg%3E%0A%3C%21--%20gold%20flourishes%20--%3E%0A%3Cg%20fill%3D%22none%22%20stroke%3D%22%23ffcf74%22%20stroke-width%3D%224%22%20opacity%3D%22.95%22%3E%0A%3Cpath%20d%3D%22M146%2043%20Q173%2016%20202%2044%20Q175%2032%20163%2062%20Q191%2047%20218%2045%22%2F%3E%0A%3Cpath%20d%3D%22M654%2043%20Q627%2016%20598%2044%20Q625%2032%20637%2062%20Q609%2047%20582%2045%22%2F%3E%0A%3Cpath%20d%3D%22M146%20148%20Q173%20175%20202%20148%20Q175%20160%20163%20130%20Q191%20145%20218%20147%22%2F%3E%0A%3Cpath%20d%3D%22M654%20148%20Q627%20175%20598%20148%20Q625%20160%20637%20130%20Q609%20145%20582%20147%22%2F%3E%0A%3C%2Fg%3E%0A%3C%2Fsvg%3E") !important;
  background-position:center !important;
  background-size:100% 100% !important;
  background-repeat:no-repeat !important;
  border:0 !important;
  border-radius:0 !important;
  box-shadow:none !important;
  transform:none !important;
  overflow:visible !important;
  color:#ffe6a4 !important;
  text-align:center !important;
  text-shadow:0 2px 3px #160b10,0 0 7px #b25b33 !important;
  animation:none !important;
}
#livre-demo .ld-name::before,#livre-seal-test .ls-player::before {
  content:'🐾' !important;
  position:absolute !important;
  left:42px !important;
  top:50% !important;
  transform:translateY(-50%) !important;
  width:55px !important;
  height:55px !important;
  display:flex !important;
  align-items:center !important;
  justify-content:center !important;
  border:3px ridge #f5ca77 !important;
  border-radius:50% !important;
  background:radial-gradient(circle at 38% 30%,#8434a6,#361143 75%) !important;
  box-shadow:0 0 0 3px #4a2132,0 0 14px #cf6aff99,inset 0 0 8px #e6bb6d !important;
  font:27px/1 sans-serif !important;
}
#livre-demo .ld-name .aub-seal-name,#livre-seal-test .ls-player .aub-seal-name {
  display:block !important;
  width:100% !important;
  max-width:100% !important;
  font:bold 26px/1.18 Georgia,serif !important;
  color:#ffe6a4 !important;
  text-align:center !important;
  overflow-wrap:anywhere !important;
  text-shadow:0 2px 3px #160b10,0 0 7px #b25b33 !important;
}
#livre-demo .ld-name,#livre-seal-test .ls-player{width:320px!important;max-width:320px!important;height:64px!important;min-height:64px!important;margin:0 auto!important;padding:10px 36px 10px 82px!important;z-index:6!important;flex:none!important}
#livre-demo .ld-name::before,#livre-seal-test .ls-player::before{left:29px!important;width:39px!important;height:39px!important;font-size:20px!important}
#livre-demo .ld-name .aub-seal-name,#livre-seal-test .ls-player .aub-seal-name{font-size:23px!important;line-height:1.1!important}
`;document.head.append(st);}
function livreDemoBook(){return`<svg class="ld-book" viewBox="0 0 500 170"><defs><linearGradient id="ldpaper" x2="0" y2="1"><stop stop-color="#fff1cd"/><stop offset="1" stop-color="#96703f"/></linearGradient><linearGradient id="ldgold"><stop stop-color="#715022"/><stop offset=".5" stop-color="#ffe4a2"/><stop offset="1" stop-color="#9c7131"/></linearGradient></defs>${[false,true].map((r,i)=>`<g ${r?'transform="translate(500 0) scale(-1 1)"':''}><g class="ld-${r?'right':'left'}"><path d="M250 65Q130 12 27 45L5 130Q130 111 250 157Z" fill="#392218" stroke="url(#ldgold)" stroke-width="4"/><path d="M250 60Q130 14 35 40L17 121Q130 101 250 148Z" fill="#96713e" stroke="#d8b475" stroke-width="2"/><path d="M250 55Q130 7 39 34L24 105Q130 85 250 137Z" fill="url(#ldpaper)" stroke="#d7b574"/>${[45,54,63,72,81,90].map(y=>`<path d="M45 ${y} Q137 ${y-24} 233 ${y+18}" fill="none" stroke="#9c7744"/>`).join('')}<ellipse cx="145" cy="72" rx="35" ry="24" fill="none" stroke="#9c7744"/><path d="M12 107L35 112L30 132L5 130Z" fill="url(#ldgold)"/></g></g>`).join('')}<path class="ld-turn" d="M250 55Q370 7 461 34L476 105Q370 85 250 137Z" fill="url(#ldpaper)" stroke="#d9b677"/><path d="M250 55V151" stroke="#8e6335" stroke-width="3"/><path d="M120 114L141 117L127 166L115 155L101 160Z" fill="#31517d" stroke="#c3a063"/></svg>`;}
const LIVRE_OPEN_MS=3000,LIVRE_READ_MS=20000,LIVRE_CHOICE_MS=90000;
function livreDemoScene(ids,name,ms,resolution=false,force,live=false){livreDemoStyle();const root=document.createElement('div');root.id='livre-demo';root.className='dim-scene dim-cinematic'+(resolution?'':' ld-offer');root.style.cssText='position:fixed;inset:0;z-index:99990;display:grid;place-items:center;pointer-events:none;overflow:hidden;animation:none';const scale=Math.min(1,window.innerWidth/800,window.innerHeight/550);const stage=document.createElement('div');stage.className='ld-stage';stage.style.setProperty('--ld-scale',scale);const win=force===undefined?Math.random()<.25:force;stage.innerHTML=`<div class="ld-heading"><div class="ld-sub">LA BIBLIOTHÈQUE DU SYMON${live?'':' · MODE TEST'}</div><h1>Le Livre des Choix</h1></div><div class="ld-name aub-royal-seal"><span class="aub-seal-name">${raidSafe(name)}</span></div>${livreDemoBook()}<div class="ld-options">${ids.map((id,j)=>{const d=livreDemoData[id],g=Math.floor(id/5);return`<div class="ld-paper ld-${['gold','blue','purple'][g]}" style="--accent:${livreDemoColors[g]};--delay:${resolution?0:1.7}s"><div class="ld-sheet"></div><div class="ld-roll" style="top:0"></div><div class="ld-roll" style="bottom:0"></div><div class="ld-family">${livreDemoFamilies[g]}</div><div class="ld-symbol">${d[2]}</div><div class="ld-title">${d[0]}</div><div class="ld-desc">${d[1]}</div><div class="ld-command">${resolution?(live?'CHOIX':'MODE TEST'):'!choix '+(j+1)}</div></div>`}).join('')}</div><div class="ld-result"></div>`;root.append(stage);document.body.append(root);const cv=document.createElement('canvas');cv.width=760;cv.height=510;cv.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2';stage.append(cv);const ctx=cv.getContext('2d'),start=performance.now(),id=ids[0],g=Math.floor(id/5),color=resolution?livreDemoColors[g]:'#e9bd67';let raf;const sprite=livreGlowSprite(color);const pts=Array.from({length:95},()=>[Math.random()*6.28,30+Math.random()*170,Math.random()*3+1,Math.random()*6]);function frame(now){let t=(now-start)/1000;ctx.clearRect(0,0,760,510);ctx.save();ctx.globalCompositeOperation='lighter';for(const[a,v,r,p]of pts){let age=(t+p)%4;ctx.globalAlpha=Math.sin(age*Math.PI/4)*.7;const x=380+Math.cos(a)*v*age/2,y=360+Math.sin(a)*v*.4-age*55,d=r*2+12;ctx.drawImage(sprite,x-d/2,y-d/2,d,d)}ctx.shadowBlur=0;ctx.globalAlpha=.6;if(resolution&&t>1){let x=380,y=260;ctx.strokeStyle=color;ctx.lineWidth=2;for(let j=0;j<3;j++){ctx.beginPath();ctx.arc(x,y,100+j*24,t*(j%2?1:-1),t*(j%2?1:-1)+5.5);ctx.stroke()}if(g===2){for(let j=0;j<7;j++){ctx.beginPath();ctx.moveTo(x,y);for(let k=1;k<7;k++){let a=j*.897+Math.sin(k*8+j)*.17;ctx.lineTo(x+Math.cos(a)*k*24,y+Math.sin(a)*k*24)}ctx.stroke()}}if([3,5,6,9].includes(id)){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(t*5)*85,y+Math.sin(t*5)*85);ctx.stroke()}let n=id===10&&!win?0:livreDemoData[id][3];if(t>2&&n){ctx.globalAlpha=Math.min(1,(t-2)*2);for(let j=0;j<n;j++){let xx=x+(j-(n-1)/2)*55;ctx.fillStyle='#302638';ctx.strokeStyle=color;ctx.fillRect(xx-22,y+35,44,64);ctx.strokeRect(xx-22,y+35,44,64);ctx.fillStyle=color;ctx.font='24px Georgia';ctx.textAlign='center';ctx.fillText('✧',xx,y+74)}}}ctx.restore();raf=requestAnimationFrame(frame)}if(ctx)raf=requestAnimationFrame(frame);if(resolution){setTimeout(()=>{if(root.isConnected)stage.querySelector('.ld-result').textContent=id===10?(win?'Trois Full Arts manquantes !':'Le Livre se referme… aucune récompense.'):id===11?(live?'Sacrifice à confirmer':'Sacrifice à confirmer · simulation'):livreDemoData[id][1]},2500)}return new Promise(resolve=>setTimeout(()=>{cancelAnimationFrame(raf);root.remove();resolve()},ms));}
function livreDemoClear(){if(livreDemoPending){clearInterval(livreDemoPending.timer);livreDemoPending.root.remove();livreDemoPending=null;}}
function livreDemoCompact(ids,name,duration=LIVRE_CHOICE_MS){livreDemoClear();livreDemoStyle();const root=document.createElement('div');root.id='livre-demo-side';root.innerHTML=`<strong>Le Livre des Choix</strong><div>${raidSafe(name)} · TEST · <span>${Math.ceil(duration/1000)} s</span></div>${ids.map((id,j)=>`<div style="color:${livreDemoColors[Math.floor(id/5)]}">!choix ${j+1} — ${livreDemoData[id][0]}</div>`).join('')}`;document.body.append(root);const until=Date.now()+duration;const state={ids,name,root,timer:setInterval(()=>{let t=Math.ceil((until-Date.now())/1000);if(t<=0){livreDemoClear();return}const label=root.querySelector('span');if(label.textContent!==t+' s')label.textContent=t+' s'},250)};livreDemoPending=state;}
function livreDemoCommand(cmd,arg,name){if(cmd==='testsceau'){if(!/^[1-7]$/.test(arg||''))return;livreDemoClear();aubQueueScene('dimension',100,async()=>{await livreSealDemo(Number(arg),name);return 100});return;}if(cmd==='choix'){if(!livreDemoPending||!['1','2','3'].includes(arg))return;const id=livreDemoPending.ids[Number(arg)-1];livreDemoClear();aubQueueScene('dimension',100,async()=>{await livreDemoScene([id],name,6000,true);if(id===14)await livreSealDemo(1,name);return 100});return;}if(cmd==='testchoix'&&(!arg||Number(arg)<1||Number(arg)>15))return;if(cmd==='testambition'&&!['0','1'].includes(arg))return;livreDemoClear();const ids=[0,5,10].map(i=>i+Math.floor(Math.random()*5));if(cmd==='testlivrecompact'){livreDemoCompact(ids,name);return;}aubQueueScene('dimension',100,async()=>{if(cmd==='testlivre'){await livreDemoScene(ids,name,LIVRE_OPEN_MS+LIVRE_READ_MS);livreDemoCompact(ids,name,LIVRE_CHOICE_MS-LIVRE_READ_MS);}else{await livreDemoScene([cmd==='testambition'?10:Number(arg)-1],name,6000,true,cmd==='testambition'?arg==='1':undefined);if(cmd==='testchoix'&&arg==='15')await livreSealDemo(1,name);}return 100;});}
async function livreSealDemo(n,name,history=null){
livreDemoStyle();
const names=["de l’Oubli","du Silence","du Temps","de la Vérité","de l’Âme","du Néant","de l’Absolu"],romans=['I','II','III','IV','V','VI','VII'],people=['Rawend2278','Pikendil','Absinnte','Aciz','Tormod','Spellitos',name];people[n-1]=name;if(history){for(let i=0;i<n;i++)people[i]=history[i].name;}
const symbols=['M-13 0Q0 -17 13 0Q0 17 -13 0Z M-15 15L15 -15','M-14 -7L0 -16L14 -7V7L0 16L-14 7Z M-9 0H9','M-11 -15H11L-11 15H11Z','M0 -16L14 0L0 16L-14 0Z M-5 0A5 5 0 1 0 5 0A5 5 0 1 0 -5 0','M0 16Q-24 0 -12 -12Q-5 -18 0 -7Q5 -18 12 -12Q24 0 0 16Z','M0 -15A15 15 0 1 0 0 15A15 15 0 1 0 0 -15M0 -7A7 7 0 1 0 0 7A7 7 0 1 0 0 -7','M0 -19L5 -5L19 0L5 5L0 19L-5 5L-19 0L-5 -5Z'];
const root=document.createElement('div');root.className='dim-scene dim-cinematic';root.id='livre-seal-test';root.style.cssText='position:fixed;inset:0;display:grid;place-items:center;pointer-events:none;z-index:99990;background:transparent!important;animation:none!important';
const scale=Math.min(1,window.innerWidth/800,window.innerHeight/650),stage=document.createElement('div');stage.style.cssText=`position:relative;width:760px;height:610px;transform:scale(${scale});text-align:center;color:#f5d69c;font-family:Georgia;text-shadow:0 2px 5px #000,0 0 12px #000;flex:none`;
const points=names.map((_,i)=>[200+116*Math.sin(i*2*Math.PI/7),200-116*Math.cos(i*2*Math.PI/7)]);
stage.innerHTML=`<style>#livre-seal-test .ls-medal{transition:opacity 1s}#livre-seal-test .ls-active{filter:drop-shadow(0 0 7px #d6a5ff) brightness(1.5);animation:lsPulse .65s infinite alternate}#livre-seal-test .ls-broken{opacity:.55}#livre-seal-test .ls-crack{opacity:0}#livre-seal-test .ls-broken .ls-crack{opacity:1}#livre-seal-test .ls-door{transition:transform 4s ease}#livre-seal-test .ls-open .ls-left{transform:translateX(-175px)}#livre-seal-test .ls-open .ls-right{transform:translateX(175px)}#livre-seal-test .ls-light{opacity:.1;transition:opacity 4s}#livre-seal-test .ls-open .ls-light{opacity:1}@keyframes lsPulse{to{opacity:.55}}@keyframes lsSpin{to{transform:rotate(360deg)}}@keyframes lsAppear{from{opacity:0;transform:scale(.75)}to{opacity:1;transform:scale(1)}}</style><div class="ls-heading"><div class="ls-sub">LA BIBLIOTHÈQUE DU SYMON${history?'':' · TEST'}</div><div class="ls-title">Les Sept Sceaux du Symon</div></div><div class="ls-player aub-royal-seal"><span class="aub-seal-name">${raidSafe(name)}</span></div><svg viewBox="0 0 400 400" style="display:block;width:400px;height:400px;margin:0 auto;filter:drop-shadow(0 0 15px #8c57b9);animation:lsAppear 1.8s both"><defs><radialGradient id="lsStone"><stop stop-color="#4c3b55"/><stop offset="1" stop-color="#19151f"/></radialGradient><linearGradient id="lsGold"><stop stop-color="#6f502b"/><stop offset=".45" stop-color="#e4c78c"/><stop offset="1" stop-color="#80633e"/></linearGradient><radialGradient id="lsLight"><stop stop-color="#fff7db"/><stop offset=".3" stop-color="#d9b6ff"/><stop offset="1" stop-color="#372052"/></radialGradient><clipPath id="lsClip"><circle cx="200" cy="200" r="151"/></clipPath></defs><circle cx="200" cy="200" r="181" fill="#17131d" stroke="url(#lsGold)" stroke-width="4"/><circle cx="200" cy="200" r="169" fill="#211a29" stroke="#8e7551" stroke-width="2"/><g style="transform-origin:200px 200px;animation:lsSpin 65s linear infinite">${Array.from({length:42},(_,i)=>`<g transform="rotate(${i*360/42} 200 200)"><path d="M196 34L200 26L204 34M200 26V38" stroke="#aa8d59" fill="none"/></g>`).join('')}</g><circle class="ls-light" cx="200" cy="200" r="152" fill="url(#lsLight)"/><g clip-path="url(#lsClip)">${[0,1].map(i=>`<g class="ls-door ls-${i?'right':'left'}"><g ${i?'transform="translate(400 0) scale(-1 1)"':''}><path d="M200 45A155 155 0 0 0 200 355Z" fill="url(#lsStone)" stroke="url(#lsGold)" stroke-width="2"/><path d="M200 78L115 115L70 200L115 285L200 322M200 108L135 135L100 200L135 265L200 292M200 135L145 165L145 235L200 265" fill="none" stroke="#92774d"/></g></g>`).join('')}</g><g class="ls-center"><path d="M200 145L248 173V227L200 255L152 227V173Z" fill="#19131f" stroke="url(#lsGold)" stroke-width="2"/><text x="200" y="200" fill="#e1c58d" font-size="35" text-anchor="middle">VII</text><text x="200" y="220" fill="#bda37b" font-size="9" text-anchor="middle">LA SALLE INTERDITE</text></g>${points.map(([x,y],i)=>`<g class="ls-medal ${i<n-1?'ls-broken':''}" transform="translate(${x} ${y})"><circle r="30" fill="#211a2b" stroke="url(#lsGold)" stroke-width="2.5"/><circle r="24" fill="#34263d" stroke="#8c7657" stroke-dasharray="2 4"/><path d="${symbols[i]}" fill="none" stroke="#e2c695" stroke-width="1.8"/><path class="ls-crack" d="M-21 -23L-6 -9L-11 2L8 10L18 24" fill="none" stroke="#d7a8ff" stroke-width="2.5"/><text y="42" text-anchor="middle" fill="#d2b88b" font-size="10">${romans[i]}</text><text class="ls-inscription" y="53" text-anchor="middle" fill="#f2d8ff" font-size="9"></text></g>`).join('')}</svg><div class="ls-result"><div class="ls-status">Le savoir interdit s’éveille…</div><div class="ls-desc">${n-1} / 7 sceaux brisés</div><div class="ls-progress">${names.map((_,i)=>`<i style="flex:1;height:5px;border-radius:4px;background:${i<n-1?'#c59bff':'#514656'}"></i>`).join('')}</div></div>`;
root.append(stage);document.body.append(root);const q=s=>stage.querySelector(s),medals=[...stage.querySelectorAll('.ls-medal')],wait=ms=>new Promise(r=>setTimeout(r,ms));const cv=document.createElement('canvas');cv.width=760;cv.height=610;cv.style.cssText='position:absolute;inset:0;pointer-events:none;z-index:2';stage.append(cv);const ctx=cv.getContext('2d');let raf=0;const sprite=livreGlowSprite('#b276ff');
if(history)for(let i=0;i<n-1;i++)medals[i].querySelector('.ls-inscription').textContent=people[i];
function burst(){if(!ctx)return;const[px,py]=points[n-1],x=180+px,y=q('svg').offsetTop+py,start=performance.now(),ps=Array.from({length:n===7?220:100},()=>[Math.random()*6.283,25+Math.random()*145,1+Math.random()*4]);function frame(now){const t=(now-start)/1000,p=Math.min(1,t/3.5);ctx.clearRect(0,0,760,610);ctx.globalCompositeOperation='lighter';ctx.globalAlpha=1-p;ctx.fillStyle='#d9b4ff';for(const[a,v,s]of ps){const xx=x+Math.cos(a)*v*t,yy=y+Math.sin(a)*v*t+t*t*8,d=s*2+12;ctx.drawImage(sprite,xx-d/2,yy-d/2,d,d);ctx.fillRect(xx,yy,s,s*1.7)}ctx.globalAlpha=1;ctx.shadowBlur=0;ctx.globalCompositeOperation='source-over';if(p<1)raf=requestAnimationFrame(frame);else ctx.clearRect(0,0,760,610)}raf=requestAnimationFrame(frame)}
try{await wait(2500);if(n===7){for(let i=0;i<6;i++){medals[i].classList.add('ls-active');q('.ls-player .aub-seal-name').textContent=people[i];q('.ls-status').textContent='Libérateur '+romans[i];q('.ls-desc').textContent='Sceau '+names[i];medals[i].querySelector('.ls-inscription').textContent=people[i];await wait(1300);medals[i].classList.remove('ls-active')}}q('.ls-player .aub-seal-name').textContent=name;medals[n-1].classList.add('ls-active');q('.ls-status').textContent='Le Sceau '+names[n-1]+' se fissure…';await wait(2500);medals.forEach(m=>m.classList.remove('ls-active'));medals[n-1].classList.add('ls-broken');medals[n-1].querySelector('.ls-inscription').textContent=name;burst();q('.ls-status').textContent='Sceau '+romans[n-1]+' brisé';q('.ls-desc').textContent='Libérateur du Symon · '+n+' / 7';q('.ls-progress').children[n-1].style.background='#c59bff';await wait(3000);if(n===7){stage.classList.add('ls-open');q('.ls-center').style.opacity='0';medals.forEach(m=>m.style.opacity='.15');q('.ls-status').textContent='LES SEPT SCEAUX ONT CÉDÉ';q('.ls-desc').textContent='La Salle interdite est désormais ouverte.';await wait(9200)}else{q('.ls-desc').textContent='Ton nom est gravé dans l’histoire de l’Auberge.';await wait(4000)}}finally{cancelAnimationFrame(raf);root.remove()}
}
async function aventaDemo(name,real=false){
const root=document.createElement('div');root.className='dim-scene dim-cinematic';root.id='aub-aventa-test';root.style.cssText='position:fixed;inset:0;z-index:99990;pointer-events:none;overflow:hidden;display:grid;place-items:center;animation:none';
document.body.append(root);
const vw=root.clientWidth||window.innerWidth||760,vh=root.clientHeight||window.innerHeight||510;
const stage=document.createElement('div');stage.style.cssText='position:relative;width:760px;height:510px;transform:scale('+Math.min(1,vw/780,vh/530)+');font-family:Georgia,serif;text-align:center;color:#ffe0a0';root.append(stage);
const style=document.createElement('style');style.textContent=`#aub-aventa-test .avtitle{position:absolute;top:0;left:50%;transform:translateX(-50%);white-space:nowrap;padding:0;background:none;border:0;font-size:34px;font-weight:bold;text-shadow:0 2px 3px #000,0 0 5px #000;-webkit-text-stroke:.6px #392219}#aub-aventa-test .avcard{position:absolute;left:50%;top:48%;width:112px;height:164px;opacity:0;transition:transform 1.8s ease,opacity 1.4s;will-change:transform,opacity}#aub-aventa-test .avcard img{width:100%;height:100%;object-fit:contain}#aub-aventa-test .avqty{position:absolute;bottom:-12px;left:50%;transform:translateX(-50%);background:none;border:0;padding:0;font:bold 24px Georgia;text-shadow:0 2px 4px #000,0 0 4px #000}#aub-aventa-test .avring{position:absolute;left:155px;top:54px;width:450px;height:390px;opacity:.65;animation:aventaSpin 35s linear infinite} @keyframes aventaSpin{to{transform:rotate(360deg)}}`;root.append(style);
const title=document.createElement('div');title.className='avtitle';title.textContent="La Fusion de l’Aventa";stage.append(title);
const ring=document.createElement('div');ring.className='avring';ring.innerHTML='<svg viewBox="0 0 400 400" width="100%" height="100%"><g fill="none" stroke="#c39ae8"><circle cx="200" cy="200" r="185" stroke-width="2"/><circle cx="200" cy="200" r="174" stroke-dasharray="3 9"/><circle cx="200" cy="200" r="125"/><path d="M200 25L366 254L97 342L97 58L366 146L200 375L34 146L303 58L303 342L34 254Z"/></g></svg>';stage.append(ring);
const core=document.createElement('div');core.style.cssText='position:absolute;left:180px;top:50px;width:400px;height:400px;background:radial-gradient(circle,#fff1bc 0%,#d6a64c 10%,#a95fe788 28%,transparent 65%);opacity:0;transform:scale(.1);transition:opacity 1.5s,transform 2s';stage.append(core);
const ids=[16,26,28,44,58],names=['Kaze','Valshekeyrie','HN_Darkounet','Legendaires','Sonata'];const cards=ids.map((id,i)=>{const el=document.createElement('div');el.className='avcard';const c=getCardByNumber(id);if(c&&c.image){const img=document.createElement('img');img.src=c.image;el.append(img)}else{el.textContent=names[i];el.style.background='#302039'}const qty=document.createElement('div');qty.className='avqty';qty.textContent='×'+(i===4?1:10);el.append(qty);el.style.transform='translate(-50%,-50%) scale(.3)';stage.append(el);return el});
const lion=document.createElement('div');lion.style.cssText='position:absolute;left:285px;top:155px;width:190px;height:210px;opacity:0;transform:scale(.6);transition:opacity 1.2s,transform 1.5s';lion.innerHTML='<svg viewBox="0 0 180 200"><path d="M90 5L167 30V104Q167 157 90 193Q13 157 13 104V30Z" fill="#19151d" stroke="#e9c46b" stroke-width="5"/><path d="M44 48L90 27L136 48L153 91L135 130L90 164L45 130L27 91Z" fill="#d5a448"/><path d="M52 56L75 64L90 48L105 64L128 56L137 86L120 105L125 124L90 151L55 124L60 105L43 86Z" fill="#986324"/><path d="M56 66L78 77L90 67L102 77L124 66L128 93L112 113L90 133L68 113L52 93Z" fill="#f0c66c"/><path d="M59 86L79 91L73 97L61 94ZM121 86L101 91L107 97L119 94ZM78 106L102 106L90 117Z" fill="#211923"/><path d="M49 32L58 13L77 26L90 8L103 26L122 13L131 32L122 44H58Z" fill="#f3d183"/></svg>';stage.append(lion);
const canvas=document.createElement('canvas');canvas.width=760;canvas.height=510;canvas.style.cssText='position:absolute;inset:0;pointer-events:none';stage.append(canvas);const ctx=canvas.getContext('2d');
const status=document.createElement('div');status.style.cssText='position:absolute;bottom:0;left:50%;transform:translateX(-50%);white-space:nowrap;background:none;border:0;padding:0;font:bold 24px Georgia;text-shadow:0 2px 4px #000,0 0 5px #000';status.textContent=real?'41 cartes · Fusion confirmée':'41 cartes · MODE TEST';stage.append(status);
const timers=[];const later=(fn,ms)=>timers.push(setTimeout(fn,ms));let raf=0;const start=performance.now();const particles=[];function burst(at,n,inward,colors,life){for(let i=0;i<n;i++)particles.push({at:at+Math.random()*.6,life:life*(.65+Math.random()*.35),inward,a:Math.random()*Math.PI*2,r:100+Math.random()*260,size:1+Math.random()*3,color:colors[i%colors.length]})}burst(4,120,true,['#b880f4','#f4c968','#e4c4ff'],4.8);burst(9,90,false,['#f5cb4f','#e34548','#fff0b4'],3.8);burst(13,80,false,['#ffe3a2','#f6bb4f','#dcb2ff'],4.5);
function frame(now){if(!root.isConnected||!ctx)return;const t=(now-start)/1000;ctx.clearRect(0,0,760,510);for(const p of particles){const f=(t-p.at)/p.life;if(f<0||f>1)continue;const r=p.r*(p.inward?1-f:f),a=p.a+(p.inward?f*3:0);ctx.globalAlpha=Math.sin(Math.PI*f)*.9;ctx.fillStyle=p.color;ctx.fillRect(380+Math.cos(a)*r,240+Math.sin(a)*r*.65,p.size,p.size)}ctx.globalAlpha=1;raf=requestAnimationFrame(frame)}raf=requestAnimationFrame(frame);
const pos=[[-260,55,-13],[-130,0,-7],[0,-15,0],[130,0,7],[260,55,13]];cards.forEach((c,i)=>later(()=>{const[x,y,a]=pos[i];c.style.opacity=1;c.style.transform=`translate(-50%,-50%) translate(${x}px,${y}px) rotate(${a}deg)`},i*280));
later(()=>{status.textContent='Le sacrifice des 41 exemplaires';core.style.opacity=1;core.style.transform='scale(1.3)';cards.forEach((c,i)=>later(()=>{c.style.opacity=0;c.style.transform='translate(-50%,-50%) rotate(35deg) scale(.04)'},i*300))},4000);
later(()=>{status.textContent='La renaissance du lion belge';lion.style.opacity=1;lion.style.transform='scale(1)';core.style.transform='scale(1.8)'},9000);
await new Promise(resolve=>setTimeout(resolve,13000));timers.forEach(clearTimeout);cancelAnimationFrame(raf);root.remove();
aubExtraRevealFullArt({number:117,image:'https://cdn.streamelements.com/uploads/01m95sw2kxxxtz6ycvzevy43yw.webp'},name);
await new Promise(resolve=>setTimeout(resolve,6400));
}
const AVENTA_RECIPE= [[16,10],[26,10],[28,10],[44,10],[58,1]];
const aventaRequests= new Map(),aventaPending= new Set();
function aventaPlan(st,c,l,key,name,commit=false){
if(st.aventaHistory?.some(x=>x.key===key)||dimOwn(c,l,key,117))throw Error('Aventa déjà obtenue');
const missing=AVENTA_RECIPE.filter(([id,n])=>Number(c[key]?.[id]||0)<n);
if(missing.length)throw Error('Manque '+missing.map(([id,n])=>'#'+id+' ×'+(n-Number(c[key]?.[id]||0))).join(' · '));
if(!commit)return;
if(!Array.isArray(l[key]))throw Error('Liste de collection invalide');
for(const[id,n]of AVENTA_RECIPE){c[key][id]=Number(c[key][id])-n;if(c[key][id]===0)dimRemove(c,l,key,id);}
dimGrant(c,l,key,117);
st.aventaHistory??=[];st.aventaHistory.push({key,name,date:new Date().toISOString(),order:st.aventaHistory.length+1});
}
async function aventaCommand(name,confirm){
const key=name.toLowerCase();
if(!cosmicReal(name)||!storeLoaded)return aubNotice('Aventa : widget réel et collections chargées requis');
if(!getCardByNumber(117))return aubNotice('Aventa : carte #117 non configurée');
if(aventaPending.has(key))return aubNotice(name+' · Aventa en cours');
if(confirm){
const until=aventaRequests.get(key);aventaRequests.delete(key);
if(!until||Date.now()>until)return aubNotice(name+' · Demande expirée : !fusionaventa');
aventaPending.add(key);
aubQueueScene('dimension',100,async()=>{
try{
await dimTransaction((st,c,l)=>aventaPlan(st,c,l,key,name,true));
try{await aventaDemo(name,true);}catch(e){console.error('[AVENTA] Animation',e);document.getElementById('aub-aventa-test')?.remove();aubNotice(name+' · #117 sauvegardée');}
}catch(e){console.error('[AVENTA]',e);aubNotice(name+' · Aventa : '+e.message);}
finally{aventaPending.delete(key);}
return 100;
});
}else{
if(aventaRequests.get(key)>Date.now())return aubNotice(name+' · Confirme avec !fusionaventaOK');
aventaPending.add(key);
try{await aubMutationQueue;const st=await dimRead();aventaPlan(st,revealedCountsByUser,revealedCardsByUser,key,name);aventaRequests.set(key,Date.now()+45000);aubNotice(name+' · Sacrifice de 41 cartes : !fusionaventaOK sous 45 s');}
catch(e){aubNotice(name+' · '+e.message);}finally{aventaPending.delete(key);}
}
}
window.addEventListener('onEventReceived',e=>{const d=e.detail||{},m=d.event?.data||d.event||{};if(d.listener!=='message')return;const cmd=String(m.text||m.message||'').trim().toLowerCase(),name=String(m.nick||m.username||m.displayName||'').trim();if(name&&['!fusionaventa','!fusionaventaok'].includes(cmd))void aventaCommand(name,cmd.endsWith('ok'));});
function livrePlayer(st,k){st.livre??={};return st.livre[k]??={};}
function livrePool(c,l,k,type='ordinary'){return aubAllCards().filter(x=>!cosmicProtected(x.number)&&Number(fieldData[`card${x.number}Percentage`])>0&&!dimOwn(c,l,k,x.number)&&(type==='fa'?AUB_FULL_ART_IDS.has(x.number):type==='epic'?x.stars>=3:type==='cosmic'?x.number>=63&&x.number<=94:true));}
function livreGive(c,l,k,type,n){const pool=livrePool(c,l,k,type),ids=[];while(n--&&pool.length){const id=pool.splice(Math.floor(Math.random()*pool.length),1)[0].number;dimGrant(c,l,k,id);ids.push(id);}return ids;}
const LIVRE_SEALS=[['Oubli','œil barré'],['Silence','rune scellée'],['Temps','sablier'],['Vérité','œil losange'],['Âme','cœur'],['Néant','cercle'],['Absolu','étoile']];
function livreSealEligible(st,k){const h=st.sealHistory??[];return Array.isArray(h)&&h.length<7&&!h.some(x=>x.key===k)&&!st.forbiddenRoomOpenedAt;}
function livreSealClaim(st,k,name,now){if(!livreSealEligible(st,k))return null;const h=st.sealHistory??=[];const[seal,symbol]=LIVRE_SEALS[h.length];const date=new Date(now).toISOString();h.push({key:k,name,order:h.length+1,seal,symbol,date,title:'Libérateur du Symon'});if(h.length===7)st.forbiddenRoomOpenedAt=date;return aubClone(h);}
function livreEligible(st,c,l,k,now){const p=livrePlayer(st,k),fa=livrePool(c,l,k,'fa').length,ordinary=livrePool(c,l,k).length;return[livrePool(c,l,k,'cosmic').length>0,!p.draws,!p.voyages,now-Number(aubExtraCooldowns[k]||0)<AUB_EXTRA_PERIOD,ordinary>0,!p.patience&&fa>0,!(p.perseverance>now),!(p.exploration>now),!p.transmutation&&livrePool(c,l,k,'epic').length>0,true,fa>0,fa>0&&aubAllCards().some(x=>x.stars===4&&!cosmicProtected(x.number)&&dimOwn(c,l,k,x.number)),ordinary>0&&!(p.curse>now),fa>0&&ordinary>=6&&aubAllCards().some(x=>aubTier(x)===6&&!cosmicProtected(x.number)&&dimOwn(c,l,k,x.number)),livreSealEligible(st,k)];}
function livreMessage(msg){aubNotice(msg);console.info('[LIVRE]',msg);}
async function livreOffer(name){const k=name.toLowerCase();const ids=await dimTransaction((st,c,l)=>{const p=livrePlayer(st,k),now=Date.now();if(p.offer?.until>now||p.pending?.until>now)return[];const eligible=livreEligible(st,c,l,k,now);const ids=[0,5,10].map(start=>{const pool=Array.from({length:5},(_,i)=>start+i).filter(i=>eligible[i]);return pool.length?pool[Math.floor(Math.random()*pool.length)]:null;});if(ids.includes(null))return[];p.offer={ids,until:now+LIVRE_OPEN_MS+LIVRE_CHOICE_MS};return ids;});if(!ids.length){console.info('[LIVRE] aucune nouvelle offre : offre active, confirmation ou catégorie indisponible',name);aubNotice('Livre des Choix · aucune nouvelle offre disponible');return;}await livreDemoScene(ids,name,LIVRE_OPEN_MS+LIVRE_READ_MS,false,undefined,true);livreMessage(name+' · '+ids.map((id,i)=>`!choix ${i+1} : ${livreDemoData[id][0]}`).join(' / '));}
// V3.53.2: wait for delayed StreamElements readback, never overwrite a divergent collection.
async function aubAssertDrawCollections(){
 let last;
 for(const delay of [0,350,700,1400,2800,4000]){
  if(delay)await new Promise(r=>setTimeout(r,delay));
  try{await dimAssertStoredCollections(revealedCountsByUser,revealedCardsByUser);return;}
  catch(e){last=e;if(!String(e.message).includes('Collections divergentes'))throw e;}
 }
 throw last;
}
async function aubCosmicDrawChecked(name){try{return await singularDraw(name,'cosmic');}catch(e){console.error('[COSMIC DRAW V3.53.3]',e);aubNotice('Cosmique : '+String(e?.message||e).slice(0,120));return 5000;}}
async function livreDrawRequest(name,mod,mode='classic'){if(cosmicReal(name)&&!storeLoaded){aubNotice('Collections en cours de chargement');return;}if(mode==='evolution'&&!window.aubEvolutionDraw){aubNotice('Extension Évolution indisponible');return;}if(mode!=='evolution'&&mode!=='cosmic'&&!aubDrawPool(name.toLowerCase(),mode).length){aubNotice('Aucune carte disponible dans cette collection');return;}const k=name.toLowerCase();if(!cosmicReal(name)){if(!lastCommandTimeByUser[k]||Date.now()-lastCommandTimeByUser[k]>=50000||mod){lastCommandTimeByUser[k]=Date.now();aubQueueScene('singular-draw',11000,()=>mode==='cosmic'?aubCosmicDrawChecked(name):singularDraw(name,mode));}return;}const allowed=await dimTransaction(st=>{const p=livrePlayer(st,k),now=Date.now();if(p.curse>now)return false;if(p.draws>0){p.draws--;return true;}if(!mod&&now-Number(lastCommandTimeByUser[k]||0)<(p.perseverance>now?25000:50000))return false;lastCommandTimeByUser[k]=now;return true;},{draw:true});if(allowed)aubQueueScene('singular-draw',11000,()=>mode==='cosmic'?aubCosmicDrawChecked(name):singularDraw(name,mode));}
async function livreCommand(name,cmd,arg){const k=name.toLowerCase();let reset=false;const result=await dimTransaction((st,c,l)=>{const p=livrePlayer(st,k),now=Date.now();if(cmd==='livre')return{message:p.offer?.until>now?p.offer.ids.map((id,i)=>`!choix ${i+1} : ${livreDemoData[id][0]}`).join(' / '):'Aucune offre active'};if(cmd==='choix'){if(!p.offer||p.offer.until<=now)return{message:'Aucune offre active'};const id=p.offer.ids[Number(arg)-1];if(id===undefined)return{message:'Choix invalide'};delete p.offer;if(!livreEligible(st,c,l,k,now)[id])return{message:'Choix devenu indisponible'};let ids=[],win,seals;switch(id){case 0:ids=livreGive(c,l,k,'cosmic',3);break;case 1:p.draws=5;break;case 2:p.voyages=3;break;case 3:reset=true;break;case 4:p.pending={id,until:now+60000};return{message:'!generosite pseudo sous 60 s'};case 5:p.patience=now+172800000;break;case 6:p.perseverance=now+86400000;break;case 7:p.exploration=now+43200000;break;case 8:p.transmutation=true;break;case 9:p.voyages=Number(p.voyages||0)+2;break;case 10:win=Math.random()<.25;if(win)ids=livreGive(c,l,k,'fa',3);break;case 11:p.pending={id,until:now+60000};return{message:'!sacrifice numéro sous 60 s'};case 12:ids=livreGive(c,l,k,'ordinary',5);p.curse=now+43200000;break;case 13:p.pending={id,until:now+60000};return{message:'!sacrifice numéro Full Art sous 60 s'};case 14:seals=livreSealClaim(st,k,name,now);if(!seals)return{message:'Sceau indisponible'};break;}return{id,ids,win,seals};}if(cmd==='sacrifice'&&k==='absinnte'&&!p.sacrificeRepair1212&&(!p.pending||p.pending.until<=now)&&!isEditorMode&&!AUB_TEST_SAFE()){const card=getCardByNumber(Number(arg));if(!card||card.stars!==4||cosmicProtected(Number(arg))||!dimOwn(c,l,k,Number(arg)))return{message:'Légendaire classique requise'};if(!livrePool(c,l,k,'fa').length)return{message:'Sacrifice indisponible'};p.sacrificeRepair1212=true;p.pending={id:11,until:now+60000};}const pending=p.pending;if(!pending||pending.until<=now)return{message:'Aucune confirmation active'};if(cmd==='generosite'&&pending.id===4){const target=arg.replace(/^@/,'').toLowerCase();if(target===k||!Object.hasOwn(l,target))return{message:'Choisis un autre collectionneur'};delete p.pending;return{id:4,ids:livreGive(c,l,k,'ordinary',2),other:livreGive(c,l,target,'ordinary',2),target};}if(cmd==='sacrifice'&&[11,13].includes(pending.id)){const id=Number(arg),card=getCardByNumber(id);if(!card||(pending.id===13?aubTier(card)!==6:card.stars!==4)||cosmicProtected(id)||!dimOwn(c,l,k,id))return{message:pending.id===13?'Full Art classique requise':'Légendaire classique requise'};pending.card=id;pending.until=now+45000;return{message:'!sacrificeOK sous 45 s'};}if(cmd==='sacrificeok'&&[11,13].includes(pending.id)&&pending.card){const id=pending.card;if(!dimOwn(c,l,k,id)||!livrePool(c,l,k,'fa').length||(pending.id===13&&livrePool(c,l,k).length<6))return{message:'Sacrifice indisponible'};const effect=pending.id;const rewards=livreGive(c,l,k,'fa',1);if(effect===13)rewards.push(...livreGive(c,l,k,'ordinary',5));if(Number(c[k]?.[id]||1)>1)c[k][id]--;else dimRemove(c,l,k,id);delete p.pending;return{id:effect,ids:rewards};}return{message:'Commande invalide'};});if(reset){const task=aubMutationQueue.catch(()=>{}).then(async()=>{const next=aubClone(aubExtraCooldowns);delete next[k];await aubFusionStorage('set',AUB_EXTRA_KEY,next);aubExtraCooldowns=next;});aubMutationQueue=task;await task;}if(result.message)return livreMessage(name+' · '+result.message);aubQueueScene('dimension',100,async()=>{await livreDemoScene([result.id],name,6000,true,result.win,true);if(result.seals)await livreSealDemo(result.seals.length,name,result.seals);if(result.ids?.length){dimVisual('LE LIVRE DES CHOIX',name,result.ids,10000);await dimTravelWait(10050);}if(result.other?.length){dimVisual('LA GÉNÉROSITÉ',result.target,result.other,10000);await dimTravelWait(10050);}return 100;});cosmicSchedule(name);}
window.addEventListener('onEventReceived',e=>{const d=e.detail||{},m=d.event?.data||d.event||{},name=m.displayName||m.nick||m.username||'',match=String(m.text||m.message||'').trim().replace(/^!choix([123])$/i,'!choix $1').match(/^!(livre|choix|generosite|sacrifice|sacrificeok)(?:\s+([@\w]+))?$/i);if(d.listener!=='message'||!match||!cosmicReal(name))return;void livreCommand(name,match[1].toLowerCase(),match[2]||'').catch(e=>{console.error('[LIVRE]',e);livreMessage('Livre · opération non confirmée');});});
let livrePatienceBusy=false;setInterval(async()=>{if(livrePatienceBusy||!storeLoaded||isEditorMode||AUB_TEST_SAFE())return;livrePatienceBusy=true;try{const st=await dimRead();if(!Object.values(st.livre||{}).some(p=>p.patience&&p.patience<=Date.now()))return;const gifts=await dimTransaction((s,c,l)=>{const gifts=[];for(const[k,p]of Object.entries(s.livre||{}))if(p.patience&&p.patience<=Date.now()){delete p.patience;const ids=livreGive(c,l,k,'fa',1);if(ids.length)gifts.push({k,ids});}return gifts;});for(const g of gifts){cosmicSchedule(g.k);aubQueueScene('dimension',10000,()=>dimVisual('LA PATIENCE',g.k,g.ids,10000));}}catch(e){console.error('[LIVRE] patience',e);}finally{livrePatienceBusy=false;}},30000);
// Les fiches Livre vides ne portent aucun droit ni progression.
function dimComparable(key,value){
if(key==='initiates')return Object.fromEntries(Object.entries(value||{}).map(([k,n])=>[k,Number(n)]));
if(key==='livre'&&(value==null||(typeof value==='object'&&!Array.isArray(value))))return Object.fromEntries(Object.entries(value||{}).filter(([,p])=>!(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).length===0)));
return value;
}
function dimDifferencePaths(a,b,path,out){
if(aubRepairEqual(a,b))return;
if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
for(const k of new Set([...Object.keys(a),...Object.keys(b)]))dimDifferencePaths(a[k],b[k],path+'.'+k,out);
}else out.push(path);
}
async function dimVerifyInitiates(expected){
let differences=[];
for(const delay of[0,350,700,1400,2800,4000]){
if(delay)await new Promise(r=>setTimeout(r,delay));
const actual=await dimReadRaw();differences=[];
for(const key of new Set([...Object.keys(actual),...Object.keys(expected)]))dimDifferencePaths(dimComparable(key,actual[key]),dimComparable(key,expected[key]),key,differences);
if(!differences.length)return;
}
console.error('[DIM V3.45.7] chemins divergents',differences);
throw Error('Relecture dimension non conforme : '+differences.join(', '));
}
async function dimVerifyCollections3427(c,l){
for(const delay of[0,350,700,1400,2800]){
if(delay)await new Promise(r=>setTimeout(r,delay));
if(aubRepairEqual(await aubFusionStorage('get','revealedCountsByUser'),c)&&aubRepairEqual(await aubFusionStorage('get','revealedCardsByUser'),l))return;
}
throw Error('Relecture des collections dimensionnelles non conforme');
}
async function dimRepairInitiates3426(){
const task=aubMutationQueue.catch(()=>{}).then(async()=>{
if(!storeLoaded||isEditorMode||AUB_TEST_SAFE())throw Error('Utiliser le widget réel, collections chargées');
const k='pikendil';
for(let attempt=1;attempt<=3;attempt++){
const st=await dimReadRaw(),now=Date.now();
const until=Number(st.initiates.rawend2278||0);
if(Number(st.initiates[k]||0)>now)return k+' : statut actif conservé';
if(st.initiateRepair3427?.[k])throw Error('Réparation déjà enregistrée mais statut inactif');
if(until<=now)throw Error('Expiration de Rawend absente ou dépassée');
const c=await aubFusionStorage('get','revealedCountsByUser'),l=await aubFusionStorage('get','revealedCardsByUser');
if(!c||!l||!c[k]||!Array.isArray(l[k]))throw Error('Collection de Pikendil indisponible');
if(Number(c[k][100]||0)!==0||l[k].map(Number).includes(100))throw Error('Gardien #2 encore présent ou incohérent');
const next=aubClone(st);next.initiates[k]=until;
next.initiateRepair3427??={};next.initiateRepair3427[k]={at:now,until,removed:0};
await aubFusionStorage('set',DIM_KEY,next);
for(const delay of[350,700,1400,2800,4000]){
await new Promise(r=>setTimeout(r,delay));
const actual=await dimReadRaw();
if(Number(actual.initiates[k])===until&&aubRepairEqual(actual.initiateRepair3427?.[k],next.initiateRepair3427[k])&&aubRepairEqual(actual.initiates,next.initiates)&&aubRepairEqual(actual.initiateRepair3427,next.initiateRepair3427))return k+' : expiration confirmée '+new Date(until).toISOString();
console.warn('[INITIES V3.42.8] relecture',attempt,delay,actual.initiates,actual.initiateRepair3427);
}
}
throw Error('Pikendil : sauvegarde non confirmée ; exporter avant toute nouvelle tentative');
});aubMutationQueue=task;return task;
}
window.addEventListener('onEventReceived',e=>{
const d=e.detail||{},m=d.event?.data||d.event||{},nick=String(m.nick||m.username||'').toLowerCase();
if(d.listener!=='message'||nick!=='latrentaine31'||!cosmicReal(nick)||String(m.text||m.message||'').trim().toLowerCase()!=='!repareinities')return;
dimRepairInitiates3426().then(msg=>{console.log('[INITIES]',msg);aubNotice(msg);}).catch(err=>{console.error('[INITIES]',err);aubNotice('INITIES · '+err.message);});
});
window.addEventListener('onEventReceived',e=>{
const d=e.detail||{},m=d.event?.data||d.event||{};
const nick=String(m.nick||m.username||'').toLowerCase();
if(d.listener!=='message'||nick!=='latrentaine31'||!cosmicReal(nick)||String(m.text||m.message||'').trim().toLowerCase()!=='!repareascension')return;
if(!storeLoaded||cardDrawing||cardQueue.length||battleState.active||raid.phase!=='idle'||raidPendingStart||tradeCommitInProgress||tradeOffers.size){aubNotice('ASCENSION · widget au repos requis');return;}
cosmicVerifiedMutation((counts,cards)=>{
const k='pikendil',id=85;
if(!counts[k]||!Array.isArray(cards[k])||!aubAllCards().some(c=>c.number===id))throw Error('Collection ou carte #85 indisponible');
const q=Number(counts[k][id]||0),n=cards[k].filter(v=>Number(v)===id).length;
if(![0,1].includes(q)||n>1)throw Error('Quantité inattendue : contrôle manuel requis');
counts[k][id]=1;if(!n)cards[k].push(id);
return{counts,cards,rewards:[],already:q===1&&n===1};
}).then(p=>{const msg=p.already?'Pikendil : Symon Absolu déjà présent':'Pikendil : Symon Absolu restauré et vérifié';console.info('[ASCENSION V3.42.10]',msg);aubNotice(msg);}).catch(e=>{console.error('[ASCENSION V3.42.10]',e);aubNotice('ASCENSION · '+e.message);});
});
const zUnlocked=new Set(),zSeals=new Map();
const Z_SIGNS=['belier','taureau','gemeaux','cancer','lion','vierge','balance','scorpion','sagittaire','capricorne','verseau','poissons'];
const Z_ANS=['80','89','asko tormod','1','85','98','57','117','83','95','vaisseau','86'];
const Z_CLUES=[
["Mon nom est également celui d'un ancien dieu de la guerre.","Je suis né de l'union de plusieurs territoires.","Dans le registre de l'Auberge, je me trouve entre la Terre et Vénus."],
["Je ne suis pas la seule à porter une couronne.","Mon royaume n'est ni celui des ténèbres, ni celui des abysses.","Mon domaine se mesure davantage en altitude qu'en profondeur."],
["L'un appartient au ciel, l'autre à la terre.","L'un porte des plumes, l'autre appartient à une meute.","La dignité de l'un ne suffit pas à vaincre son éternel adversaire."],
["J'appartiens à une époque où l'univers de l'Auberge était encore bien petit.","Les plus grandes histoires commencent parfois par les pages les plus modestes.","Dans le grand registre de l'Auberge, personne ne me précède."],
["La chance peut vous rapprocher de moi, mais elle ne peut à elle seule vous offrir mon existence.","Pour atteindre mon rang, il ne suffit pas de posséder l'exceptionnel. Il faut en réunir les fragments.","Je suis l'aboutissement d'une élévation dont le nom évoque le passage du mortel au divin."],
["Ma naissance exige un accord que la richesse seule ne saurait obtenir.","L'origine, la contradiction et la lumière sont les trois piliers de mon existence.","Je ne suis pas une destination, mais au terme de mon passage, un ancien capitaine vous attend."],
["Mon idéal ne consiste pas à gravir les échelons, mais à abolir ce qui les sépare.","Un penseur du XIXe siècle aurait probablement reconnu en moi un fidèle héritier.","Mon chemin repose sur deux lignes parallèles qui ne se rencontreront jamais."],
["Pour me posséder, il faut accepter de perdre une partie de ses richesses.","Quatre légendes et une mélodie constituent les fondements de mon existence.","Mes origines portent les couleurs noir, jaune et rouge."],
["Mon nom est une ironie que seuls les voyageurs peuvent comprendre.","Je porte le troisième rang d'une famille dont le premier nom évoque un commencement.","Dans le registre de l'Auberge, je précède l'immensité et succède à l'éclat."],
["Lorsque la conséquence précède sa cause, cherchez ce qui demeure impossible.","Nul ne peut écrire la dernière page avant la première, sauf celui qui transforme la fin en origine.","Parmi trois passages, un seul fait de la logique son ennemie."],
["Ceux qui ont rendu la rencontre possible ne sont pas nécessairement ceux qui en ont récolté les fruits.","Ma nature porte le nom de celle dont les yeux ont changé de couleur.","Six furent les premiers à me posséder, au terme d'une seule victoire."],
["Mon apparition peut offrir ce que des mois de patience n'ont jamais permis d'obtenir.","Je ne suis pas un passage. Ceux qui me confondent avec l'un d'eux ignorent la véritable nature de mon existence.","Lorsque tu auras trouvé ce qui absorbe toute lumière, souviens-toi que les secrets du Grimoire ne résident pas uniquement dans ses pages. Son nom renferme un cercle sans commencement ni fin."]];
function zSync(z){zUnlocked.clear();zSeals.clear();for(const r of Object.values(z.solved))zUnlocked.add(r.classicId);for(const[k,p]of Object.entries(z.participants))zSeals.set(k,p.solved.length);}
function zState(st){return st.zodiac??=AUB_ZODIAC_EMPTY();}
function zPlayer(z,name){const k=name.toLowerCase();return z.participants[k]??={name,firstAt:Date.now(),attempts:0,attempted:[],clues:[],solved:[]};}
function zNorm(s){return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');}
function zClue(st,name,kind,force=false,sign=null,rng=Math.random){const j=['inn','books','altar'].indexOf(kind);if(j<0||(!force&&rng()>=[.6,.3,.1][j]))return null;const z=zState(st);const pool=Z_SIGNS.filter(s=>(!sign||s===sign)&&!Object.hasOwn(z.clues,s+':'+j)&&(!Object.hasOwn(z.solved,s)||(s==='poissons'&&j===2)));if(!pool.length)return null;const s=pool[Math.floor(rng()*pool.length)],key=s+':'+j;const clue={sign:s,index:j+1,kind,name,at:Date.now(),text:Z_CLUES[Z_SIGNS.indexOf(s)][j]};z.clues[key]=clue;zPlayer(z,name).clues.push(key);return clue;}
function zSolve(st,name,sign,answer,force=false,now=Date.now()){const z=zState(st),i=Z_SIGNS.indexOf(sign),k=name.toLowerCase();if(i<0||!answer)return{message:'Syntaxe : !enigme signe réponse'};if(Object.hasOwn(z.solved,sign))return{message:'Mystère déjà résolu'};const p=zPlayer(z,name);if(p.solved.length>=2)return{message:'Limite de deux résolutions atteinte'};if(!force&&now-Number(z.cooldowns[k]||0)<300000)return{message:'Délai : '+Math.ceil((300000-now+Number(z.cooldowns[k]||0))/1000)+' s'};z.cooldowns[k]=now;p.attempts++;if(!p.attempted.includes(sign))p.attempted.push(sign);if(answer!==Z_ANS[i]&&!(i===2&&answer==='tormod asko'))return{message:'Réponse incorrecte'};const result={sign,name,at:now,originalId:144+i,classicId:132+i};z.solved[sign]=result;p.solved.push(sign);return{message:'Mystère résolu : '+sign+' · originelle #'+result.originalId+' réservée · classique #'+result.classicId+' débloquée',result};}
function zShowClue(clue){
const names=['Bélier','Taureau','Gémeaux','Cancer','Lion','Vierge','Balance','Scorpion','Sagittaire','Capricorne','Verseau','Poissons'],titles=['La Première Étincelle','Le Trésor Enseveli','Les Deux Vérités','Les Mémoires Oubliées','Le Roi sans Couronne','L’Équilibre Parfait','Le Poids des Âmes','Le Venin des Secrets','La Quête de l’Inaccessible','L’Héritage du Temps','Le Secret de la Transmission','Au-delà du Dernier Signe'],glyphs=Array.from('♈♉♊♋♌♍♎♏♐♑♒♓'),i=Z_SIGNS.indexOf(clue.sign);
document.getElementById('z-clue-scene')?.remove();const r=document.createElement('div');r.id='z-clue-scene';r.style.cssText='position:fixed;inset:0;z-index:99990;pointer-events:none;display:grid;place-items:center;overflow:hidden;background:transparent!important;box-shadow:none!important';document.body.append(r);
const c=document.createElement('canvas');c.width=1000;c.height=700;c.style.cssText='position:absolute;width:100%;height:100%;object-fit:contain;background:transparent!important;box-shadow:none!important';r.append(c);const x=c.getContext('2d');const p=document.createElement('div');p.style.cssText='position:relative;width:min(78vw,850px);box-sizing:border-box;padding:24px 32px;text-align:center;background:transparent!important;box-shadow:none!important;border:0;color:#e5efff;font-family:Georgia,serif;opacity:0;transform:translateY(12px);transition:opacity 1s,transform 1s';r.append(p);
function line(text,size,color,margin){const e=document.createElement('div');e.textContent=text;e.style.cssText=`font-size:${size};color:${color};margin:${margin};line-height:1.35;text-shadow:0 2px 4px #000,0 0 9px #080e21`;p.append(e);return e;}
line('✦  INDICE DÉCOUVERT  ✦','clamp(18px,3vw,34px)','#b9d8ff','0 0 8px');line(glyphs[i]+'\uFE0E  '+names[i]+' — '+titles[i],'clamp(18px,2.7vw,32px)','#fff0c8','0 0 10px');line(clue.name+' · '+DIM_TRAVEL_TITLES[clue.kind],'clamp(14px,1.8vw,22px)','#a9c8ef','0 0 16px');const q=line('INDICE '+clue.index+' / 3 — '+clue.text,'clamp(18px,2.6vw,32px)','#ffffff','12px 0 20px');q.style.opacity='0';q.style.transition='opacity .5s';const f=line('Retrouvez cet indice dans le Grimoire de l’Auberge','clamp(12px,1.5vw,18px)','#a9c8ef','0');f.style.opacity='0';f.style.transition='opacity .5s';const ornament=line('───  ✧  ───','clamp(12px,1.5vw,18px)','#b9d8ff','8px 0 0');ornament.style.opacity='0';
const stars=Array.from({length:110},()=>[Math.random()*1000,Math.random()*700,Math.random()*2+0.4,Math.random()*6]);const start=performance.now();function frame(now){const t=(now-start)/1000;if(t>=27||!r.isConnected){r.remove();return;}r.style.opacity=String(Math.min(1,t/2,(27-t)/2));x.clearRect(0,0,1000,700);for(const[a,b,s,v]of stars){x.globalAlpha=.35+.3*Math.sin(t*1.5+v);x.fillStyle='#d5e7ff';x.beginPath();x.arc(a,b,s,0,Math.PI*2);x.fill();}x.globalAlpha=1;x.save();x.translate(500,350);const radius=t<3?220:260;const bg=x.createRadialGradient(0,0,0,0,0,radius+12);bg.addColorStop(0,'rgba(9,24,55,.93)');bg.addColorStop(.72,'rgba(15,35,72,.88)');bg.addColorStop(.94,'rgba(22,48,88,.78)');bg.addColorStop(1,'rgba(22,48,88,0)');x.fillStyle=bg;x.beginPath();x.arc(0,0,radius+12,0,Math.PI*2);x.fill();x.strokeStyle='#789ac9';x.lineWidth=1.5;for(const rad of[radius,radius-32,radius+12]){x.beginPath();x.arc(0,0,rad,0,Math.PI*2);x.stroke();}for(let j=0;j<12;j++){const a=j*Math.PI/6-Math.PI/2;const selected=j===i&&t>=2;x.fillStyle=selected?'#fff1c4':'#9cb6df';x.shadowColor=selected?'#ffd477':'#9ed0ff';x.shadowBlur=selected?24:0;x.font=selected?'38px Segoe UI Symbol, DejaVu Sans, serif':'27px Segoe UI Symbol, DejaVu Sans, serif';x.textAlign='center';x.textBaseline='middle';x.fillText(glyphs[j]+'\uFE0E',Math.cos(a)*(radius-16),Math.sin(a)*(radius-16));}x.restore();if(t>=3){p.style.opacity='1';p.style.transform='translateY(0)';}if(t>=5){q.style.opacity='1';f.style.opacity='1';ornament.style.opacity='1';}requestAnimationFrame(frame);}requestAnimationFrame(frame);setTimeout(()=>r.remove(),27000);console.info('[ZODIAQUE] indice',clue);
}
window.addEventListener('onEventReceived',e=>{const d=e.detail||{},m=d.event?.data||d.event||{};if(d.listener!=='message'||!storeLoaded)return;const name=String(m.nick||m.username||m.displayName||'').trim();if(!cosmicReal(name))return;const[cmd,sign,...rest]=zNorm(m.text||m.message||'').split(' ');if(cmd!=='!enigme')return;void dimTransaction((st,c,l)=>{const i=Z_SIGNS.indexOf(sign);if(i>=0&&(!getCardByNumber(144+i)||!getCardByNumber(132+i)))return{message:'Mystère temporairement indisponible'};const r=zSolve(st,name,sign,rest.join(' '));if(r.result){r.result.solution=Z_ANS[i];dimGrant(c,l,name.toLowerCase(),r.result.originalId);}return r;}).then(async r=>{zSync(zState(await dimRead()));if(r.result){const total=zUnlocked.size,level=zSeals.get(name.toLowerCase())||1;aubQueueScene('zodiac',27100,()=>zShowSolved(r.result,total,level));}else aubQueueScene('zodiac',6000,()=>zNotice(name+' · '+r.message));}).catch(err=>{console.error('[ZODIAQUE]',err);zNotice('Zodiaque · erreur de sauvegarde');});});
function zNotice(message){let el=document.getElementById('zodiac-test-notice');if(!el){el=document.createElement('div');el.id='zodiac-test-notice';document.body.appendChild(el);}el.style.cssText='position:fixed;top:8%;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:85vw;padding:16px 24px;background:#17112c;color:#fff0c8;border:2px solid #d5b36c;border-radius:12px;font: bold 22px Georgia;text-align:center;pointer-events:none;display:block';el.textContent=message;clearTimeout(el._timer);el._timer=setTimeout(()=>el.style.display='none',5500);}
function zEligible(p){return p.attempted.length>=3||p.clues.length>0||p.solved.length>0;}
function zBless(st,c,l,owner){const z=zState(st);if(z.blessing)return{message:'Bénédiction déjà distribuée'};const pool=aubExtraCards().filter(x=>x.number<=131&&!cosmicProtected(x.number));const entries=Object.entries(z.participants).filter(([k,p])=>k!==owner.toLowerCase()&&zEligible(p));const rewards={};for(const[k,p]of entries){const ids=[];for(let t=1;t<=6;t++){const a=pool.filter(x=>(x.number===130?5:x.number===131?6:aubTier(x))===t&&!dimOwn(c,l,k,x.number));if(a.length){const id=a[Math.floor(Math.random()*a.length)].number;dimGrant(c,l,k,id);ids.push(id);}}const v=livrePlayer(st,k);v.voyages=Number(v.voyages||0)+2;rewards[k]={name:p.name,ids,voyages:2,extra:[]};}const candidates=entries.filter(([,p])=>!p.solved.length);for(let n=0;n<3&&candidates.length&&pool.length>=3;n++){const[k]=candidates.splice(Math.floor(Math.random()*candidates.length),1)[0];for(const x of aubExtraPickThree(pool)){c[k]??={};l[k]??=[];c[k][x.number]=Number(c[k][x.number]||0)+1;if(!l[k].includes(x.number))l[k].push(x.number);rewards[k].extra.push(x.number);}}return z.blessing={at:Date.now(),owner,rewards,message:'Bénédiction · '+entries.length+' bénéficiaires · '+Object.values(rewards).filter(r=>r.extra.length).length+' extras'};}
function zClaim(st,c,l,name){const z=zState(st),k=name.toLowerCase();if(z.serpentaire)return{message:'Serpentaire déjà découvert : '+z.serpentaire.name};if(!z.clues['poissons:2'])return{};if(z.blessing)return{message:'Bénédiction déjà enregistrée'};if(!getCardByNumber(156))return{message:'Configurer #156 dans Card Library'};if(Object.keys(c).some(u=>dimOwn(c,l,u,156))||Object.keys(l).some(u=>dimOwn(c,l,u,156)))throw Error('Carte 156 déjà présente');dimGrant(c,l,k,156);z.serpentaire={name,key:k,at:Date.now(),cardId:156,title:'Découvreur du Serpentaire'};const blessing=zBless(st,c,l,name);return{message:'Serpentaire attribué à '+name,owner:z.serpentaire,blessing};}
window.addEventListener('onEventReceived',e=>{const d=e.detail||{},m=d.event?.data||d.event||{};if(d.listener!=='message'||!storeLoaded)return;const name=String(m.nick||m.username||m.displayName||'').trim();if(!cosmicReal(name)||zNorm(m.text||m.message||'')!=='!au-dela-des-douze')return;void dimTransaction((st,c,l)=>zClaim(st,c,l,name)).then(r=>{console.info('[SERPENTAIRE]',r);if(r.owner){aubQueueScene('zodiac',48100,()=>zShowSerpent(r.owner));if(r.blessing)aubQueueScene('zodiac',35100,()=>zShowBless(r.blessing));}else if(r.message)aubQueueScene('zodiac',6000,()=>zNotice(r.message));}).catch(e=>{console.error('[SERPENTAIRE]',e);zNotice('Serpentaire · '+e.message);});});
function zShowSolved(r,total,level){
const i=Z_SIGNS.indexOf(r.sign),glyphs=Array.from('♈♉♊♋♌♍♎♏♐♑♒♓'),names=['Bélier','Taureau','Gémeaux','Cancer','Lion','Vierge','Balance','Scorpion','Sagittaire','Capricorne','Verseau','Poissons'],answers=['Mars','La Reine des Montagnes','Asko et Tormod','Wlitw77','Le Symon Absolu','Le Trou de Ver','L’Ultime Cheminot Marxiste','Aventa','Proxima Centauri','Le Portail du Paradoxe','Le Vaisseau','Le Trou Noir'];
const root=document.createElement('div');root.style.cssText='position:fixed;inset:0;display:grid;place-items:center;pointer-events:none;z-index:99990;background:transparent!important;overflow:hidden';document.body.append(root);
const c=document.createElement('canvas');c.width=1000;c.height=700;c.style.cssText='position:absolute;width:100%;height:100%;object-fit:contain;background:transparent!important';root.append(c);const x=c.getContext('2d');
const p=document.createElement('div');p.style.cssText='position:relative;width:min(70vw,650px);text-align:center;color:#fff0c8;font:bold clamp(18px,2.7vw,32px) Georgia;text-shadow:0 2px 5px #000,0 0 12px #080e21;display:flex;flex-direction:column;align-items:center;gap:12px';root.append(p);
const h=document.createElement('div'),sub=document.createElement('div'),foot=document.createElement('div');foot.style.fontSize='clamp(14px,1.8vw,22px)';const img=document.createElement('img'),card=getCardByNumber(r.originalId);img.style.cssText='display:none;max-height:36vh;max-width:38vw;object-fit:contain;filter:drop-shadow(0 0 18px #e6bb65);transform-origin:center';if(card)img.src=card.image;img.onerror=()=>{img.style.visibility='hidden';};p.append(h,sub,img,foot);
const stars=Array.from({length:80},()=>[Math.random()*1000,Math.random()*700,Math.random()*2+.5,Math.random()*6]);const start=performance.now();let phase=-1;function frame(now){const t=(now-start)/1000;if(t>=27||!root.isConnected){root.remove();return;}root.style.opacity=String(Math.max(0,Math.min(1,t/2,(27-t)/2)));x.clearRect(0,0,1000,700);for(const[a,b,s,v]of stars){x.globalAlpha=.4+.3*Math.sin(t*2+v);x.fillStyle='#ffe2a0';x.beginPath();x.arc(a,b,s,0,Math.PI*2);x.fill();}x.globalAlpha=1;x.save();x.translate(500,350);const bg=x.createRadialGradient(0,0,0,0,0,272);bg.addColorStop(0,'rgba(9,24,55,.96)');bg.addColorStop(.85,'rgba(15,35,72,.92)');bg.addColorStop(1,'rgba(22,48,88,0)');x.fillStyle=bg;x.beginPath();x.arc(0,0,272,0,Math.PI*2);x.fill();x.strokeStyle=t>=3?'#d9b66d':'#789ac9';for(const rad of[228,260,272]){x.beginPath();x.arc(0,0,rad,0,Math.PI*2);x.stroke();}for(let j=0;j<12;j++){const a=j*Math.PI/6-Math.PI/2,lit=t>=3&&(j===i||zUnlocked.has(132+j));x.fillStyle=lit?'#ffe3a0':'#9cb6df';x.shadowColor='#ffd477';x.shadowBlur=lit?18:0;x.font=(j===i?'38':'27')+'px Segoe UI Symbol, DejaVu Sans, serif';x.textAlign='center';x.textBaseline='middle';x.fillText(glyphs[j]+'\uFE0E',Math.cos(a)*244,Math.sin(a)*244);}x.restore();const next=t<3?0:t<5?1:t<7?2:t<11?3:t<15?4:5;if(next!==phase){phase=next;img.style.display='none';h.textContent='';sub.textContent='';foot.textContent='';if(phase===1)h.textContent=glyphs[i]+'\uFE0E  '+names[i];if(phase===2){h.textContent='✦ MYSTÈRE RÉSOLU ✦';sub.textContent=r.name;foot.textContent='Solution : '+answers[i];}if(phase===3){h.textContent='CARTE ORIGINELLE';if(card)img.style.display='block';else sub.textContent='Carte #'+r.originalId+' — image à configurer';foot.textContent=r.name;}if(phase===4){h.textContent='✦ DISTINCTION ASTRALE ✦';sub.textContent=level>=2?'Sceau Astral Suprême':'Sceau Astral';foot.textContent=r.name;}if(phase===5){h.textContent='✦ CARTE CLASSIQUE DÉBLOQUÉE ✦';sub.textContent=names[i]+' · disponible via !carte';foot.textContent=total+' / 12 mystères résolus';}}if(phase===3)img.style.transform='perspective(700px) rotateY('+Math.max(0,1-(t-7)/1.3)*80+'deg) scale('+Math.min(1,.65+(t-7)*.35)+')';requestAnimationFrame(frame);}requestAnimationFrame(frame);setTimeout(()=>root.remove(),27000);
}
function zShowSerpent(owner){
const root=document.createElement('div');root.style.cssText='position:fixed;inset:0;display:grid;place-items:center;pointer-events:none;z-index:99990;background:transparent!important;overflow:hidden';document.body.append(root);
const c=document.createElement('canvas');c.width=1000;c.height=700;c.style.cssText='position:absolute;width:100%;height:100%;object-fit:contain;background:transparent!important';root.append(c);const x=c.getContext('2d');
const p=document.createElement('div');p.style.cssText='position:relative;width:min(70vw,650px);display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center;color:#fff0c8;font:bold clamp(18px,3vw,36px) Georgia;text-shadow:0 2px 6px #000,0 0 14px #00291e';root.append(p);const h=document.createElement('div'),sub=document.createElement('div'),img=document.createElement('img');img.style.cssText='display:none;max-height:48vh;max-width:42vw;object-fit:contain;filter:drop-shadow(0 0 22px #38d99b)';const card=getCardByNumber(156);if(card)img.src=card.image;img.onerror=()=>{img.style.display='none';};p.append(h,img,sub);
const glyphs=Array.from('♈♉♊♋♌♍♎♏♐♑♒♓'),stars=Array.from({length:130},()=>[Math.random()*6.283,Math.random()*320,Math.random()*2+1,Math.random()*6]);const start=performance.now();let phase=-1;
function frame(now){const t=(now-start)/1000;if(t>=48||!root.isConnected){root.remove();return;}root.style.opacity=String(Math.max(0,Math.min(1,t/2,(48-t)/3)));x.clearRect(0,0,1000,700);x.save();x.translate(500,350);const green=t>=20,rad=320,bg=x.createRadialGradient(0,0,0,0,0,rad);bg.addColorStop(0,green?'rgba(0,35,27,.98)':'rgba(8,15,34,.97)');bg.addColorStop(.85,green?'rgba(3,25,20,.94)':'rgba(13,24,48,.94)');bg.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=bg;x.beginPath();x.arc(0,0,rad,0,6.283);x.fill();for(const[a,b,s,v]of stars){const angle=a+(green?t*.15:0),rr=green?b*(.85+.15*Math.sin(t+v)):b;x.globalAlpha=.4+.3*Math.sin(t*2+v);x.fillStyle=green?'#7dffce':'#ffe0a0';x.beginPath();x.arc(Math.cos(angle)*rr,Math.sin(angle)*rr,s,0,6.283);x.fill();}x.globalAlpha=1;
if(t<16){const shrink=t<11?1:Math.max(.02,1-(t-11)/5);x.save();x.scale(shrink,shrink);x.rotate(t>=11?(t-11)*.4:0);x.strokeStyle='#c9a968';x.lineWidth=2;for(const rr of[260,285,300]){x.beginPath();x.arc(0,0,rr,0,6.283);x.stroke();}for(let j=0;j<12;j++){const a=j*Math.PI/6-Math.PI/2;x.globalAlpha=t<5?1:Math.max(.06,Math.min(1,(5+j*.5-t)*2));x.fillStyle='#ffe0a0';x.font='34px Segoe UI Symbol, DejaVu Sans, serif';x.textAlign='center';x.textBaseline='middle';x.fillText(glyphs[j]+'\uFE0E',Math.cos(a)*273,Math.sin(a)*273);}x.globalAlpha=1;if(t>=11){x.strokeStyle='#fff0c8';for(let j=0;j<12;j++){const a=j*Math.PI/6;x.beginPath();x.moveTo(0,0);for(let k=1;k<=5;k++){const b=a+Math.sin(k*3+j)*.12;x.lineTo(Math.cos(b)*k*60,Math.sin(b)*k*60);}x.stroke();}}x.restore();}else if(green){x.strokeStyle='#4ce8aa';x.shadowColor='#36e9a1';x.shadowBlur=15;for(let j=0;j<3;j++){x.beginPath();for(let k=0;k<=180;k++){const a=k*.065+t*.65+j*2.094,rr=80+k*1.25;const px=Math.cos(a)*rr,py=Math.sin(a)*rr;k?x.lineTo(px,py):x.moveTo(px,py);}x.stroke();}x.shadowBlur=0;}x.restore();
const next=t<5?0:t<11?1:t<16?2:t<20?3:t<26?4:t<32?5:t<35?6:t<42?7:8;if(next!==phase){phase=next;h.textContent=['Depuis toujours, douze signes régissent le ciel.','Mais l’un d’eux fut effacé.','L’ordre ancien s’effondre.','Douze furent inscrits. Treize furent observés.','⛎\uFE0E  La treizième constellation s’éveille','LE SERPENTAIRE','UNIQUE HÉRITIER','LE SERPENTAIRE','⛎\uFE0E'][phase];sub.textContent=phase===5?'Au-delà des Douze':phase===6?owner.name:phase===7?'4 000 ATT  ·  2 500 DEF':phase===8?'Un seul héritier. Une seule invocation. Pour l’éternité.':'';img.style.display=card&&phase>=5&&phase<=7?'block':'none';}if(phase===5)img.style.transform='perspective(700px) rotateY('+Math.max(0,1-(t-26)/2)*85+'deg) scale('+Math.min(1,.6+(t-26)*.3)+')';else img.style.transform='none';requestAnimationFrame(frame);}requestAnimationFrame(frame);setTimeout(()=>root.remove(),48000);
}
function zShowBless(b){
const rewards=Object.values(b.rewards||{}),winners=rewards.filter(r=>r.extra.length),root=document.createElement('div');root.style.cssText='position:fixed;inset:0;display:grid;place-items:center;pointer-events:none;z-index:99990;background:transparent!important;overflow:hidden';document.body.append(root);
const c=document.createElement('canvas');c.width=1000;c.height=700;c.style.cssText='position:absolute;width:100%;height:100%;object-fit:contain;background:transparent!important';root.append(c);const x=c.getContext('2d');const p=document.createElement('div');p.style.cssText='position:relative;width:min(65vw,480px);text-align:center;color:#fff0c8;font:bold clamp(18px,2.7vw,32px) Georgia;text-shadow:0 2px 6px #000,0 0 12px #50340c;display:flex;flex-direction:column;align-items:center;gap:12px';root.append(p);const h=document.createElement('div'),s=document.createElement('div'),f=document.createElement('div');s.style.color='#ffe5a0';f.style.fontSize='clamp(14px,1.8vw,22px)';f.style.whiteSpace='pre-line';p.append(h,s,f);
const stars=Array.from({length:110},()=>[Math.random()*6.283,Math.sqrt(Math.random())*300,Math.random()*2+1,Math.random()*6]);const start=performance.now();let phase=-1;function frame(now){const t=(now-start)/1000;if(t>=35||!root.isConnected){root.remove();return;}root.style.opacity=String(Math.max(0,Math.min(1,t/2,(35-t)/2)));x.clearRect(0,0,1000,700);x.save();x.translate(500,350);const bg=x.createRadialGradient(0,0,0,0,0,320);bg.addColorStop(0,'rgba(39,30,58,.98)');bg.addColorStop(.83,'rgba(15,28,55,.95)');bg.addColorStop(1,'rgba(15,28,55,0)');x.fillStyle=bg;x.beginPath();x.arc(0,0,320,0,6.283);x.fill();for(const r of[280,300]){x.strokeStyle='#d9b66d';x.globalAlpha=.5+.2*Math.sin(t);x.beginPath();x.arc(0,0,r,0,6.283);x.stroke();}for(const[a,r,k,v]of stars){const rr=(r+t*9)%300;x.globalAlpha=(.4+.3*Math.sin(t*3+v))*Math.min(1,(300-rr)/25);x.fillStyle='#ffe2a0';x.beginPath();x.arc(Math.cos(a+t*.06)*rr,Math.sin(a+t*.06)*rr,k,0,6.283);x.fill();}x.restore();const n=t<6?0:t<10?1:t<18?2:t<26?3+Math.min(2,Math.floor((t-18)/ (8/3))):t<28?6:7;if(n!==phase){phase=n;h.textContent='✦ BÉNÉDICTION DES ÉTOILES ✦';s.textContent='';f.textContent='';if(n===0)s.textContent='La lumière renaît…';if(n===1){s.textContent=rewards.length+' joueur(s) récompensé(s)';f.textContent='Les étoiles honorent les enquêteurs.';}if(n===2){s.textContent=rewards.length?'2 voyages offerts par bénéficiaire':'Aucun bénéficiaire éligible';f.textContent=rewards.length?'Une carte manquante par rareté, si disponible :\nCommune · Rare · Épique\nLégendaire · Signature · Full Art':'';}if(n>=3&&n<=6){const shown=winners.slice(0,n===6?3:n-2);s.textContent=winners.length?'!extra — Les élus des étoiles':'Aucun !extra attribué';f.textContent=shown.map(r=>r.name).join('\n');}if(n===7){s.textContent='Les étoiles n’oublient jamais ceux qui ont levé les yeux vers elles.';f.textContent='L’aventure continue…';}}requestAnimationFrame(frame);}requestAnimationFrame(frame);setTimeout(()=>root.remove(),35000);
}
const SIGNATURE_157_RAIDS=['auberge','absinte2','absinte3','bromance','darkoutos','vaisseau'];
const SIGNATURE_157_COUNTS={107:5,49:10,10:20,112:3};
function signature157Eligible(c,l,abs,k){
const count=id=>Number(c[k]?.[id]?? ((l[k]||[]).map(Number).includes(id)?1:0));
return k==='absinnte'||(Object.entries(SIGNATURE_157_COUNTS).every(([id,n])=>count(Number(id))>=n)&&Array.from({length:12},(_,i)=>132+i).every(id=>count(id)>0)&&SIGNATURE_157_RAIDS.every(id=>Array.isArray(abs[k])&&abs[k].includes(id)));
}
let signaturePending=false,signatureDirty=true;
function signatureSchedule(){
if(signaturePending||!signatureDirty||!storeLoaded||isEditorMode||AUB_TEST_SAFE()||!getCardByNumber(157))return;
if(cardDrawing||cardQueue.length||raid.phase!=='idle'||tradeCommitInProgress||aubRepairRunning)return;
signatureDirty=false;
signaturePending=true;
aubQueueScene('dimension',100,async()=>{
try{
const abs=await dimReadAbsintes();
const candidates=Object.keys({...revealedCardsByUser,...revealedCountsByUser,absinnte:true}).filter(k=>cosmicReal(k)&&!dimOwn(revealedCountsByUser,revealedCardsByUser,k,157)&&signature157Eligible(revealedCountsByUser,revealedCardsByUser,abs,k));
if(!candidates.length)return 100;
const granted=await dimTransaction(async(st,c,l)=>{
if(!aubRepairEqual(await aubFusionStorage('get','revealedCountsByUser'),c)||!aubRepairEqual(await aubFusionStorage('get','revealedCardsByUser'),l))throw Error('Signature : collections divergentes');
const fresh=await dimReadAbsintes(),out=[];
st.signature157??={};
for(const k of candidates){if(st.signature157[k]||dimOwn(c,l,k,157)||!signature157Eligible(c,l,fresh,k))continue;dimGrant(c,l,k,157);st.signature157[k]??={name:k,cardId:157,at:Date.now(),method:k==='absinnte'?'offerte':'collection'};out.push(k);}
return out;
});
for(const k of granted)aubQueueScene('signature157',10500,()=>signature157Visual(k));
}catch(e){console.error('[SIGNATURE 157]',e);}finally{signaturePending=false;}
return 100;
});
}
function signature157Visual(name,id=157){
const card=getCardByNumber(id);if(!card)return;
const root=document.createElement('div');root.style.cssText='position:fixed;inset:0;z-index:99990;pointer-events:none;display:grid;place-items:center;overflow:hidden';
const style=document.createElement('style');style.textContent=`@keyframes sig157pack{0%{opacity:0;transform:scale(.3) translateY(180px)}25%{opacity:1;transform:scale(1)}70%{opacity:1;transform:scale(1.05) rotate(-3deg)}100%{opacity:0;transform:scale(1.6);filter:brightness(4)}} @keyframes sig157card{0%{opacity:0;transform:perspective(900px) rotateY(90deg) scale(.5)}20%{opacity:1;transform:perspective(900px) rotateY(0) scale(1)}90%{opacity:1}100%{opacity:0}}`;
root.append(style);const panel=document.createElement('div');panel.style.cssText='position:relative;text-align:center;display:grid;justify-items:center;gap:12px;color:#dcffad;font:bold clamp(22px,3vw,42px) Georgia;text-shadow:0 0 18px #42ff28,0 3px 6px black';root.append(panel);
const glow=document.createElement('div');glow.style.cssText='position:absolute;inset:5%;background:radial-gradient(ellipse,#68ff3855,transparent 65%);filter:blur(25px)';root.prepend(glow);
const title=document.createElement('div');title.textContent=id===158?'✦ CARTE COMMUNE EXCLUSIVE ✦':'✦ LÉGENDAIRE SIGNATURE ✦';panel.append(title);
const img=document.createElement('img');img.src=fieldData.packageImage||card.image;img.style.cssText='height: min(60vh,520px);max-width:85vw;object-fit:contain;filter:drop-shadow(0 0 24px #65ff40);animation:sig157pack 3s both';panel.append(img);
const user=document.createElement('div');user.textContent=name;panel.append(user);document.body.append(root);
setTimeout(()=>{img.src=card.image;img.style.animation='sig157card 7s both';title.textContent='✦ CARTE DÉBLOQUÉE ✦';},3000);setTimeout(()=>root.remove(),10000);
}
window.addEventListener('onEventReceived',e=>{const d=e.detail||{},m=d.event?.data||d.event||{};if(d.listener==='message'&&String(m.nick||m.username||m.displayName||'').toLowerCase()==='latrentaine31'&&String(m.text||m.message||'').trim().toLowerCase()==='!testsignature')aubQueueScene('signature157',10500,()=>signature157Visual('absinnte · TEST'));});

// Extension II : pont de test visuel, aucune écriture de collection.
(function(){
 const script=document.createElement('script');
 script.src='https://cdn.jsdelivr.net/gh/LaTrentaine31/tcg-auberge-dev@main/evolution/evolution-test.js?v=1';
 script.onload=()=>{if(typeof window.AubEvolutionTest==='function')window.AubEvolutionTest({
 queue:(card,done)=>{const ms=Math.max((Number(fieldData.cardTime)||7)*1000+3800,11000);aubQueueScene('evolution-test',ms,()=>{try{drawCard('LaTrentaine31 · TEST',card);}finally{setTimeout(done,ms);}});},
 notice:msg=>showAlert(msg)
 });};
 script.onerror=()=>console.warn('[EVOLUTION] Module de test indisponible');
 document.head.appendChild(script);
})();

// Extension II — pont tirage V0.2
(function(){
 const script=document.createElement('script');
 script.src='https://latrentaine31.github.io/tcg-auberge-dev/evolution/evolution-draw-v53.1.js';
 script.onload=()=>{if(typeof window.AubEvolutionDraw==='function')window.aubEvolutionDraw=window.AubEvolutionDraw({
 exclusiveAvailable:id=>!!getCardByNumber(id),
 exclusiveVisual:(name,id)=>aubQueueScene("signature157",10500,()=>[161,162].includes(id)?aubExtraRevealFullArt(getCardByNumber(id),name):signature157Visual(name,id)),
 historicalLock:fn=>{const task=aubMutationQueue.catch(()=>{}).then(()=>{if(!storeLoaded||isEditorMode||AUB_TEST_SAFE()||battleState.active||raid.phase!=='idle'||raidPendingStart||tradeCommitInProgress||tradeOffers.size)throw Error('Widget réel au repos requis');return fn(()=>({counts:aubClone(revealedCountsByUser),lists:aubClone(revealedCardsByUser)}));});aubMutationQueue=task;return task;},
 historicalCommit:fn=>{const task=aubMutationQueue.catch(()=>{}).then(()=>{if(!storeLoaded||isEditorMode||AUB_TEST_SAFE()||battleState.active||raid.phase!=='idle'||raidPendingStart||tradeCommitInProgress||tradeOffers.size)throw Error('Widget réel au repos requis');return fn(()=>({counts:aubClone(revealedCountsByUser),lists:aubClone(revealedCardsByUser)}),v=>{revealedCountsByUser=aubClone(v.counts);revealedCardsByUser=aubClone(v.lists);});});aubMutationQueue=task;return task;},
 historicalSnapshot:()=>{const task=aubMutationQueue.catch(()=>{}).then(()=>{if(!storeLoaded)throw Error('Collections non chargées');return {counts:aubClone(revealedCountsByUser),lists:aubClone(revealedCardsByUser)};});aubMutationQueue=task;return task;},
 get:key=>aubFusionStorage('get',key),set:(key,value)=>{
 if((isEditorMode||AUB_TEST_SAFE()||window.location.href.includes('editor'))&&['aubergeEvolutionCollectionsV1','aubergeEvolutionRealJournalV1','revealedCountsByUser','revealedCardsByUser'].includes(key))throw Error('Écriture réelle interdite en mode test / éditeur');
 return aubFusionStorage('set',key,value);
 },missing:aubExtraIsMissingKey,
 altarCards:()=>aubAllCards(),
 altarEligible:id=>!!getCardByNumber(id)&&!cosmicProtected(id),
 forestTier:id=>{const c=getCardByNumber(id);return c&&!cosmicProtected(id)&&!AUB_FUSION_SIGNATURE.has(id)&&!AUB_FULL_ART_IDS.has(id)?aubTier(c):0;},
 tradeReady:()=>storeLoaded&&!isEditorMode&&!AUB_TEST_SAFE()&&!battleState.active&&raid.phase==='idle'&&!raidPendingStart&&!tradeCommitInProgress&&!tradeOffers.size,
 tradeVisual:(offer)=>aubQueueScene('trade',5600,()=>tradeDisplay('ÉCHANGE RÉUSSI !',offer,'Les deux collections Évolution ont été mises à jour')),
 show:(name,card)=>{drawCard(name,card);return Math.max(11000,(Number(fieldData.cardTime)||7)*1000+3800);},
 test:fn=>aubQueueScene('singular-draw',11000,fn)
 });};
 script.onerror=()=>console.warn('[EVO] Module indisponible');document.head.appendChild(script);
})();

window.addEventListener('onEventReceived',async e=>{const d=e.detail||{},m=d.event?.data||d.event||{},name=String(m.nick||m.username||'').trim(),p=String(m.text||m.message||'').trim().split(/\s+/),cmd=p[0].toLowerCase();if(d.listener!=='message'||!['!duel','!duelaccept','!topduel'].includes(cmd)||!cosmicReal(name)||!storeLoaded||!window.aubEvolutionDraw)return;const evo=window.aubEvolutionDraw;try{
if(cmd==='!topduel'){aubQueueScene('ranking',6500,async()=>{const r=Object.entries(await evo.pvpRanking()).sort((a,b)=>b[1].wins-a[1].wins).slice(0,5);aubNotice('TOP DUEL · '+(r.map(([n,v])=>n+' : '+v.wins+' V').join(' · ')||'Aucun duel'));return 6500;});return;}
if(cmd==='!duel'){const target=String(p[1]||'').replace(/^@/,'');if(p.length!==3||!/^\w{1,25}$/.test(target)||target.toLowerCase()===name.toLowerCase()||isBattleQueuedOrActive()||raid.phase!=='idle')return;const c=await evo.pvpOwn(name,p[2]);if(!c){showAlert('Créature indisponible');return;}if(isBattleQueuedOrActive())return;aubQueueScene('battle',0,()=>{if(battleState.active||raid.phase!=='idle')return false;Object.assign(battleState,{active:true,evolution:true,challenger:name,challengerCard:c,targetOpponent:target,opponent:null,opponentCard:null});showBattleChallenge(name,c);battleState.timeoutId=setTimeout(()=>{if(battleState.active&&!battleState.opponent&&!battleState.evoAccepting)cleanupBattle();},15000);startBattleCountdown(15000);return true;});return;}
if(p.length!==2||!battleState.active||!battleState.evolution||battleState.opponent||battleState.evoAccepting||name.toLowerCase()!==battleState.targetOpponent.toLowerCase())return;const c=await evo.pvpOwn(name,p[1]);if(!c){showAlert('Créature indisponible');return;}if(!battleState.active||!battleState.evolution||battleState.opponent||battleState.evoAccepting||name.toLowerCase()!==battleState.targetOpponent.toLowerCase())return;battleState.evoAccepting=true;clearTimeout(battleState.timeoutId);stopBattleCountdown(true);try{const a=battleState.challenger,ca=battleState.challengerCard,r=await evo.pvpCommit(a,name,ca,c);battleState.opponent=name;battleState.opponentCard=c;battleState.evoResult={draw:r.winner===null,winner:r.winner===0?a:name,loser:r.winner===0?name:a};startBattleAnimation();}catch(err){console.error('[EVO PVP]',err);showAlert('Duel non confirmé : '+err.message);cleanupBattle();}
}catch(err){console.error('[EVO PVP]',err);showAlert('Duel indisponible');}});
