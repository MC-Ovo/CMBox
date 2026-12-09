/* ==========================================================================
   meter.js — 仪表测试页

   两部分：
   1. 页面切换（顶栏：工作台 / 仪表测试）。两个页面的内容都在中间那一列，
      同一时刻只显示一个；URL 用 `#/meter` 深链，Esc 从仪表测试退回工作台。
   2. 测试项「基本功能测试」：填输入/输出路径 → 开始 → 轮询快照显示阶段、
      风格进度、OK/NG 条数、最终确认表路径。所有状态都由服务端快照驱动
      （`snap.meter`），前端不自己维护任务状态，刷新页面也不丢。
   ========================================================================== */
'use strict';

const PAGES = ['workbench', 'meter'];
const PAGE_EL = { workbench: 'pageWorkbench', meter: 'pageMeter' };

const METER = { page: 'workbench' };

const METER_UI = {
  bound: false,
  pathsInit: false,      // 输入/输出路径是否已按服务端默认值回填（只回填一次）
  lastPhase: '',
};

const METER_PHASE_TEXT = {
  idle: '待运行',
  precheck: '预检中',
  running: '运行中',
  stopping: '停止中',
  stopped: '已停止',
  done: '已完成',
  error: '失败',
};

const METER_BUSY = ['precheck', 'running', 'stopping'];

function currentPage() { return METER.page; }
function meterIsOpen() { return METER.page === 'meter'; }

function showPage(name, pushHash) {
  if (!PAGES.includes(name)) name = 'workbench';
  METER.page = name;
  document.body.dataset.page = name;
  for (const page of PAGES) {
    const node = document.getElementById(PAGE_EL[page]);
    if (node) node.classList.toggle('hidden', page !== name);
  }
  document.querySelectorAll('.nav-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.page === name);
  });
  if (pushHash !== false) {
    const want = name === 'meter' ? '#/meter' : '#/';
    if (location.hash !== want) location.hash = want;
  }
}

function applyPageRoute() {
  showPage(location.hash === '#/meter' ? 'meter' : 'workbench', false);
}

function bindMeterView() {
  const tabs = document.querySelectorAll('.nav-tab');
  if (!tabs.length) return;                     // 旧页面（没刷新）兜底
  tabs.forEach(tab => tab.addEventListener('click', () => showPage(tab.dataset.page)));
  window.addEventListener('hashchange', applyPageRoute);
  document.body.dataset.page = 'workbench';
  applyPageRoute();
}

/* ------------------------------------------------------- 基本功能测试项 */
function bindMeterBasic() {
  if (METER_UI.bound) return;
  const start = document.getElementById('btnMeterStart');
  if (!start) return;                           // 页面没有这个测试项（老 HTML）
  METER_UI.bound = true;
  start.addEventListener('click', onMeterStart);
  const stop = document.getElementById('btnMeterStop');
  if (stop) stop.addEventListener('click', onMeterStop);
  const check = document.getElementById('btnMeterCheck');
  if (check) check.addEventListener('click', onMeterCheck);
  const open = document.getElementById('btnMeterOpen');
  if (open) open.addEventListener('click', onMeterOpen);
}

function meterPaths() {
  const input = document.getElementById('meterInput');
  const output = document.getElementById('meterOutput');
  return { input: (input && input.value || '').trim(), output: (output && output.value || '').trim() };
}

async function onMeterStart() {
  const paths = meterPaths();
  const res = await API.action('meter_start', paths);
  renderMeterChecks(res && res.checks);
  if (res && res.ok === false) showMeterMsg(res.message || '启动失败', 'error');
  else showMeterMsg('已开始，正在预检…', 'info');
}

async function onMeterStop() {
  const res = await API.action('meter_stop', {});
  if (res && res.ok) showMeterMsg('已请求停止，本轮 raw 会丢弃', 'warn');
}

async function onMeterCheck() {
  const res = await API.action('meter_precheck', meterPaths());
  renderMeterChecks(res && res.checks);
  showMeterMsg(res && res.message || '', res && res.ok ? 'info' : 'error');
}

async function onMeterOpen() {
  const res = await API.action('meter_open', {});
  if (res && res.ok === false) toast(res.message || '打不开输出目录', 'error');
}

/* 预检 / 错误明细列表 */
function renderMeterChecks(checks) {
  const list = document.getElementById('meterChecks');
  if (!list) return;
  if (!checks || !checks.length) {
    list.classList.add('hidden');
    list.innerHTML = '';
    return;
  }
  list.innerHTML = '';
  for (const item of checks) {
    const li = el('li', { class: 'meter-check ' + (item.ok ? 'ok' : (item.level === 'warn' ? 'warn' : 'bad')) });
    li.appendChild(el('span', { class: 'meter-check-name', text: item.name }));
    li.appendChild(el('span', { class: 'meter-check-detail', text: item.detail || '' }));
    list.appendChild(li);
  }
  list.classList.remove('hidden');
}

function showMeterMsg(text, kind) {
  const node = document.getElementById('meterMsg');
  if (!node) return;
  if (!text) {
    node.classList.add('hidden');
    node.textContent = '';
    node.className = 'meter-msg hidden';
    return;
  }
  node.className = 'meter-msg ' + (kind || 'info');
  node.textContent = text;
}

function renderMeterStyles(styles) {
  const box = document.getElementById('meterStyles');
  if (!box) return;
  if (!styles || !styles.length) { box.innerHTML = ''; return; }
  box.innerHTML = '';
  for (const item of styles) {
    const cls = 'meter-style' + (item.state === 'done' ? ' done' : '')
      + (item.state === 'error' ? ' error' : '')
      + (item.state === 'running' ? ' running' : '');
    const node = el('span', { class: cls });
    node.appendChild(el('b', { text: item.name }));
    const detail = item.state === 'pending'
      ? (item.total ? '待跑 ' + item.total : '待跑')
      : (item.state === 'error' ? '失败' : 'OK ' + (item.ok || 0) + ' / NG ' + (item.ng || 0));
    node.appendChild(el('small', { text: detail }));
    box.appendChild(node);
  }
}

function renderMeter(snap) {
  const meter = (snap && snap.meter) || null;
  if (!meter) return;
  bindMeterBasic();

  const paths = (snap && snap.meter_paths) || {};
  const input = document.getElementById('meterInput');
  const output = document.getElementById('meterOutput');
  if (!METER_UI.pathsInit) {
    if (input && !input.value) input.value = paths.input || '';
    if (output && !output.value) output.value = paths.output || '';
    METER_UI.pathsInit = true;
  }

  const phase = meter.phase || 'idle';
  const busy = METER_BUSY.includes(phase);
  const changing = phase !== METER_UI.lastPhase;
  METER_UI.lastPhase = phase;

  const badge = document.getElementById('meterBadge');
  if (badge) {
    badge.textContent = METER_PHASE_TEXT[phase] || phase;
    badge.className = 'meter-state ' + phase;
  }
  const start = document.getElementById('btnMeterStart');
  const stop = document.getElementById('btnMeterStop');
  if (start) start.disabled = busy;
  if (stop) stop.disabled = !busy;
  if (input) input.disabled = busy;
  if (output) output.disabled = busy;

  const openBtn = document.getElementById('btnMeterOpen');
  if (openBtn) openBtn.classList.toggle('hidden', !meter.run_dir);

  // 阶段 + 进度
  const stage = document.getElementById('meterStageText');
  if (stage) {
    let text = meter.stage_label || '';
    if (busy && meter.style_name) {
      text += ' · 风格 ' + (meter.style_index || 1) + '/' + (meter.style_total || 4) + ' ' + meter.style_name;
      if (meter.case_total) text += ' · 用例 ' + (meter.case_done || 0) + '/' + meter.case_total;
    }
    if (busy && meter.elapsed_s) text += ' · 用时 ' + Math.round(meter.elapsed_s) + 's';
    text += (text ? ' · ' : '') + '输入 ' + (meter.input_dir || paths.input || '-');
    stage.textContent = text;
    stage.title = meter.message || '';
  }

  const doneStyles = (meter.styles || []).filter(item => item.state === 'done' || item.state === 'error').length;
  const curTotal = meter.case_total || 0;
  const curDone = meter.case_done || 0;
  const totalStyles = meter.style_total || 4;
  let pct = ((doneStyles + (curTotal ? Math.min(1, curDone / curTotal) : 0)) / totalStyles) * 100;
  if (phase === 'done') pct = 100;
  if (phase === 'idle') pct = 0;
  const fill = document.getElementById('meterProgFill');
  if (fill) fill.style.width = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
  const progText = document.getElementById('meterProgText');
  if (progText) {
    progText.textContent = meter.phase === 'done'
      ? '4/4 风格完成'
      : '进度 ' + Math.round(pct) + '%（' + doneStyles + '/' + totalStyles + ' 风格）';
  }

  renderMeterStyles(meter.styles);

  const okNode = document.getElementById('meterOk');
  const ngNode = document.getElementById('meterNg');
  if (okNode) okNode.textContent = meter.ok || 0;
  if (ngNode) {
    ngNode.textContent = meter.ng || 0;
    ngNode.parentElement.classList.toggle('has-ng', (meter.ng || 0) > 0);
  }
  const xlsx = document.getElementById('meterXlsx');
  if (xlsx) {
    xlsx.textContent = meter.xlsx_path ? '确认表：' + meter.xlsx_path : '';
    xlsx.title = meter.xlsx_path || '';
  }

  if (changing || meter.message) {
    if (phase === 'error') {
      showMeterMsg(meter.message || '测试失败', 'error');
      renderMeterChecks(meter.checks);
    } else if (phase === 'done' || phase === 'stopped') {
      showMeterMsg(meter.message || '', phase === 'done' ? 'info' : 'warn');
    } else if (phase === 'running' && meter.message === '') {
      showMeterMsg('', '');
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  bindMeterView();
  bindMeterBasic();
});
