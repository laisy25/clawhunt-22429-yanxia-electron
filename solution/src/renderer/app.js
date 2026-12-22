// 檐下 v2 — 渲染进程（原生 JS，无框架；主进程持有数据与校验，渲染层负责交互与跨端呈现）
'use strict';

const $ = (selector) => document.querySelector(selector);
const tid = (id) => `[data-testid="${id}"]`;
const tq = (id) => $(tid(id));

const CONDITION_LABEL = { good: '完好', watch: '关注', defect: '隐患' };
const STATUS_LABEL = { draft: '草稿', submitted: '已提交', archived: '已归档' };
const THEME_LABEL = { system: '跟随系统', light: '浅色', dark: '深色' };
const OVERLAY_IDS = ['record-dialog', 'import-panel', 'shortcuts-dialog', 'about-dialog'];
const OVERLAY_FALLBACK = {
  'record-dialog': 'new-btn',
  'import-panel': 'import-btn',
  'shortcuts-dialog': 'shortcuts-btn',
  'about-dialog': 'new-btn',
};
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const state = {
  catalog: null,
  records: [],
  app: { name: '檐下', version: '2.0.0' },
  deviceId: '',
  platform: { os: 'win32', isMac: false, isWin: true, isLinux: false, shortcutLabels: {} },
  theme: 'system',
  resolvedTheme: 'light',
  layout: 'wide',
  selectedId: null,
  editingId: null,
  overlay: null,
  lastFocus: null,
  filters: { site: 'all', condition: 'all', status: 'all', q: '' },
  importReport: null,
  toastTimer: null,
};

/* ── 基础工具 ───────────────────────────────────────── */

function pad2(n) {
  return String(n).padStart(2, '0');
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// UTC ISO → 东八区 'YYYY-MM-DD HH:mm'（展示用；与主进程 time.js 规则一致）
function isoToLocal(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const t = new Date(ms + 8 * 3600 * 1000);
  return (
    `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())} ` +
    `${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}`
  );
}

function nowLocal() {
  return isoToLocal(new Date().toISOString());
}

function cpOf(record) {
  return state.catalog.checkpoints.find((c) => c.id === record.checkpointId) || null;
}

function siteOf(record) {
  const cp = cpOf(record);
  if (!cp) return null;
  return state.catalog.sites.find((s) => s.id === cp.siteId) || null;
}

function cpLabel(checkpointId) {
  const cp = state.catalog.checkpoints.find((c) => c.id === checkpointId);
  if (!cp) return checkpointId;
  const site = state.catalog.sites.find((s) => s.id === cp.siteId);
  return `${site ? site.name : cp.siteId} · ${cp.name}`;
}

function visibleRecords() {
  const { site, condition, status, q } = state.filters;
  const needle = q.trim().toLowerCase();
  return state.records
    .filter((record) => {
      if (site !== 'all' && (cpOf(record) || {}).siteId !== site) return false;
      if (condition !== 'all' && record.condition !== condition) return false;
      if (status !== 'all' && record.status !== status) return false;
      if (needle) {
        const cp = cpOf(record);
        const st = siteOf(record);
        const hay = [record.id, record.inspector, record.note, cp ? cp.name : '', st ? st.name : ''].join('\n').toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.inspectedAt !== b.inspectedAt) return a.inspectedAt < b.inspectedAt ? 1 : -1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
}

/* ── 布局 / 外观 / 平台标记 ─────────────────────────── */

function updateLayout() {
  const width = window.innerWidth;
  const layout = width >= 1180 ? 'wide' : width >= 821 ? 'medium' : 'compact';
  state.layout = layout;
  document.documentElement.dataset.layout = layout;
}

function applyTheme(theme, resolved) {
  state.theme = theme;
  state.resolvedTheme = resolved;
  document.documentElement.dataset.theme = resolved;
  const label = THEME_LABEL[theme] || theme;
  const toggle = tq('theme-toggle');
  toggle.title = `外观：${label}`;
  toggle.setAttribute('aria-label', `切换外观（当前：${label}）`);
}

function applyShortcutLabels(platform) {
  const labels = platform.shortcutLabels || {};
  const set = (id, text) => {
    const el = tq(id);
    if (el) el.textContent = text;
  };
  set('shortcut-new', labels.new || 'Ctrl+N');
  set('shortcut-search', labels.search || 'Ctrl+F');
  set('shortcut-import', labels.import || 'Ctrl+I');
  set('shortcut-export', labels.export || 'Ctrl+E');
  set('shortcut-help', labels.shortcuts || 'Ctrl+/');
  set('shortcut-esc', 'Esc');
  tq('about-platform').textContent = platform.isMac ? 'macOS' : platform.isWin ? 'Windows' : 'Linux';
  tq('about-version').textContent = state.app.version;
}

/* ── 渲染 ───────────────────────────────────────────── */

function renderList() {
  const list = visibleRecords();
  if (state.selectedId && !list.some((r) => r.id === state.selectedId)) state.selectedId = null;

  const rows = list.map((record) => {
    const cp = cpOf(record);
    const site = siteOf(record);
    const selected = record.id === state.selectedId;
    return (
      `<button type="button" class="record-row" role="listitem" data-testid="record-row-${escapeHtml(record.id)}" data-record-id="${escapeHtml(record.id)}"${selected ? ' aria-current="true"' : ''}>` +
      `<span class="row-main">` +
      `<span class="row-top">` +
      `<span class="row-site">${escapeHtml(site ? site.name : '未知建筑')}</span>` +
      `<span class="row-cp">${escapeHtml(cp ? cp.name : record.checkpointId)}</span>` +
      `<span class="row-meta">${escapeHtml(record.inspector)} · ${escapeHtml(isoToLocal(record.inspectedAt))}</span>` +
      `</span>` +
      `<span class="row-note">${escapeHtml(record.note || '（无备注）')}</span>` +
      `</span>` +
      `<span class="row-badges">` +
      `<span class="badge badge-${escapeHtml(record.condition)}">${CONDITION_LABEL[record.condition] || record.condition}</span>` +
      `<span class="badge badge-status-${escapeHtml(record.status)}">${STATUS_LABEL[record.status] || record.status}</span>` +
      `</span>` +
      `</button>`
    );
  });

  tq('record-list').innerHTML = rows.join('');
  tq('result-count').textContent = String(list.length);
  tq('list-empty').hidden = list.length !== 0;
}

function renderStats() {
  const all = state.records;
  tq('stat-total').textContent = String(all.length);
  tq('stat-defect').textContent = String(all.filter((r) => r.condition === 'defect').length);
  tq('stat-draft').textContent = String(all.filter((r) => r.status === 'draft').length);
  tq('stat-submitted').textContent = String(all.filter((r) => r.status === 'submitted').length);
}

function renderDetail() {
  const panel = tq('detail-panel');
  const record = state.records.find((r) => r.id === state.selectedId);
  document.documentElement.dataset.detail = record ? 'open' : 'closed';
  if (!record) {
    panel.hidden = true;
    return;
  }
  const set = (id, text) => {
    tq(id).textContent = text;
  };
  set('detail-id', record.id);
  set('detail-checkpoint', cpLabel(record.checkpointId));
  set('detail-site', (siteOf(record) || {}).name || '未知建筑');
  set('detail-inspector', record.inspector);
  set('detail-time', isoToLocal(record.inspectedAt));
  set('detail-condition', CONDITION_LABEL[record.condition] || record.condition);
  set('detail-severity', String(record.severity));
  set('detail-note', record.note || '—');
  set('detail-status', STATUS_LABEL[record.status] || record.status);
  tq('detail-status').className = `badge badge-status-${record.status}`;

  tq('edit-btn').disabled = record.status !== 'draft';
  tq('delete-btn').disabled = record.status !== 'draft';
  tq('submit-btn').disabled = record.status !== 'draft';
  tq('archive-btn').disabled = record.status !== 'submitted';
  panel.hidden = false;
}

function renderAll() {
  renderStats();
  renderList();
  renderDetail();
}

/* ── 提示 / 弹层 / 焦点 ─────────────────────────────── */

function showToast(text, isError) {
  const el = tq('toast');
  el.textContent = text;
  el.classList.toggle('toast-error', Boolean(isError));
  el.hidden = false;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 4200);
}

function focusables(root) {
  return Array.from(root.querySelectorAll(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
}

function openOverlay(name, focusTarget) {
  state.lastFocus = document.activeElement;
  state.overlay = name;
  for (const id of OVERLAY_IDS) tq(id).hidden = id !== name;
  const root = tq(name);
  const target = focusTarget || root.querySelector(FOCUSABLE) || root;
  if (target && typeof target.focus === 'function') target.focus();
}

function closeOverlay(focusBack) {
  const name = state.overlay;
  if (!name) return;
  state.overlay = null;
  tq(name).hidden = true;
  if (focusBack === false) return;
  const opener = state.lastFocus;
  const fallback = tq(OVERLAY_FALLBACK[name] || 'new-btn');
  if (opener && opener !== document.body && document.contains(opener) && typeof opener.focus === 'function' && !opener.disabled) {
    opener.focus();
  } else if (fallback && document.contains(fallback)) {
    fallback.focus();
  }
}

function wireOverlay(name) {
  const root = tq(name);
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeOverlay(true);
      return;
    }
    if (event.key !== 'Tab') return;
    const items = focusables(root);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !root.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !root.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  });
  root.addEventListener('mousedown', (event) => {
    if (event.target === root) closeOverlay(true);
  });
}

/* ── 详情 / 返回 ────────────────────────────────────── */

function selectRecord(id) {
  state.selectedId = id;
  renderAll();
}

function closeDetail() {
  const previous = state.selectedId;
  state.selectedId = null;
  renderAll();
  if (previous) {
    const row = document.querySelector(`[data-testid="record-row-${previous}"]`);
    if (row) row.focus();
  }
}

function openRecordById(id) {
  const record = state.records.find((r) => r.id === id && !r.deleted);
  if (!record) {
    showToast(`未找到记录 ${id}`, true);
    return false;
  }
  if (state.overlay) closeOverlay(false);
  state.selectedId = id;
  renderAll();
  return true;
}

/* ── 记录表单 ───────────────────────────────────────── */

function setFormError(message) {
  const el = tq('form-error');
  if (!message) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.textContent = message;
  el.hidden = false;
}

function openRecordDialog(record) {
  state.editingId = record ? record.id : null;
  $('#dialog-title').textContent = record ? '编辑巡检' : '新建巡检';
  tq('input-inspector').value = record ? record.inspector : '';
  tq('input-checkpoint').value = record ? record.checkpointId : 'CP-01';
  tq('input-time').value = record ? isoToLocal(record.inspectedAt) : nowLocal();
  tq('input-condition').value = record ? record.condition : 'good';
  tq('input-severity').value = record ? String(record.severity) : '0';
  tq('input-note').value = record ? record.note : '';
  setFormError('');
  openOverlay('record-dialog', tq('input-inspector'));
}

function readForm() {
  return {
    inspector: tq('input-inspector').value.trim(),
    checkpointId: tq('input-checkpoint').value,
    inspectedAt: tq('input-time').value.trim(),
    condition: tq('input-condition').value,
    severity: Number(tq('input-severity').value),
    note: tq('input-note').value,
  };
}

async function saveRecord() {
  const input = readForm();
  const editing = state.editingId;
  const result = editing ? await window.eaves.updateRecord(editing, input) : await window.eaves.createRecord(input);
  if (!result || !result.ok) {
    setFormError(result && result.error ? result.error.message : '保存失败');
    return;
  }
  state.records = result.records;
  closeOverlay(true);
  state.selectedId = result.record.id;
  renderAll();
  showToast(editing ? '已保存修改' : '已保存新巡检');
}

/* ── 状态动作 ───────────────────────────────────────── */

async function transitionSelected(action) {
  const id = state.selectedId;
  if (!id) return;
  const result = await window.eaves.transition(id, action);
  if (!result || !result.ok) {
    showToast(result && result.error ? result.error.message : '操作失败', true);
    return;
  }
  state.records = result.records;
  renderAll();
  showToast(action === 'submit' ? '已提交记录' : '已归档记录');
}

async function deleteSelected() {
  const id = state.selectedId;
  if (!id) return;
  const result = await window.eaves.deleteRecord(id);
  if (!result || !result.ok) {
    showToast(result && result.error ? result.error.message : '删除失败', true);
    return;
  }
  state.records = result.records;
  state.selectedId = null;
  renderAll();
  showToast('已删除记录');
}

/* ── 导出 / 导入 ────────────────────────────────────── */

async function doExport() {
  const result = await window.eaves.exportBundle();
  if (!result || !result.ok) {
    showToast(`导出失败：${result && result.error ? result.error.message : '未知错误'}`, true);
    return;
  }
  showToast(`已导出 ${result.count} 条记录`);
}

function openImport() {
  state.importReport = null;
  tq('import-filename').textContent = '尚未选择文件';
  tq('import-input').value = '';
  renderImportError(null);
  renderImportReport();
  openOverlay('import-panel', tq('import-pick'));
}

function renderImportError(error) {
  const el = tq('import-error');
  if (!error) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.textContent = `导入失败：${error.code}（${error.message}）`;
  el.hidden = false;
}

function renderImportReport() {
  const report = state.importReport;
  const box = tq('import-report');
  if (!report) {
    box.hidden = true;
    return;
  }
  const set = (id, value) => {
    tq(id).textContent = String(value);
  };
  set('import-received', report.received);
  set('import-added', report.added);
  set('import-updated', report.updated);
  set('import-unchanged', report.unchanged);
  set('import-deleted', report.deleted);
  set('import-conflicts', report.conflicts.length);
  const list = tq('conflict-list');
  list.innerHTML = report.conflicts
    .map((conflict) => {
      const reasonText = conflict.reason === 'tie' ? '同版本冲突，保留本地' : '旧版本，保留本地';
      return (
        `<li data-testid="conflict-item-${escapeHtml(conflict.id)}" data-reason="${escapeHtml(conflict.reason)}">` +
        `${escapeHtml(conflict.id)}<span class="reason">${reasonText}</span></li>`
      );
    })
    .join('');
  tq('conflict-none').hidden = report.conflicts.length !== 0;
  box.hidden = false;
}

async function handleImportFile(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  if (!file) return;
  tq('import-filename').textContent = file.name;
  let text = '';
  try {
    text = await file.text();
  } catch {
    text = '';
  }
  input.value = '';
  const result = await window.eaves.importBundle(text);
  if (!result || !result.ok) {
    state.importReport = null;
    renderImportReport();
    renderImportError(result && result.error ? result.error : { code: 'E_UNKNOWN', message: '导入失败' });
    return;
  }
  state.records = result.records;
  state.importReport = result.report;
  if (state.selectedId && !state.records.some((r) => r.id === state.selectedId)) state.selectedId = null;
  renderAll();
  renderImportError(null);
  renderImportReport();
}

/* ── 弹层开合 ───────────────────────────────────────── */

function openShortcuts() {
  openOverlay('shortcuts-dialog', tq('shortcuts-close'));
}

function openAbout() {
  openOverlay('about-dialog', tq('about-close'));
}

/* ── 初始化 ─────────────────────────────────────────── */

function populateSelects() {
  tq('site-select').innerHTML =
    '<option value="all">全部建筑</option>' +
    state.catalog.sites.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('');
  tq('input-checkpoint').innerHTML = state.catalog.checkpoints
    .map((cp) => `<option value="${escapeHtml(cp.id)}">${escapeHtml(cpLabel(cp.id))}</option>`)
    .join('');
}

function bindEvents() {
  tq('search-input').addEventListener('input', (event) => {
    state.filters.q = event.target.value;
    renderAll();
  });
  tq('site-select').addEventListener('change', (event) => {
    state.filters.site = event.target.value;
    renderAll();
  });
  tq('condition-select').addEventListener('change', (event) => {
    state.filters.condition = event.target.value;
    renderAll();
  });
  tq('status-select').addEventListener('change', (event) => {
    state.filters.status = event.target.value;
    renderAll();
  });
  tq('record-list').addEventListener('click', (event) => {
    const row = event.target.closest('[data-record-id]');
    if (row) selectRecord(row.getAttribute('data-record-id'));
  });

  tq('new-btn').addEventListener('click', () => openRecordDialog(null));
  tq('theme-toggle').addEventListener('click', async () => {
    const next = state.theme === 'system' ? 'light' : state.theme === 'light' ? 'dark' : 'system';
    const result = await window.eaves.setTheme(next);
    if (result && result.ok) applyTheme(result.theme, result.resolved);
  });
  tq('shortcuts-btn').addEventListener('click', openShortcuts);
  tq('import-btn').addEventListener('click', openImport);
  tq('export-btn').addEventListener('click', doExport);

  tq('back-btn').addEventListener('click', closeDetail);
  tq('edit-btn').addEventListener('click', () => {
    const record = state.records.find((r) => r.id === state.selectedId);
    if (record && record.status === 'draft') openRecordDialog(record);
  });
  tq('submit-btn').addEventListener('click', () => transitionSelected('submit'));
  tq('archive-btn').addEventListener('click', () => transitionSelected('archive'));
  tq('delete-btn').addEventListener('click', deleteSelected);

  tq('dialog-cancel').addEventListener('click', () => closeOverlay(true));
  $('#record-form').addEventListener('submit', (event) => {
    event.preventDefault();
    saveRecord();
  });

  tq('import-pick').addEventListener('click', () => tq('import-input').click());
  tq('import-input').addEventListener('change', handleImportFile);
  tq('import-close').addEventListener('click', () => closeOverlay(true));
  tq('shortcuts-close').addEventListener('click', () => closeOverlay(true));
  tq('about-close').addEventListener('click', () => closeOverlay(true));

  for (const name of OVERLAY_IDS) wireOverlay(name);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !state.overlay) {
      if (state.selectedId && state.layout !== 'wide') {
        event.preventDefault();
        closeDetail();
      }
    }
  });

  window.addEventListener('resize', updateLayout);

  window.eaves.onAction((payload) => {
    if (!payload || !payload.action) return;
    switch (payload.action) {
      case 'new':
        openRecordDialog(null);
        break;
      case 'import':
        openImport();
        break;
      case 'export':
        doExport();
        break;
      case 'search': {
        const input = tq('search-input');
        input.focus();
        if (typeof input.select === 'function') input.select();
        break;
      }
      case 'shortcuts':
        openShortcuts();
        break;
      case 'about':
        openAbout();
        break;
      case 'theme':
        applyTheme(payload.theme, payload.resolved);
        break;
      case 'open-record':
        openRecordById(payload.id);
        break;
      default:
        break;
    }
  });
}

async function init() {
  const data = await window.eaves.load();
  state.catalog = data.catalog;
  state.records = data.records;
  state.app = data.app || state.app;
  state.deviceId = data.deviceId || '';
  state.platform = data.platform || state.platform;
  document.documentElement.dataset.platform = state.platform.os;
  applyShortcutLabels(state.platform);
  applyTheme(data.theme || 'system', data.resolvedTheme || 'light');
  updateLayout();
  populateSelects();
  bindEvents();
  renderAll();
  if (data.pendingRecordId) openRecordById(data.pendingRecordId);
}

init().catch((error) => {
  document.body.innerHTML = `<pre style="padding:24px;color:#8e2a1e">${escapeHtml(String(error && error.stack ? error.stack : error))}</pre>`;
});
