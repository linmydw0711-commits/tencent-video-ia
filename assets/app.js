/* ===================================================================
   公共脚本：导航交互 / 卡片渲染 / 首页轮播 / 分类页筛选状态机 / 详情页
   —— 所有页面共用一套「状态 → 渲染」流程，筛选状态写入 URL hash，
      使「前进/后退」与「从详情页返回列表」都能恢复原有筛选结果。
   =================================================================== */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const byId = id => WORKS.find(w => w.id === id);

/* ---------- 卡片模板：元数据槽位固定，保证同类卡片标签一致 ---------- */
function cardHTML(w, from) {
  const q = from ? `&from=${from}` : '';
  const flagCls = w.flagClass || '';
  return `
  <a class="card" href="detail.html?id=${w.id}${q}" data-id="${w.id}">
    <div class="poster" data-ch="${w.title.slice(0, 2)}" style="--c1:${w.c1};--c2:${w.c2}">
      <span class="flag ${flagCls}">${w.flag}</span>
      <span class="ep">${w.eps}</span>
    </div>
    <h3>${w.title}</h3>
    <div class="m1">${w.year} · ${w.region} · ${w.cost}</div>
    <div class="m2">
      <span class="score">${w.score.toFixed(1)}</span>
      <span class="dot">|</span>
      <span>${w.genre} · ${w.sub}</span>
    </div>
  </a>`;
}

/* ---------- 顶栏：搜索热词下拉 + 首页入口高亮 ---------- */
function initTopbar() {
  const search = $('.search');
  if (search) {
    const input = $('input', search);
    input.addEventListener('focus', () => search.classList.add('is-open'));
    input.addEventListener('input', () => search.classList.toggle('is-open', !input.value));
    document.addEventListener('click', e => {
      if (!search.contains(e.target)) search.classList.remove('is-open');
    });
  }
}

/* ---------- 分组导航：二级菜单支持点击展开（触屏 / 无 hover 场景） ---------- */
function initNav() {
  $$('.nav-item.has-sub > a').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      const item = a.parentElement;
      const open = item.classList.contains('is-open');
      $$('.nav-item.has-sub').forEach(i => i.classList.remove('is-open'));
      item.classList.toggle('is-open', !open);
    });
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.nav-item.has-sub')) {
      $$('.nav-item.has-sub').forEach(i => i.classList.remove('is-open'));
    }
  });
}

/* ===================================================================
   首页 P01
   =================================================================== */
function initHome() {
  let heroIndex = 0;
  const hero = $('#hero');
  const thumbs = $('#heroThumbs');
  const dots = $('#heroDots');

  thumbs.innerHTML = HEROES.map((h, i) => `
    <button data-i="${i}" style="background:linear-gradient(160deg,${byId(h.id).c1},${byId(h.id).c2})">
      <span>${h.title}</span>
    </button>`).join('');
  dots.innerHTML = HEROES.map((_, i) => `<i data-i="${i}"></i>`).join('');

  function paintHero(i) {
    heroIndex = (i + HEROES.length) % HEROES.length;
    const h = HEROES[heroIndex];
    $('#heroKicker').textContent = h.kicker;
    $('#heroTitle').textContent = h.title;
    $('#heroSub').textContent = h.sub;
    $('#heroMeta').textContent = h.meta;
    $('#heroScore').textContent = h.score;
    $('#heroPlay').href = `detail.html?id=${h.id}&from=home`;
    hero.style.setProperty('--h1', h.c1);
    hero.style.setProperty('--h2', h.c2);
    $$('button', thumbs).forEach(b => b.classList.toggle('is-on', +b.dataset.i === heroIndex));
    $$('i', dots).forEach(d => d.classList.toggle('on', +d.dataset.i === heroIndex));
  }

  thumbs.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) paintHero(+b.dataset.i);
  });
  dots.addEventListener('click', e => {
    if (e.target.dataset.i) paintHero(+e.target.dataset.i);
  });
  $('#heroNext').addEventListener('click', () => paintHero(heroIndex + 1));
  paintHero(0);

  /* 内容标签（切换同一屏内的内容组合，不发生导航跳转） */
  const grid = $('#homeGrid');
  function paintTab(key) {
    const tab = HOME_TABS.find(t => t.key === key) || HOME_TABS[0];
    $$('#homeTabs button').forEach(b => b.classList.toggle('is-on', b.dataset.key === tab.key));
    grid.style.opacity = 0;
    requestAnimationFrame(() => {
      grid.innerHTML = tab.ids.map(id => cardHTML(byId(id), 'home')).join('');
      grid.style.opacity = 1;
    });
  }
  $('#homeTabs').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) paintTab(b.dataset.key);
  });
  paintTab('all');
}

/* ===================================================================
   分类页 P02 —— 分面筛选
   改进点：
     1) 三级层级：类型 › 题材 › 子题材（子题材随题材联动，全部默认展开）
     2) 标签统一：每个维度只用一种字段类型；结果卡片元数据槽位固定
     3) 交互：已选条件 chips、单项移除、一键清除、实时结果数、
             排序、空状态建议、URL hash 记忆（可分享/可回退）
   =================================================================== */
const CAT_DEFAULT = { type: '电视剧', genre: '', sub: '', region: '', year: '', cost: '', theater: '', award: '', score: '' };

function readHashState() {
  const raw = location.hash.replace(/^#/, '');
  const state = Object.assign({}, CAT_DEFAULT, { sort: 'hot' });
  if (!raw) return state;
  raw.split('&').forEach(pair => {
    const [k, v] = pair.split('=');
    if (k && v !== undefined) state[k] = decodeURIComponent(v);
  });
  return state;
}
function writeHashState(s) {
  const parts = Object.keys(s)
    .filter(k => s[k] !== '' && !(k === 'sort' && s[k] === 'hot'))
    .map(k => `${k}=${encodeURIComponent(s[k])}`);
  history.replaceState(null, '', '#' + parts.join('&'));
}
function hashStateString(s) {
  return Object.keys(s)
    .filter(k => s[k] !== '' && !(k === 'sort' && s[k] === 'hot'))
    .map(k => `${k}=${encodeURIComponent(s[k])}`).join('&');
}

function initCategory() {
  const state = readHashState();
  const facetBox = $('#facets');
  const hierBox = $('#hier');
  const appliedBox = $('#applied');
  const grid = $('#catGrid');
  const countBox = $('#resultCount');
  const emptyBox = $('#emptyState');
  const sortTabs = $('#sortTabs');

  /* --- 组选项；子题材在未选题材时置灰，避免出现「孤立标签」 --- */
  function optsHTML(list, key, cur, extra = {}) {
    return list.map(v => {
      const on = cur === v ? ' is-on' : '';
      const dis = extra.disabled ? ' disabled' : '';
      return `<button class="chip-o${on}" data-key="${key}" data-val="${v}"${dis}>${v}</button>`;
    }).join('');
  }

  function paintFacets() {
    const typeHTML = optsHTML(TYPES, 'type', state.type);
    const genreHTML = optsHTML(Object.keys(GENRES), 'genre', state.genre);
    const subList = state.genre ? GENRES[state.genre] : [];
    const subHTML = subList.length
      ? optsHTML(subList, 'sub', state.sub)
      : `<span class="tip-inline">请先选择题材</span>`;
    const costHTML = optsHTML(COSTS, 'cost', state.cost);
    const regionHTML = optsHTML(REGIONS, 'region', state.region);
    const yearHTML = optsHTML(YEARS, 'year', state.year);
    const theaterHTML = optsHTML(THEATERS, 'theater', state.theater);
    const awardHTML = optsHTML(AWARDS, 'award', state.award);
    const scoreHTML = optsHTML(SCORES, 'score', state.score);

    facetBox.innerHTML = `
      <div class="frow">
        <span class="flabel">类型</span>
        <div class="fopts">${typeHTML}</div>
      </div>
      <div class="frow">
        <span class="flabel">题材</span>
        <div class="fopts">${genreHTML}</div>
      </div>
      <div class="frow">
        <span class="flabel">子题材</span>
        <div class="fopts">${subHTML}</div>
      </div>
      <div class="frow">
        <span class="flabel">资费</span>
        <div class="fopts">${costHTML}</div>
      </div>
      <div class="frow">
        <span class="flabel">地区</span>
        <div class="fopts">${regionHTML}</div>
      </div>
      <div class="frow">
        <span class="flabel">年份</span>
        <div class="fopts">${yearHTML}</div>
      </div>
      <div class="frow">
        <span class="flabel">剧场</span>
        <div class="fopts">${theaterHTML}</div>
      </div>
      <div class="frow">
        <span class="flabel">奖项</span>
        <div class="fopts">${awardHTML}</div>
      </div>
      <div class="frow">
        <span class="flabel">评分</span>
        <div class="fopts">${scoreHTML}</div>
      </div>`;
  }

  /* --- 当前层级路径：让用户始终知道自己在哪一层 --- */
  function paintHier() {
    const parts = [];
    parts.push(`<span class="lv"><span class="cur">${state.type}</span></span>`);
    parts.push(`<span class="arw">›</span>`);
    parts.push(`<span class="lv">${state.genre
      ? `<span class="cur">${state.genre}</span>`
      : `<span class="empty">全部题材</span>`}</span>`);
    if (state.sub) {
      parts.push(`<span class="arw">›</span>`);
      parts.push(`<span class="lv"><span class="cur">${state.sub}</span></span>`);
    }
    hierBox.innerHTML = parts.join('');
  }

  /* --- 已选条件 chips --- */
  const LABELS = { type: '类型', genre: '题材', sub: '子题材', region: '地区', year: '年份', cost: '资费', theater: '剧场', award: '奖项', score: '评分' };
  function paintApplied() {
    const keys = Object.keys(LABELS).filter(k => state[k]);
    if (!keys.length) {
      appliedBox.innerHTML = `<span class="lab">已选条件</span><span class="none">暂无</span>`;
      return;
    }
    appliedBox.innerHTML = `<span class="lab">已选条件</span>` +
      keys.map(k => `<span class="sel"><span class="k">${LABELS[k]}：</span><b>${state[k]}</b>
        <button data-del="${k}" title="移除该条件">✕</button></span>`).join('') +
      `<button class="clear-all" id="clearAll">清除全部</button>`;
  }

  /* --- 过滤 + 排序 --- */
  function yearMatch(w, y) {
    if (!y) return true;
    const yr = w.year;
    if (y === '即将上线') return false;
    if (y === '更早') return yr < '2010';
    if (y === '2020–2016') return yr >= '2016' && yr <= '2020';
    if (y === '2015–2011') return yr >= '2011' && yr <= '2015';
    if (y === '2010–2000') return yr >= '2000' && yr <= '2010';
    return yr === y;
  }
  function filtered() {
    let list = WORKS.filter(w =>
      (!state.type || w.type === state.type) &&
      (!state.genre || w.genre === state.genre) &&
      (!state.sub || w.sub === state.sub) &&
      (!state.region || w.region === state.region) &&
      (!state.cost || w.cost === state.cost) &&
      (!state.theater || w.theater === state.theater) &&
      (!state.award || w.award === state.award) &&
      (!state.score || (state.score === '9 分以上' ? w.score >= 9 : w.score >= 8)) &&
      yearMatch(w, state.year)
    );
    if (state.sort === 'score') list.sort((a, b) => b.score - a.score);
    else if (state.sort === 'new') list.sort((a, b) => b.date.localeCompare(a.date));
    else list.sort((a, b) => b.hot - a.hot);
    return list;
  }

  function paintResults() {
    const list = filtered();
    countBox.innerHTML = `<b>${list.length}</b> 部作品`;
    if (!list.length) {
      grid.innerHTML = '';
      grid.style.display = 'none';
      emptyBox.style.display = 'block';
      emptyBox.innerHTML = `
        <div class="big">🔍</div>
        <h3>没有符合当前条件的作品</h3>
        <div class="acts">
          <button class="btn-mini" id="emptyClear">清除全部条件</button>
          <button class="btn-mini" id="emptyGenre">只看「${state.genre || '古装'}」题材</button>
        </div>`;
      $('#emptyClear').onclick = resetAll;
      $('#emptyGenre').onclick = () => {
        Object.assign(state, CAT_DEFAULT, { genre: state.genre || '古装' });
        commit();
      };
    } else {
      emptyBox.style.display = 'none';
      grid.style.display = 'grid';
      const qs = hashStateString(state);
      grid.innerHTML = list.map(w => cardHTML(w, 'category').replace(
        `detail.html?id=${w.id}&from=category`,
        `detail.html?id=${w.id}&from=category&q=${encodeURIComponent(qs)}`
      )).join('');
    }
  }

  function paintSortTabs() {
    $$('#sortTabs button').forEach(b => b.classList.toggle('is-on', b.dataset.sort === state.sort));
  }

  function commit() {
    if (!state.genre) state.sub = '';           // 题材清空后子题材随之失效
    if (state.sub && !(GENRES[state.genre] || []).includes(state.sub)) state.sub = '';
    writeHashState(state);
    paintFacets(); paintHier(); paintApplied(); paintResults(); paintSortTabs();
  }

  function resetAll() {
    Object.assign(state, CAT_DEFAULT);
    state.sort = 'hot';
    commit();
  }

  facetBox.addEventListener('click', e => {
    const b = e.target.closest('button[data-key]');
    if (!b || b.disabled) return;
    const k = b.dataset.key, v = b.dataset.val;
    state[k] = state[k] === v ? '' : v;         // 再次点击取消选择
    commit();
  });

  appliedBox.addEventListener('click', e => {
    if (e.target.id === 'clearAll') return resetAll();
    const del = e.target.closest('[data-del]');
    if (del) { state[del.dataset.del] = ''; commit(); }
  });

  sortTabs.addEventListener('click', e => {
    const b = e.target.closest('button[data-sort]');
    if (!b) return;
    state.sort = b.dataset.sort;
    commit();
  });

  window.addEventListener('hashchange', () => {
    Object.assign(state, readHashState());
    commit();
  });

  commit();
}

/* ===================================================================
   详情页 P03
   =================================================================== */
function initDetail() {
  const params = new URLSearchParams(location.search);
  const w = byId(params.get('id')) || byId('w6');
  const fromCategory = params.get('from') === 'category';
  const backQ = params.get('q') || '';

  document.title = `${w.title} - 腾讯视频（改进后）`;

  /* 面包屑：首页 › 电视剧 › 题材 › 作品（逐级可点，末级可下拉切换同层） */
  const genreHref = `category.html#type=${encodeURIComponent(w.type)}&genre=${encodeURIComponent(w.genre)}`;
  $('#bcType').href = `category.html#type=${encodeURIComponent(w.type)}`;
  $('#bcType').textContent = w.type;
  $('#bcGenre').href = genreHref;
  $('#bcGenre').textContent = w.genre;
  $('#bcHere').textContent = w.title;

  const siblings = WORKS.filter(x => x.genre === w.genre && x.id !== w.id).slice(0, 4);
  $('#sibList').innerHTML = `<div class="st">「${w.genre}」题材下的其他作品</div>` +
    siblings.map(s => `<a href="detail.html?id=${s.id}">${s.title} · ${s.sub} · ${s.score.toFixed(1)} 分</a>`).join('');
  $('#sibToggle').addEventListener('click', e => {
    e.stopPropagation();
    $('#bcLast').classList.toggle('is-open');
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('#bcLast')) $('#bcLast').classList.remove('is-open');
  });

  /* 返回上级：主按钮直达上级频道，并可保留列表页筛选条件 */
  $('#backUp').innerHTML = `‹ 返回上级：<b>${w.genre}</b>频道`;
  $('#backUp').href = fromCategory && backQ ? `category.html#${backQ}` : genreHref;
  $('#keepHint').innerHTML = fromCategory && backQ
    ? `已保留你在列表页的筛选条件 · <a href="category.html#${backQ}">返回列表查看全部结果</a>`
    : `<a href="category.html#type=${encodeURIComponent(w.type)}">查看「${w.type}」全部作品</a>`;

  /* 右侧信息卡 */
  $('#dTitle').innerHTML = `${w.title} <span class="alias">简介 ›</span>`;
  $('#dFacts').innerHTML = `<span>${w.region}</span><span>${w.year}</span><span>${w.genre} · ${w.sub}</span>`;
  $('#dScore').innerHTML = `${w.score.toFixed(1)} <span>分</span>`;
  $('#dHeat').textContent = `👁 ${(w.hot * 180).toLocaleString()} 人在看`;
  $('#dTotal').textContent = `${w.eps} · ${w.cost === '会员' ? '会员看全集' : '免费观看'}`;
  $('#dDesc').textContent = `${w.title}（${w.year}，${w.region}）是一部${w.genre}题材剧集，细分题材为「${w.sub}」。`
    + `本剧由 ${w.actors} 主演，共 ${w.total} 集。故事围绕时代洪流中的个体抉择展开，`
    + `以细腻的人物刻画与紧凑的叙事节奏，呈现一段关于理想、亲情与坚持的历程。`;
  $('#dActorRow').innerHTML = w.actors.split(' / ').map((n, i) => `
    <div class="actor">
      <div class="av" style="--a1:${i % 2 ? '#3f4a63' : '#4a5568'};--a2:${i % 2 ? '#1b2230' : '#232a38'}"></div>
      <div><div class="nm">${n}</div><div class="rl">主演</div></div>
    </div>`).join('');

  /* 选集：1-30 / 31-60 分段切换 */
  function paintEpisodes(start) {
    $('#epsList').innerHTML = Array.from({ length: 15 }, (_, i) => {
      const n = start + i;
      if (n > w.total) return '';
      const vip = n > 2 ? '<span class="vip">VIP</span>' : '';
      return `<button class="${n === 1 ? 'is-on' : ''}">${n}${vip}</button>`;
    }).join('');
  }
  $$('.eps-range button').forEach(b => {
    b.addEventListener('click', () => {
      $$('.eps-range button').forEach(x => x.classList.remove('is-on'));
      b.classList.add('is-on');
      paintEpisodes(+b.dataset.start);
    });
  });
  paintEpisodes(1);

  /* 吸顶返回条：滚动离开首屏后强化「返回上级 / 回列表」路径 */
  const sticky = $('#stickyNav');
  const backLabel = fromCategory && backQ ? '返回列表（保留筛选）' : `返回「${w.genre}」频道`;
  $('#stickyBack').textContent = `‹ ${backLabel}`;
  $('#stickyBack').href = fromCategory && backQ ? `category.html#${backQ}` : genreHref;
  $('#stickyTitle').textContent = w.title;
  $('#stickyCrumb').innerHTML =
    `<a href="index.html">首页</a> <span class="sep">›</span>
     <a href="category.html#type=${encodeURIComponent(w.type)}">${w.type}</a>
     <span class="sep">›</span> <a href="${genreHref}">${w.genre}</a>`;
  window.addEventListener('scroll', () => {
    sticky.classList.toggle('show', window.scrollY > 300);
  }, { passive: true });

  /* 简介展开/收起 */
  $('#descToggle').addEventListener('click', () => {
    const box = $('#dDesc');
    box.classList.toggle('fold');
    $('#descToggle').textContent = box.classList.contains('fold') ? '展开 ›' : '收起 ⌃';
  });

  /* 相关推荐：同题材优先 */
  const rel = WORKS.filter(x => x.id !== w.id)
    .sort((a, b) => (b.genre === w.genre) - (a.genre === w.genre))
    .slice(0, 5);
  $('#relatedGrid').innerHTML = rel.map(x => cardHTML(x, 'detail')).join('');
}

/* ---------- 启动 ---------- */
document.addEventListener('DOMContentLoaded', () => {
  initTopbar();
  initNav();
  const page = document.body.dataset.page;
  if (page === 'home') initHome();
  if (page === 'category') initCategory();
  if (page === 'detail') initDetail();
});
