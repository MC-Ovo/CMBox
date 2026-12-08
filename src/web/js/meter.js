/* ==========================================================================
   meter.js — 页面切换（顶栏：工作台 / 仪表测试）

   顶栏只做页面切替；两个页面的内容都放在中间那一列，同一时刻只显示一个。
   仪表测试目前是壳子（#meterShell），内容后续填充。
   URL 用 `#/meter` 深链，Esc 从仪表测试退回工作台。
   ========================================================================== */
'use strict';

const PAGES = ['workbench', 'meter'];
const PAGE_EL = { workbench: 'pageWorkbench', meter: 'pageMeter' };

const METER = { page: 'workbench' };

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

document.addEventListener('DOMContentLoaded', bindMeterView);
