/* =========================================================
   app.js：主遊戲（標題、主畫面、關卡、手作、商店、小窩、好友、圖鑑、個人資料、地圖、步數）
   資料都透過 Store（js/store.js）存在手機瀏覽器
   ========================================================= */
(function(){
'use strict';
const UI = window.UI_BOXES, G = window.GAME;
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const A = n => `assets/ui/${n}.webp`;
const DEBUG = /[?&]debug/.test(location.search);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------- 版面：設計稿 1242x2688 等比例縮放 ---------- */
const DW = 1242, DH = 2688;
let U = .3;
function layout(){
  const w = Math.min(innerWidth, innerHeight * DW / DH);
  U = w / DW;
  const st = $('#stage');
  st.style.width = w + 'px'; st.style.height = (w * DH / DW) + 'px';
  st.style.setProperty('--u', U + 'px');
}
const cu = v => `calc(var(--u)*${v})`;
function place(el, b){
  const [x, y, w, h] = b;
  el.style.left = cu(x); el.style.top = cu(y);
  if(w) el.style.width = cu(w);
  if(h) el.style.height = cu(h);
  el.classList.add('u');
  return el;
}
function img(name, box, cls=''){
  const i = document.createElement('img'); i.src = A(name); if(cls) i.className = cls;
  place(i, box || UI[name]); return i;
}
function hydrate(root=document){
  $$('[data-src]', root).forEach(e => e.src = A(e.dataset.src));
  $$('[data-ui]', root).forEach(e => { e.src = A(e.dataset.ui); place(e, UI[e.dataset.ui]); });
  $$('[data-ui-box]', root).forEach(e => place(e, UI[e.dataset.uiBox]));
  $$('[data-xy]', root).forEach(e => place(e, e.dataset.xy.split(',').map(Number)));
  $$('[data-go]', root).forEach(e => e.addEventListener('click', () => go(e.dataset.go)));
}

/* ---------- 共用：提示、彈出視窗、音效 ---------- */
let toastT;
function toast(msg, ms=1800){
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms);
}
function modal(html, onReady){
  const m = $('#modal'), p = $('.paper', m);
  p.innerHTML = `<div class="x tap">×</div>` + html;
  m.classList.add('on');
  $('.x', p).onclick = closeModal;
  if(onReady) onReady(p);
  return p;
}
function closeModal(){ $('#modal').classList.remove('on'); }
$('#modal').addEventListener('click', e => { if(e.target.id === 'modal') closeModal(); });

let actx;
function beep(f=880, d=.12, type='triangle', v=.15){
  try{
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime;
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t+d);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t+d);
  }catch(e){}
}
const sfxGood = () => { beep(880); setTimeout(() => beep(1320, .18), 100); };
const sfxCoin = () => { beep(1500, .08, 'square', .06); setTimeout(() => beep(2000, .12, 'square', .06), 70); };
const sfxBad = () => beep(180, .2, 'square', .08);

/* ---------- 玩家資料 ---------- */
function uid(){
  let id = Store.getJSON('uid');
  if(!id){ id = 'user' + String(Math.floor(Math.random()*100000)).padStart(5, '0'); Store.setJSON('uid', id); }
  return id;
}
const profile = () => Object.assign({ name:'小小探險家', color:G.avatarColors[0], frame:-1 }, Store.getJSON('profile', {}));
const saveProfile = p => Store.setJSON('profile', p);
const owned = () => Object.assign({ wear:[], furn:[] }, Store.getJSON('owned', {}));
const equipped = () => Store.getJSON('equipped', []);
const shopItem = id => [...G.shop.wear, ...G.shop.furn].find(i => i.id === id);
function codeFor(key){
  let h = 2166136261; for(const c of uid() + key){ h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return 'FN-' + (h >>> 0).toString(36).toUpperCase().padStart(7, '0').slice(0, 7);
}

/* ---------- 飛牛幣 ---------- */
function renderCoins(pop){
  const c = $('#coins'), v = String(Store.getCoins());
  c.textContent = v;
  c.style.fontSize = cu(v.length <= 4 ? 78 : v.length === 5 ? 62 : 50);
  c.style.letterSpacing = cu(v.length <= 4 ? 6 : 1);
  if(pop){ c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }
}
function gain(n, why){
  Store.addCoins(n); renderCoins(true); sfxCoin();
  if(why) toast(`${why}\n+${n} 飛牛幣`);
}

/* ---------- 頭像 ---------- */
function avatarHTML(p){
  let h = `<div class="av-bg" style="background:${p.color}"></div><img src="${A('avatar_face')}"><img src="${A('avatar_line')}">`;
  if(p.frame >= 0){
    const pad = UI._frames[p.frame].pad;
    h += `<img class="av-frame" src="${A('frame' + p.frame)}" style="left:${-pad*100}%;top:${-pad*100}%;width:${(1+2*pad)*100}%;height:${(1+2*pad)*100}%">`;
  }
  return h;
}
function renderAvatars(){
  const p = profile();
  ['#top-avatar', '#prof-avatar', '#av-preview'].forEach(s => $(s).innerHTML = avatarHTML(p));
}

/* =========================================================
   畫面切換
   ========================================================= */
const NAV_SCREENS = ['home', 'levels', 'diy', 'shop', 'room', 'friends', 'dex'];
const NAV_OF = { home:'star', levels:'sword', diy:'hand', shop:'shop', room:'house' };
let current = null;
const onEnter = {};
function go(name, arg){
  closeModal(); setMenu(false);
  $$('.scr').forEach(s => s.classList.toggle('on', s.id === 's-' + name));
  $('#chrome').classList.toggle('on', NAV_SCREENS.includes(name));
  $$('.nav-item').forEach(n => n.classList.toggle('on', n.dataset.nav === NAV_OF[name]));
  if(current === 'map' && name !== 'map') stopMapGPS();
  current = name;
  if(onEnter[name]) onEnter[name](arg);
  if(name !== 'title') try{ history.replaceState(null, '', '#' + name); }catch(e){}
}

/* ---------- 下方分頁 ---------- */
function buildNav(){
  const nav = $('#nav');
  const items = [
    { key:'sword', go:'levels', idle:'nav_sword', sel:'nav_sword_sel', up:'nav_sword_up', label:'nav_sword_label' },
    { key:'hand',  go:'diy',    idle:'nav_hand', upArt:'ic_hand', text:'手作' },
    { key:'star',  go:'home',   idle:'nav_star', sel:'nav_star_sel', selUnder:true },
    { key:'shop',  go:'shop',   idle:'nav_shop', sel:'nav_shop_sel', up:'nav_shop_up', label:'nav_shop_label' },
    { key:'house', go:'room',   idle:'nav_house', sel:'nav_house_sel', up:'nav_house_up', label:'nav_house_label' },
  ];
  items.forEach(it => {
    const d = document.createElement('div'); d.className = 'nav-item'; d.dataset.nav = it.key;
    d.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    const b = UI[it.idle];
    if(it.sel) d.appendChild(img(it.sel, null, 'sel'));
    if(it.up){ d.classList.add('has-up'); d.appendChild(img(it.up, null, 'up')); }
    if(it.upArt){ d.classList.add('has-up'); d.appendChild(img(it.upArt, [b[0]-6, b[1]-46, b[2]+12, b[3]+12], 'up')); }
    d.appendChild(img(it.idle, null, 'idle'));
    if(it.label) d.appendChild(img(it.label, null, 'label'));
    if(it.text){ const t = document.createElement('div'); t.className = 'txt-label'; t.textContent = it.text; place(t, [b[0]-40, b[1]+120, b[2]+80, 90]); d.appendChild(t); }
    const hit = document.createElement('div'); hit.className = 'hit tap';
    place(hit, [b[0]-50, 2385, b[2]+100, 300]);
    hit.onclick = () => { beep(660, .06); go(it.go); };
    d.appendChild(hit); nav.appendChild(d);
  });
}

/* ---------- 選單（好友、圖鑑） ---------- */
let menuOpen = false;
function setMenu(on){
  menuOpen = on;
  $('#menu-btn').src = A(on ? 'menu_open' : 'menu_closed');
  place($('#menu-btn'), UI[on ? 'menu_open' : 'menu_closed']);
  $('#dropdown').classList.toggle('on', on);
}
$('#menu-btn').onclick = () => setMenu(!menuOpen);

/* =========================================================
   主畫面：米米、步數
   ========================================================= */
let lineIdx = 0;
function mimiLines(){
  const lines = [...G.mimi];
  const n = Store.doneCount();
  if(n === G.levels.length) lines.unshift('你完成了全部六關，太厲害了！記得去兌換免費鮮奶喔～');
  else if(n > 0) lines.push(`你已經完成 ${n} 關了，再 ${G.levels.length - n} 關就全破囉！`);
  return lines;
}
function sayNext(jump){
  const lines = mimiLines();
  lineIdx = (lineIdx + 1) % lines.length;
  $('#bubble-text').textContent = lines[lineIdx];
  if(jump){ const m = $('#mimi'); m.classList.remove('jump'); void m.offsetWidth; m.classList.add('jump'); beep(990, .08); }
}
function renderWear(){
  const layer = $('#wear-layer'); layer.innerHTML = '';
  equipped().forEach(id => {
    const it = shopItem(id); if(!it || !it.wearAt) return;
    const [x, y, w] = it.wearAt, b = UI[it.art];
    layer.appendChild(img(it.art, [x, y, w, w * b[3] / b[2]]));
  });
}
onEnter.home = () => { renderWear(); $('#bubble-text').textContent = mimiLines()[lineIdx % mimiLines().length]; renderSteps(); };
$('#mimi').onclick = () => sayNext(true);
$('#bubble').onclick = $('#bubble-text').onclick = () => sayNext(false);
$('#btn-map').onclick = () => go('map');

/* ---- 計步：用手機的加速度感測器，在畫面開著時計算步數 ---- */
const today = () => new Date().toISOString().slice(0, 10);
function stepState(){
  let s = Store.getJSON('steps', null);
  if(!s || s.date !== today()) s = { date:today(), count:0, claimed:0 };
  return s;
}
let steps = stepState(), stepOn = false;
function claimable(){ return Math.floor(steps.count / G.config.stepsPerReward) - steps.claimed; }
function renderSteps(){
  const chip = $('#step-chip');
  if(!stepOn && !DEBUG){ chip.innerHTML = `👣 <span>點我開始計步，走路賺飛牛幣</span>`; return; }
  const c = claimable(), rem = G.config.stepsPerReward - steps.count % G.config.stepsPerReward;
  chip.innerHTML = `👣 今天 <b>${steps.count}</b> 步` +
    (c > 0 ? `<span class="claim">領 ${c * G.config.coinsPerReward} 幣</span>` : `<span>・再 ${rem} 步可領幣</span>`) +
    (DEBUG ? `<span class="tag">測試 +50 步</span>` : '');
}
function addSteps(n){
  steps.count += n;
  if(steps.count % 10 === 0 || n > 1) Store.setJSON('steps', steps);
  if(current === 'home') renderSteps();
}
async function startSteps(){
  if(stepOn) return true;
  try{
    if(typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function'){
      const r = await DeviceMotionEvent.requestPermission();
      if(r !== 'granted'){ toast('沒有動作感測權限，無法計步'); return false; }
    }
  }catch(e){ return false; }
  if(!('DeviceMotionEvent' in window)){ toast('這台裝置不支援計步'); return false; }
  let smooth = 9.8, above = false, last = 0, got = false;
  window.addEventListener('devicemotion', e => {
    const a = e.accelerationIncludingGravity; if(!a || a.x == null) return;
    got = true;
    const mag = Math.hypot(a.x, a.y, a.z);
    smooth = smooth * .75 + mag * .25;
    const now = performance.now(), thr = G.config.stepSensitivity;
    if(!above && smooth > thr && now - last > 300){ above = true; last = now; addSteps(1); }
    else if(above && smooth < thr - 1.2) above = false;
  });
  stepOn = true; Store.setJSON('stepOn', true);
  setTimeout(() => { if(!got && current === 'home') toast('偵測不到動作感測器\n（電腦上無法計步）', 2500); }, 2500);
  renderSteps();
  return true;
}
$('#step-chip').onclick = async e => {
  steps = stepState();
  if(DEBUG && e.target.classList.contains('tag')){ addSteps(50); Store.setJSON('steps', steps); return; }
  if(!stepOn && !(await startSteps())) return;
  const c = claimable();
  if(c > 0){
    steps.claimed += c; Store.setJSON('steps', steps);
    gain(c * G.config.coinsPerReward, `走了 ${steps.count} 步！`);
    renderSteps();
  }
};
// Android 不需要權限，曾經開過就自動開始
if(Store.getJSON('stepOn') && typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission !== 'function') startSteps();
setInterval(() => { if(stepOn) Store.setJSON('steps', steps); }, 5000);

/* =========================================================
   關卡
   ========================================================= */
const LV_GAP = 430, LV_D = 330, LV_TOP = 120, LV_X = [381, 846];
function lvCenter(i){ // i：0 = 第一關（在最下面）
  const n = G.levels.length;
  return [LV_X[i % 2], LV_TOP + (n - 1 - i) * LV_GAP + LV_D / 2];
}
function buildLevels(){
  const map = $('#lv-map'), n = G.levels.length;
  const H = LV_TOP + (n - 1) * LV_GAP + LV_D + 300;
  map.style.height = cu(H);
  const pts = G.levels.map((_, i) => lvCenter(i));
  const start = [1000, H - 110];
  let d = `M${start[0]} ${start[1]} Q ${pts[0][0] + 380} ${start[1]} ${pts[0][0]} ${pts[0][1]}`;
  for(let i = 1; i < n; i++){
    const [x0, y0] = pts[i-1], [x1, y1] = pts[i], my = (y0 + y1) / 2;
    d += ` C ${x0} ${my}, ${x1} ${my}, ${x1} ${y1}`;
  }
  map.innerHTML = `<svg viewBox="0 0 ${DW} ${H}" preserveAspectRatio="none">
    <path d="${d}" fill="none" stroke="#1d1b18" stroke-width="9" stroke-dasharray="34 30" stroke-linecap="round"/>
    <circle cx="${start[0]}" cy="${start[1]}" r="34" fill="#1d1b18"/></svg>`;
  G.levels.forEach((L, i) => {
    const [cx, cy] = pts[i];
    const node = document.createElement('div'); node.className = 'lv-node tap';
    place(node, [cx - LV_D/2, cy - LV_D/2, LV_D, LV_D]);
    const fb = UI[L.fill], r = fb[3] / fb[2];
    const top = r > 1.1 ? -(r - 1) * 100 : 0, hh = r > 1.1 ? r * 100 : 100;
    node.innerHTML = `<img src="${A(L.fill)}" style="top:${top}%;height:${hh}%;${L.tint ? 'filter:' + L.tint : ''}">
      <div class="ring"></div><div class="num">${L.id}</div>
      ${Store.isDone(L.id) ? '<div class="done">✓</div>' : ''}<div class="name">${esc(L.name)}</div>`;
    node.onclick = () => levelCard(L);
    map.appendChild(node);
  });
}
onEnter.levels = () => {
  buildLevels();
  const n = Store.doneCount();
  $('#lv-progress').innerHTML = '<span>' + (n === G.levels.length ? '六關全部完成！🎉' : `已完成 ${n} / ${G.levels.length} 關・走到該區域就會自動開啟`) + '</span>';
  const firstTodo = G.levels.findIndex(L => !Store.isDone(L.id));
  const sc = $('#lv-scroll');
  requestAnimationFrame(() => {
    const y = lvCenter(firstTodo < 0 ? 0 : firstTodo)[1] * U - sc.clientHeight / 2;
    sc.scrollTop = Math.max(0, y);
  });
};
function levelCard(L){
  const done = Store.isDone(L.id);
  modal(`<h2>第 ${L.id} 關　${esc(L.name)}</h2>
    <div class="sub">📍 ${esc(L.area)}${done ? '　<span class="tag green">✓ 已完成</span>' : ''}</div>
    <div class="box"><b>怎麼玩</b>${esc(L.play)}</div>
    <div class="box"><b>學到什麼</b>${esc(L.learn)}</div>
    <p style="text-align:center;font-size:calc(var(--u)*44);color:#7a6d62">走到「${esc(L.area)}」附近，關卡會用 GPS 自動開始</p>
    <div class="btns"><button class="btn ghost" id="lc-map">看地圖</button><button class="btn" id="lc-go">${done ? '再玩一次' : '出發！'}</button></div>`,
  p => {
    $('#lc-go', p).onclick = () => { location.href = L.file + (DEBUG ? '?skipgps' : ''); };
    $('#lc-map', p).onclick = () => go('map');
  });
}
function checkNewClears(){
  const seen = Store.getJSON('seenDone', []);
  const fresh = G.levels.filter(L => Store.isDone(L.id) && !seen.includes(L.id));
  if(!fresh.length) return;
  Store.setJSON('seenDone', [...seen, ...fresh.map(L => L.id)]);
  const L = fresh[fresh.length - 1];
  const unlocked = G.diy.filter(d => fresh.some(f => f.id === d.level)).map(d => d.name);
  const coupons = G.coupons.filter(c => c.need > 0 && Store.doneCount() >= c.need && Store.doneCount() - fresh.length < c.need).map(c => c.name);
  setTimeout(() => {
    sfxGood(); renderCoins(true);
    modal(`<img class="big-pic" src="${A('mimi')}" style="max-height:calc(var(--u)*560)">
      <h2>第 ${L.id} 關完成！</h2>
      <p style="text-align:center">米米幫你記下來了，飛牛幣已經存進錢包～</p>
      ${unlocked.length ? `<div class="box"><b>解鎖手作體驗</b>${unlocked.map(esc).join('、')}</div>` : ''}
      ${coupons.length ? `<div class="box"><b>解鎖優惠券</b>${coupons.map(esc).join('、')}</div>` : ''}
      <div class="btns"><button class="btn" id="nc-ok">好耶！</button></div>`, p => $('#nc-ok', p).onclick = closeModal);
  }, 350);
}

/* =========================================================
   手作 DIY
   ========================================================= */
onEnter.diy = () => {
  $('#diy-sub').innerHTML = '<div style="text-align:center;font-size:calc(var(--u)*46)">完成關卡，就能解鎖牧場的 DIY 手作折價體驗</div>';
  $('#diy-list').innerHTML = G.diy.map(d => {
    const ok = Store.isDone(d.level);
    return `<div class="paper diy-card tap ${ok ? '' : 'locked'}" data-id="${d.id}">
      <div class="emo">${d.emoji}</div>
      <div><h3>${esc(d.name)}</h3><p>${esc(d.desc)}</p>
      <div class="state">${ok ? '<span class="tag green">已解鎖・點我看折價券</span>' : `🔒 完成第 ${d.level} 關「${esc(G.levels[d.level-1].name)}」解鎖`}</div></div></div>`;
  }).join('');
  $$('.diy-card').forEach(c => c.onclick = () => {
    const d = G.diy.find(x => x.id === c.dataset.id);
    if(!Store.isDone(d.level)){ sfxBad(); toast(`先完成第 ${d.level} 關喔！`); return; }
    modal(`<h2>${d.emoji} ${esc(d.name)}</h2><div class="sub">DIY 手作折價體驗券</div>
      <p>${esc(d.desc)}</p><div class="code">${codeFor(d.id)}</div>
      <p style="text-align:center;font-size:calc(var(--u)*42);color:#7a6d62">到牧場 DIY 教室出示這個畫面給服務人員</p>`);
  });
};

/* =========================================================
   商店
   ========================================================= */
let shopTab = 'wear';
const SHOP_COLS = [177, 483, 789], SHOP_ROWS = [[790, 330], [1170, 400]];
onEnter.shop = tab => { if(tab) shopTab = tab; renderShop(); };
function renderShop(){
  const wear = shopTab === 'wear';
  $('#tab-wear img').src = A(wear ? 'shop_tabL_a' : 'shop_tabL_b');
  $('#tab-furn img').src = A(wear ? 'shop_tabR_a' : 'shop_tabR_b');
  $('#tab-wear .lbl').style.display = wear ? 'none' : '';
  $('#tab-furn .lbl').style.display = wear ? '' : 'none';
  $$('#s-shop .shop-label').forEach(e => e.remove());
  $('#s-shop').appendChild(img(wear ? 'shop_label_wear' : 'shop_label_furn', null, 'shop-label'));
  const g = $('#shop-grid'); g.innerHTML = '';
  const own = owned()[shopTab];
  G.shop[shopTab].forEach((it, i) => {
    const [y, h] = SHOP_ROWS[Math.floor(i / 3)];
    const c = document.createElement('div'); c.className = 'shop-cell tap';
    place(c, [SHOP_COLS[i % 3], y, 290, h]);
    c.innerHTML = `<div class="art"><img src="${A(it.art)}"></div>
      <div class="price"><img src="${A('ic_coin')}">${it.price}</div>
      ${own.includes(it.id) ? '<span class="owned tag green">已擁有</span>' : ''}`;
    c.onclick = () => itemCard(it);
    g.appendChild(c);
  });
}
$('#tab-wear').onclick = () => { shopTab = 'wear'; beep(700, .05); renderShop(); };
$('#tab-furn').onclick = () => { shopTab = 'furn'; beep(700, .05); renderShop(); };
function itemCard(it){
  const kind = G.shop.wear.includes(it) ? 'wear' : 'furn';
  const has = owned()[kind].includes(it.id), coins = Store.getCoins();
  let btns;
  if(!has) btns = coins >= it.price
    ? `<button class="btn" id="ic-buy">用 ${it.price} 飛牛幣購買</button>`
    : `<button class="btn" disabled>飛牛幣不夠（還差 ${it.price - coins}）</button>`;
  else if(kind === 'wear') btns = `<button class="btn green" id="ic-wear">${equipped().includes(it.id) ? '脫下' : '讓米米穿上'}</button>`;
  else btns = `<button class="btn green" id="ic-room">到小窩擺放</button>`;
  modal(`<img class="big-pic" src="${A(it.art)}"><h2>${esc(it.name)}</h2>
    <div class="sub">💰 ${it.price} 飛牛幣　｜　你有 ${coins} 幣</div>
    <div class="btns">${btns}</div>
    ${!has && coins < it.price ? '<p style="text-align:center;font-size:calc(var(--u)*42);color:#7a6d62">完成關卡、多走路，就能賺更多飛牛幣！</p>' : ''}`,
  p => {
    const buy = $('#ic-buy', p);
    if(buy) buy.onclick = () => {
      if(!Store.spendCoins(it.price)){ sfxBad(); return; }
      const o = owned(); o[kind].push(it.id); Store.setJSON('owned', o);
      renderCoins(true); sfxGood(); closeModal(); renderShop();
      toast(`買到「${it.name}」了！\n${kind === 'wear' ? '點它就能讓米米穿上' : '到小窩用扳手擺放'}`, 2200);
    };
    const w = $('#ic-wear', p);
    if(w) w.onclick = () => {
      let e = equipped();
      e = e.includes(it.id) ? e.filter(x => x !== it.id) : [...e, it.id];
      Store.setJSON('equipped', e); closeModal(); go('home'); sayNext(true);
    };
    const r = $('#ic-room', p);
    if(r) r.onclick = () => go('room', 'edit');
  });
}

/* =========================================================
   小窩（等角房間＋家具擺放）
   ========================================================= */
const ROOM = UI.room;
let editing = false;
const roomItems = () => Store.getJSON('room', []);
onEnter.room = arg => { setEditing(arg === 'edit'); };
function setEditing(on){
  editing = on;
  $('#s-room').classList.toggle('editing', on);
  renderRoom();
}
$('#btn-edit').onclick = () => { beep(600, .06); setEditing(!editing); if(!editing) toast('小窩佈置好了！'); };
function renderRoom(){
  $$('#s-room .furn').forEach(e => e.remove());
  const placed = roomItems();
  placed.forEach(p => {
    const it = shopItem(p.id); if(!it) return;
    const b = UI[it.art], w = p.w || b[2], h = w * b[3] / b[2];
    const f = document.createElement('div'); f.className = 'furn';
    place(f, [p.x, p.y, w, h]);
    f.innerHTML = `<img src="${A(it.art)}"><div class="x">×</div>`;
    $('.x', f).addEventListener('pointerdown', e => {
      e.stopPropagation();
      Store.setJSON('room', roomItems().filter(q => q.id !== p.id)); renderRoom();
    });
    dragFurn(f, p.id);
    $('#s-room').insertBefore(f, $('#room-hint'));
  });
  const own = owned().furn, free = own.filter(id => !placed.some(p => p.id === id));
  $('#room-tray').innerHTML = free.length
    ? free.map(id => `<div class="ti tap" data-id="${id}"><img src="${A(shopItem(id).art)}"></div>`).join('')
    : `<div class="empty">${own.length ? '家具都擺好了！拖曳可以移動位置' : '還沒有家具，到商店逛逛吧'}</div>`;
  $$('#room-tray .ti').forEach(t => t.onclick = () => {
    const it = shopItem(t.dataset.id), b = UI[it.art];
    const list = roomItems();
    list.push({ id:it.id, x:ROOM[0] + ROOM[2]/2 - b[2]/2 + (Math.random()-.5)*120, y:ROOM[1] + ROOM[3]/2 - b[3]/2 + (Math.random()-.5)*120 });
    Store.setJSON('room', list); beep(800, .06); renderRoom();
  });
  $('#room-hint').innerHTML = editing ? '' : (own.length
    ? '點右下角的扳手，就能移動家具'
    : '到商店買家具，回來用扳手佈置小窩');
}
function dragFurn(el, id){
  let sx, sy, ox, oy, dragging = false;
  el.addEventListener('pointerdown', e => {
    if(!editing){ el.animate([{transform:'rotate(0)'}, {transform:'rotate(-5deg)'}, {transform:'rotate(5deg)'}, {transform:'rotate(0)'}], 350); return; }
    dragging = true; el.setPointerCapture(e.pointerId);
    sx = e.clientX; sy = e.clientY; ox = parseFloat(el.dataset.x ?? NaN); oy = parseFloat(el.dataset.y ?? NaN);
    const p = roomItems().find(q => q.id === id); ox = p.x; oy = p.y;
    el.style.zIndex = 5;
  });
  el.addEventListener('pointermove', e => {
    if(!dragging) return;
    const w = parseFloat(el.style.width.match(/\*([\d.]+)/)[1]), h = parseFloat(el.style.height.match(/\*([\d.]+)/)[1]);
    let x = ox + (e.clientX - sx) / U, y = oy + (e.clientY - sy) / U;
    x = Math.max(ROOM[0] - w*.2, Math.min(ROOM[0] + ROOM[2] - w*.8, x));
    y = Math.max(ROOM[1] - h*.2, Math.min(ROOM[1] + ROOM[3] - h*.8, y));
    el.style.left = cu(x); el.style.top = cu(y); el.dataset.nx = x; el.dataset.ny = y;
  });
  const end = () => {
    if(!dragging) return; dragging = false; el.style.zIndex = '';
    if(el.dataset.nx){
      const list = roomItems(), p = list.find(q => q.id === id);
      p.x = +el.dataset.nx; p.y = +el.dataset.ny; Store.setJSON('room', list);
    }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

/* =========================================================
   好友（示範：存在本機；正式版要接後端）
   ========================================================= */
const friendList = () => [...G.friends, ...Store.getJSON('friendsAdded', [])];
function fakeStats(name){
  let h = 0; for(const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { done: h % 7, coins: (h % 40) * 250, steps: 800 + h % 9000 };
}
onEnter.friends = () => {
  const list = friendList();
  $('#friend-list').innerHTML = list.map((f, i) =>
    `<div class="friend-row tap" data-f="${esc(f)}"><img class="fav" src="${A('friend_av' + (i % 4 + 1))}"><div class="fname">${esc(f)}</div></div>`).join('');
  $$('.friend-row').forEach(r => r.onclick = () => {
    const f = r.dataset.f, s = fakeStats(f);
    modal(`<h2>${esc(f)}</h2><div class="sub">好友的探險紀錄（示範資料）</div>
      <div class="box"><b>完成關卡</b>${s.done} / ${G.levels.length} 關</div>
      <div class="box"><b>飛牛幣</b>${s.coins} 幣</div>
      <div class="box"><b>今天走了</b>${s.steps} 步</div>`);
  });
};
const fin = $('#friend-input');
const syncInput = () => { fin.style.background = (document.activeElement === fin || fin.value) ? '#7d8549' : 'transparent'; };
fin.addEventListener('focus', syncInput); fin.addEventListener('blur', syncInput); fin.addEventListener('input', syncInput);
fin.addEventListener('keydown', e => {
  if(e.key !== 'Enter') return;
  const v = fin.value.trim().toLowerCase();
  if(!/^user\d{5}$/.test(v)){ sfxBad(); toast('請輸入好友 ID\n例如 user12345'); return; }
  if(v === uid()){ toast('這是你自己的 ID 喔！'); return; }
  if(friendList().includes(v)){ toast('已經是好友了'); return; }
  Store.setJSON('friendsAdded', [...Store.getJSON('friendsAdded', []), v]);
  fin.value = ''; fin.blur(); syncInput(); sfxGood(); toast(`已加 ${v} 為好友！`); onEnter.friends();
});

/* =========================================================
   圖鑑＋掃描（影像辨識）
   ========================================================= */
let dexTab = G.dexTabs[0].id;
const dexPhotos = () => Store.getJSON('dexPhotos', {});
function dexHas(e){
  if(dexPhotos()[e.id]) return true;
  return !!(e.butterfly && (Store.getJSON('dex', {}).butterfly || []).includes(e.name));
}
const BF_COLOR = { euploea:'hue-rotate(230deg) saturate(1.4)', danaus:'none', pieris:'grayscale(1) brightness(1.6)' };
function buildDexTabs(){
  const box = $('#dex-tabs'); box.innerHTML = '';
  G.dexTabs.forEach((t, i) => {
    const d = document.createElement('div'); d.className = 'dex-tab tap' + (t.id === dexTab ? ' on' : '');
    place(d, [96, 588 + i * 150, 146, 128]);
    d.innerHTML = t.icon ? `<img src="${A(t.icon)}">` : esc(t.label);
    d.onclick = () => { dexTab = t.id; beep(700, .05); onEnter.dex(); };
    box.appendChild(d);
  });
}
onEnter.dex = () => {
  buildDexTabs();
  const photos = dexPhotos();
  $('#dex-page').innerHTML = G.dex.filter(e => e.tab === dexTab).map(e => {
    const has = dexHas(e), ph = photos[e.id];
    let pic;
    if(ph) pic = `<div class="pic photo"><img src="${ph.photo}"></div>`;
    else if(has) pic = `<div class="pic" style="font-size:calc(var(--u)*150);filter:${BF_COLOR[e.id] || 'none'}">🦋</div>`;
    else pic = e.tab === 'cow' ? `<div class="pic sil"><img src="${A('dex_sil')}"></div>` : `<div class="pic"><span class="q">?</span></div>`;
    return `<div class="dex-entry ${has ? 'tap' : ''}" data-id="${e.id}">${pic}
      <div><div class="nm">${has ? esc(e.name) : '？？？'}</div>
      <div class="info">${has ? esc(e.info.slice(0, 34)) + '…' : (e.butterfly ? '在「蝴蝶攝影師」關卡拍到，或用掃描收集' : '找到牠，按右下角掃描收集')}</div></div></div>`;
  }).join('');
  $$('.dex-entry.tap').forEach(r => r.onclick = () => dexCard(G.dex.find(e => e.id === r.dataset.id)));
  $('#dex-count').textContent = `已收集 ${G.dex.filter(dexHas).length} / ${G.dex.length}`;
};
function dexCard(e){
  const ph = dexPhotos()[e.id];
  modal(`${ph ? `<img class="photo" src="${ph.photo}">` : `<div style="text-align:center;font-size:calc(var(--u)*220);filter:${BF_COLOR[e.id] || 'none'}">🦋</div>`}
    <h2>${esc(e.name)}</h2>${ph ? `<div class="sub">${ph.date} 收集</div>` : ''}<p>${esc(e.info)}</p>`);
}
$('#btn-scan').onclick = () => {
  modal(`<img class="big-pic" src="${A('mimi')}" style="max-height:calc(var(--u)*480)">
    <h2>掃描動物</h2><p style="text-align:center">把動物拍清楚一點，<br>米米會幫你認出牠是誰！</p>
    <div class="btns"><button class="btn" id="sc-go">📷 拍照</button></div>`,
  p => $('#sc-go', p).onclick = () => $('#scan-file').click());
};
$('#scan-file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if(!f) return;
  modal(`<h2><span class="spin">🌀</span> 米米辨識中…</h2><p style="text-align:center" id="sc-msg">第一次要下載辨識模型，請稍等一下</p>`);
  let im;
  try{ im = await loadImage(f); }catch(err){ modal('<h2>讀不到這張照片</h2><p>換一張試試看</p>'); return; }
  const thumb = squareThumb(im, 320);
  let guess = null;
  try{ guess = await classify(im); }catch(err){ console.warn(err); }
  scanResult(thumb, guess);
};
function loadImage(file){
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
}
function squareThumb(im, size){
  const c = document.createElement('canvas'); c.width = c.height = size;
  const s = Math.min(im.naturalWidth, im.naturalHeight), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, size, size);
  g.drawImage(im, (im.naturalWidth - s)/2, (im.naturalHeight - s)/2, s, s, 0, 0, size, size);
  return c.toDataURL('image/jpeg', .72);
}
function loadScript(src){
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
let modelP;
function getModel(){
  if(!modelP) modelP = (async () => {
    if(!window.tf) await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
    if(!window.mobilenet) await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js');
    return mobilenet.load({ version:2, alpha:1.0 });
  })().catch(e => { modelP = null; throw e; });
  return modelP;
}
async function classify(im){
  const model = await Promise.race([getModel(), new Promise((_, r) => setTimeout(() => r(new Error('timeout')), 25000))]);
  const preds = await model.classify(im, 5);
  console.log('辨識結果', preds);
  const score = {}; let bf = 0;
  preds.forEach(p => {
    const name = p.className.toLowerCase();
    G.dex.forEach(e => { if(e.labels.some(k => name.includes(k))) score[e.id] = (score[e.id] || 0) + p.probability; });
    if(G.dexAnyButterfly.some(k => name.includes(k))) bf += p.probability;
  });
  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  if(best && best[1] > .12) return { id:best[0], p:best[1] };
  if(bf > .12) return { butterfly:true, p:bf };
  return null;
}
function scanResult(thumb, guess){
  const e = guess && guess.id ? G.dex.find(x => x.id === guess.id) : null;
  const choices = (guess && guess.butterfly ? G.dex.filter(x => x.butterfly) : G.dex)
    .map(x => `<button class="btn ghost" data-id="${x.id}">${esc(x.name)}</button>`).join('');
  modal(`<img class="photo" src="${thumb}">
    ${e ? `<h2>米米覺得這是…${esc(e.name)}！</h2><div class="btns"><button class="btn" data-id="${e.id}">對！收進圖鑑</button></div>
           <p style="text-align:center;font-size:calc(var(--u)*42);color:#7a6d62">不是的話，選選看牠是誰：</p>`
        : `<h2>${guess && guess.butterfly ? '是蝴蝶！是哪一種呢？' : '米米認不出來…牠是誰呢？'}</h2>`}
    <div class="choice">${choices}</div>
    <div class="btns"><button class="btn ghost" id="sc-again">重拍</button></div>`,
  p => {
    $$('[data-id]', p).forEach(b => b.onclick = () => saveDex(b.dataset.id, thumb));
    $('#sc-again', p).onclick = () => $('#scan-file').click();
  });
}
function saveDex(id, thumb){
  const e = G.dex.find(x => x.id === id), was = dexHas(e);
  const ph = dexPhotos(); ph[id] = { photo:thumb, date:new Date().toLocaleDateString('zh-TW') };
  if(!Store.setJSON('dexPhotos', ph)){ toast('儲存空間不足，照片沒有存到'); return; }
  closeModal(); dexTab = e.tab; onEnter.dex();
  if(!was) gain(G.config.dexReward || 100, `收集到「${e.name}」！`); else toast(`更新了「${e.name}」的照片`);
}

/* =========================================================
   個人資料、頭像、優惠券
   ========================================================= */
onEnter.profile = () => {
  renderAvatars();
  const p = profile();
  $('#prof-name').innerHTML = `<span>${esc(p.name)}</span><span class="badge tap" id="name-edit" style="border-bottom:0;padding:0">✎</span>`;
  $('#name-edit').onclick = editName;
  $('#prof-id').textContent = `我的好友 ID：${uid()}`;
  const n = Store.doneCount();
  $('#coupon-list').innerHTML = G.coupons.map(c =>
    `<div class="coupon tap ${n >= c.need ? '' : 'locked'}" data-id="${c.id}">${esc(c.name)}
      <small>${n >= c.need ? esc(c.desc) + '・點我使用' : `🔒 完成 ${c.need} 關解鎖（目前 ${n} 關）`}</small></div>`).join('');
  $$('.coupon').forEach(el => el.onclick = () => {
    const c = G.coupons.find(x => x.id === el.dataset.id);
    if(n < c.need){ sfxBad(); toast(`再完成 ${c.need - n} 關就能解鎖！`); return; }
    const used = Store.getJSON('couponsUsed', {});
    modal(`<h2>${esc(c.name)}</h2><div class="sub">${esc(c.desc)}</div><div class="code">${codeFor(c.id)}</div>
      <p style="text-align:center;font-size:calc(var(--u)*42);color:#7a6d62">${used[c.id] ? `已於 ${used[c.id]} 使用` : '請出示這個畫面給服務人員'}</p>
      ${used[c.id] ? '' : '<div class="btns"><button class="btn ghost" id="cp-use">服務人員按：確認使用</button></div>'}`,
    p => { const b = $('#cp-use', p); if(b) b.onclick = () => { used[c.id] = new Date().toLocaleDateString('zh-TW'); Store.setJSON('couponsUsed', used); closeModal(); toast('已使用'); }; });
  });
};
function editName(){
  modal(`<h2>改名字</h2><input id="nm-in" maxlength="10" value="${esc(profile().name)}"
      style="width:100%;font:inherit;font-size:calc(var(--u)*64);padding:calc(var(--u)*20);border:calc(var(--u)*5) solid var(--ink);border-radius:calc(var(--u)*24);text-align:center">
    <div class="btns"><button class="btn" id="nm-ok">儲存</button></div>`,
  p => {
    const i = $('#nm-in', p); setTimeout(() => i.focus(), 50);
    const ok = () => { const v = i.value.trim(); if(!v) return; const pr = profile(); pr.name = v; saveProfile(pr); closeModal(); onEnter.profile(); };
    $('#nm-ok', p).onclick = ok; i.onkeydown = e => { if(e.key === 'Enter') ok(); };
  });
}
$('#top-avatar').onclick = () => go('profile');
$('#prof-avatar').onclick = $('#prof-av-badge').onclick = () => go('avatar');

let avTab = 'av';
onEnter.avatar = () => {
  renderAvatars();
  const p = profile(), isAv = avTab === 'av';
  $('#av-tab-av img').src = A(isAv ? 'av_tab_av_on' : 'av_tab_av_off');
  $('#av-tab-fr img').src = A(isAv ? 'av_tab_fr_off' : 'av_tab_fr_on');
  $$('#s-avatar .av-lbl').forEach(e => e.remove());
  ['av_label_av', 'av_label_fr'].forEach((n, i) => {
    const l = img(n, null, 'av-lbl'); l.style.pointerEvents = 'none';
    l.style.opacity = (i === 0) === isAv ? 1 : .45; $('#s-avatar').appendChild(l);
  });
  const g = $('#av-grid'); g.innerHTML = '';
  const opts = isAv ? G.avatarColors.map(c => ({ color:c, frame:p.frame })) : [-1, 0, 1, 2, 3].map(f => ({ color:p.color, frame:f }));
  opts.forEach(o => {
    const cell = document.createElement('div');
    const on = isAv ? o.color === p.color : o.frame === p.frame;
    cell.className = 'av-cell avatar tap' + (on ? ' on' : '');
    cell.style.position = 'relative';
    cell.innerHTML = avatarHTML({ ...p, ...o });
    cell.onclick = () => { saveProfile({ ...profile(), ...o }); beep(800, .06); onEnter.avatar(); };
    g.appendChild(cell);
  });
};
$('#av-tab-av').onclick = () => { avTab = 'av'; onEnter.avatar(); };
$('#av-tab-fr').onclick = () => { avTab = 'fr'; onEnter.avatar(); };

/* =========================================================
   地圖（GPS 換算到手繪地圖）
   ========================================================= */
const ICONS = UI._map_icons;
const PIN0 = [UI.map_pin[0] + UI.map_pin[2]/2, UI.map_pin[1] + UI.map_pin[3]]; // 預設：入口附近
function buildMapMarks(){
  const box = $('#map-marks'); box.innerHTML = '';
  G.levels.forEach(L => {
    const [x, y] = ICONS[L.mapIcon];
    const m = document.createElement('div'); m.className = 'map-mark tap' + (Store.isDone(L.id) ? ' done' : '');
    m.style.left = cu(x); m.style.top = cu(y);
    m.innerHTML = `<span>${Store.isDone(L.id) ? '✓' : L.id}</span>`;
    m.onclick = () => levelCard(L);
    box.appendChild(m);
  });
}
// 用最小平方法，從六關的經緯度 → 地圖上圖示的位置，算出換算公式
function fitAffine(){
  const P = G.levels.map(L => [L.checkpoint.lat, L.checkpoint.lng, 1]);
  const solve = col => {
    const T = G.levels.map(L => ICONS[L.mapIcon][col]);
    const M = [[0,0,0],[0,0,0],[0,0,0]], v = [0,0,0];
    P.forEach((r, k) => { for(let i=0;i<3;i++){ v[i] += r[i]*T[k]; for(let j=0;j<3;j++) M[i][j] += r[i]*r[j]; } });
    for(let i=0;i<3;i++){ // 高斯消去
      let p = i; for(let k=i+1;k<3;k++) if(Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      [M[i], M[p]] = [M[p], M[i]]; [v[i], v[p]] = [v[p], v[i]];
      for(let k=i+1;k<3;k++){ const f = M[k][i]/M[i][i]; for(let j=i;j<3;j++) M[k][j] -= f*M[i][j]; v[k] -= f*v[i]; }
    }
    const x = [0,0,0];
    for(let i=2;i>=0;i--){ let s = v[i]; for(let j=i+1;j<3;j++) s -= M[i][j]*x[j]; x[i] = s/M[i][i]; }
    return x;
  };
  const a = solve(0), b = solve(1);
  return (lat, lng) => [a[0]*lat + a[1]*lng + a[2], b[0]*lat + b[1]*lng + b[2]];
}
let toMap, mapWatch = null;
function setPin(x, y){
  const pin = $('#map-pin'), w = 90, h = w * UI.map_pin[3] / UI.map_pin[2];
  place(pin, [x - w/2, y - h, w, h]);
}
onEnter.map = () => {
  buildMapMarks(); setPin(...PIN0);
  toMap = toMap || fitAffine();
  const st = $('#map-status');
  if(!('geolocation' in navigator)){ st.textContent = '這台裝置不支援定位，點動物圖示看關卡'; return; }
  st.textContent = '定位中…（點動物圖示可以看關卡）';
  mapWatch = navigator.geolocation.watchPosition(pos => {
    const [x, y] = toMap(pos.coords.latitude, pos.coords.longitude);
    if(x < 60 || x > 1180 || y < 700 || y > 2400){
      setPin(...PIN0); st.textContent = '你目前不在牧場範圍內，到了園區就會顯示位置';
    }else{
      setPin(x, y); st.textContent = `📍 你在這裡（GPS 誤差約 ${Math.round(pos.coords.accuracy)} 公尺）`;
    }
  }, () => { st.textContent = '無法定位（請允許定位權限），點動物圖示看關卡'; },
  { enableHighAccuracy:true, maximumAge:3000, timeout:15000 });
};
function stopMapGPS(){ if(mapWatch !== null){ navigator.geolocation.clearWatch(mapWatch); mapWatch = null; } }

/* =========================================================
   標題與啟動
   ========================================================= */
$('#btn-start').onclick = () => {
  beep(660, .08); setTimeout(() => beep(990, .12), 90);
  try{ sessionStorage.setItem('feiniu_started', '1'); }catch(e){}
  go('home');
  if(!Store.getJSON('welcomed')){
    Store.setJSON('welcomed', true);
    lineIdx = 0; $('#bubble-text').textContent = G.mimi[0];
  }
};

function refresh(){
  renderCoins(); renderAvatars(); steps = stepState();
  if(current && onEnter[current] && current !== 'map') onEnter[current]();
  checkNewClears();
}

layout(); addEventListener('resize', layout);
hydrate(); buildNav(); renderCoins(); renderAvatars(); uid();
// 第一次玩：把已完成的關卡記為已看過，避免一次跳很多視窗
if(!Store.getJSON('seenDone')) Store.setJSON('seenDone', []);

const start = (location.hash || '').slice(1);
let started = false; try{ started = !!sessionStorage.getItem('feiniu_started'); }catch(e){}
if(start && start !== 'title' && document.getElementById('s-' + start) && (start === 'levels' || started)) go(start);
else go('title');
checkNewClears();
addEventListener('pageshow', e => { if(e.persisted) refresh(); });

// 測試用：網址加 ?debug 會在主控台提供 FNDebug
if(DEBUG){
  window.FNDebug = {
    coins(n=5000){ Store.addCoins(n); renderCoins(true); },
    clear(id){ Store.markDone(id); refresh(); },
    reset(){ Store.reset(); location.reload(); },
    go,
  };
  console.log('FNDebug：coins(5000)、clear(關卡編號)、reset()');
}
})();
