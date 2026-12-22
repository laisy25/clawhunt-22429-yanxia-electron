// 檐下 v2 · 独立替代实现（alternate）渲染层：DOM API 构建 + 独立状态/焦点/弹层管理。
'use strict';

const T = (id) => document.querySelector(`[data-testid="${id}"]`);
const OVERLAYS = ['record-dialog', 'import-panel', 'shortcuts-dialog', 'about-dialog'];
const FALLBACKS = { 'record-dialog': 'new-btn', 'import-panel': 'import-btn', 'shortcuts-dialog': 'shortcuts-btn', 'about-dialog': 'new-btn' };
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const COND = { good: '完好', watch: '关注', defect: '隐患' };
const STAT = { draft: '草稿', submitted: '已提交', archived: '已归档' };
const THEME_CN = { system: '跟随系统', light: '浅色', dark: '深色' };

const view = {
  catalog: null,
  records: [],
  platform: { os: 'win32', isMac: false, isWin: true, isLinux: false, shortcuts: {} },
  app: { name: '檐下', version: '2.0.0' },
  deviceId: '',
  theme: 'system',
  resolved: 'light',
  layout: 'wide',
  selectedId: null,
  editingId: null,
  overlay: null,
  opener: null,
  filters: { site: 'all', condition: 'all', status: 'all', q: '' },
  report: null,
  toastTimer: null,
};

/* ── 小工具 ─────────────────────────────────────────── */
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'on') for (const [evt, fn] of Object.entries(value)) node.addEventListener(evt, fn);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const kid of children.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

const pad2 = (n) => String(n).padStart(2, '0');
function localText(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}
const nowLocal = () => localText(new Date().toISOString());

const cpOf = (rec) => view.catalog.checkpoints.find((c) => c.id === rec.checkpointId) || null;
const siteOf = (rec) => {
  const cp = cpOf(rec);
  return cp ? view.catalog.sites.find((s) => s.id === cp.siteId) || null : null;
};
function cpText(cpId) {
  const cp = view.catalog.checkpoints.find((c) => c.id === cpId);
  if (!cp) return cpId;
  const site = view.catalog.sites.find((s) => s.id === cp.siteId);
  return `${site ? site.name : cp.siteId} · ${cp.name}`;
}

function filtered() {
  const { site, condition, status, q } = view.filters;
  const needle = q.trim().toLowerCase();
  return view.records
    .filter((rec) => {
      if (site !== 'all' && (cpOf(rec) || {}).siteId !== site) return false;
      if (condition !== 'all' && rec.condition !== condition) return false;
      if (status !== 'all' && rec.status !== status) return false;
      if (needle) {
        const cp = cpOf(rec);
        const st = siteOf(rec);
        const hay = [rec.id, rec.inspector, rec.note, cp ? cp.name : '', st ? st.name : ''].join('\n').toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.inspectedAt !== b.inspectedAt) return a.inspectedAt < b.inspectedAt ? 1 : -1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
}

/* ── 布局 / 主题 ────────────────────────────────────── */
function syncLayout() {
  const w = window.innerWidth;
  const layout = w >= 1180 ? 'wide' : w >= 821 ? 'medium' : 'compact';
  view.layout = layout;
  document.documentElement.dataset.layout = layout;
  T('app-shell').classList.toggle('showing-detail', Boolean(view.selectedId));
}

function paintTheme(theme, resolved) {
  view.theme = theme;
  view.resolved = resolved;
  document.documentElement.dataset.theme = resolved;
  const label = THEME_CN[theme] || theme;
  T('theme-toggle').title = `外观：${label}`;
  T('theme-toggle').setAttribute('aria-label', `切换外观（当前：${label}）`);
}

function paintShortcuts() {
  const labels = view.platform.shortcuts || {};
  const set = (id, text) => {
    const node = T(id);
    if (node) node.textContent = text;
  };
  set('shortcut-new', labels.new || 'Ctrl+N');
  set('shortcut-search', labels.search || 'Ctrl+F');
  set('shortcut-import', labels.import || 'Ctrl+I');
  set('shortcut-export', labels.export || 'Ctrl+E');
  set('shortcut-help', labels.help || 'Ctrl+/');
  set('shortcut-esc', 'Esc');
  T('about-version').textContent = view.app.version || '2.0.0';
  T('about-platform').textContent = view.platform.isMac ? 'macOS' : view.platform.isWin ? 'Windows' : 'Linux';
}

/* ── 列表 / 详情 ────────────────────────────────────── */
function renderList() {
  const rows = filtered();
  if (view.selectedId && !rows.some((r) => r.id === view.selectedId)) view.selectedId = null;
  const host = T('record-list');
  host.replaceChildren();
  for (const rec of rows) {
    const cp = cpOf(rec);
    const site = siteOf(rec);
    const selected = rec.id === view.selectedId;
    const row = h(
      'button',
      {
        type: 'button',
        class: 'row',
        role: 'listitem',
        'data-testid': `record-row-${rec.id}`,
        dataset: { recordId: rec.id },
        'aria-current': selected ? 'true' : null,
      },
      h(
        'span',
        { class: 'row-body' },
        h(
          'span',
          { class: 'row-title' },
          h('span', { class: 'row-site', text: site ? site.name : '未知建筑' }),
          h('span', { class: 'row-cp', text: cp ? cp.name : rec.checkpointId }),
          h('span', { class: 'row-insp', text: `${rec.inspector} · ${localText(rec.inspectedAt)}` }),
        ),
        h('span', { class: 'row-note', text: rec.note || '（无备注）' }),
      ),
      h(
        'span',
        { class: 'row-tags' },
        h('span', { class: `pill p-${rec.condition}`, text: COND[rec.condition] || rec.condition }),
        h('span', { class: `pill p-${rec.status}`, text: STAT[rec.status] || rec.status }),
      ),
    );
    row.addEventListener('click', () => selectRecord(rec.id));
    host.append(row);
  }
  T('result-count').textContent = String(rows.length);
  T('list-empty').hidden = rows.length !== 0;
}

function renderFigures() {
  const all = view.records;
  T('stat-total').textContent = String(all.length);
  T('stat-defect').textContent = String(all.filter((r) => r.condition === 'defect').length);
  T('stat-draft').textContent = String(all.filter((r) => r.status === 'draft').length);
  T('stat-submitted').textContent = String(all.filter((r) => r.status === 'submitted').length);
}

function renderDetail() {
  const panel = T('detail-panel');
  const rec = view.records.find((r) => r.id === view.selectedId);
  if (!rec) {
    panel.hidden = true;
    syncLayout();
    return;
  }
  const put = (id, text) => {
    T(id).textContent = text;
  };
  put('detail-id', rec.id);
  put('detail-checkpoint', cpText(rec.checkpointId));
  put('detail-site', (siteOf(rec) || {}).name || '未知建筑');
  put('detail-inspector', rec.inspector);
  put('detail-time', localText(rec.inspectedAt));
  put('detail-condition', COND[rec.condition] || rec.condition);
  put('detail-severity', String(rec.severity));
  put('detail-note', rec.note || '—');
  put('detail-status', STAT[rec.status] || rec.status);
  T('detail-status').className = `pill p-${rec.status}`;
  T('edit-btn').disabled = rec.status !== 'draft';
  T('delete-btn').disabled = rec.status !== 'draft';
  T('submit-btn').disabled = rec.status !== 'draft';
  T('archive-btn').disabled = rec.status !== 'submitted';
  panel.hidden = false;
  syncLayout();
}

function renderAll() {
  renderFigures();
  renderList();
  renderDetail();
  syncLayout();
}

/* ── 提示 / 弹层 / 焦点陷阱 ─────────────────────────── */
function toast(message, isError) {
  const node = T('toast');
  node.textContent = message;
  node.classList.toggle('err', Boolean(isError));
  node.hidden = false;
  if (view.toastTimer) clearTimeout(view.toastTimer);
  view.toastTimer = setTimeout(() => {
    node.hidden = true;
  }, 4200);
}

function focusableIn(root) {
  return [...root.querySelectorAll(FOCUSABLE)].filter((node) => node.getClientRects().length > 0);
}

function raise(name, target) {
  view.opener = document.activeElement;
  view.overlay = name;
  for (const id of OVERLAYS) T(id).hidden = id !== name;
  const root = T(name);
  const node = target || root.querySelector(FOCUSABLE) || root;
  if (node && typeof node.focus === 'function') node.focus();
}

function drop(focusBack = true) {
  const name = view.overlay;
  if (!name) return;
  view.overlay = null;
  T(name).hidden = true;
  if (focusBack === false) return;
  const opener = view.opener;
  const fallback = T(FALLBACKS[name] || 'new-btn');
  if (opener && opener !== document.body && document.contains(opener) && typeof opener.focus === 'function' && !opener.disabled) opener.focus();
  else if (fallback) fallback.focus();
}

function armOverlay(name) {
  const root = T(name);
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      drop(true);
      return;
    }
    if (event.key !== 'Tab') return;
    const items = focusableIn(root);
    if (!items.length) {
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
    if (event.target === root) drop(true);
  });
}

/* ── 选择 / 返回 / 深链 ─────────────────────────────── */
function selectRecord(id) {
  view.selectedId = id;
  renderAll();
}

function closeDetail() {
  const previous = view.selectedId;
  view.selectedId = null;
  renderAll();
  if (previous) {
    const row = document.querySelector(`[data-testid="record-row-${previous}"]`);
    if (row) row.focus();
  }
}

function openRecord(id) {
  const rec = view.records.find((r) => r.id === id && !r.deleted);
  if (!rec) {
    toast(`未找到记录 ${id}`, true);
    return false;
  }
  if (view.overlay) drop(false);
  view.selectedId = id;
  renderAll();
  return true;
}

/* ── 表单 ───────────────────────────────────────────── */
function formError(message) {
  const node = T('form-error');
  node.textContent = message || '';
  node.hidden = !message;
}

function openEditor(rec) {
  view.editingId = rec ? rec.id : null;
  document.getElementById('dlg-title').textContent = rec ? '编辑巡检' : '新建巡检';
  T('input-inspector').value = rec ? rec.inspector : '';
  T('input-checkpoint').value = rec ? rec.checkpointId : 'CP-01';
  T('input-time').value = rec ? localText(rec.inspectedAt) : nowLocal();
  T('input-condition').value = rec ? rec.condition : 'good';
  T('input-severity').value = rec ? String(rec.severity) : '0';
  T('input-note').value = rec ? rec.note : '';
  formError('');
  raise('record-dialog', T('input-inspector'));
}

function readForm() {
  return {
    inspector: T('input-inspector').value.trim(),
    checkpointId: T('input-checkpoint').value,
    inspectedAt: T('input-time').value.trim(),
    condition: T('input-condition').value,
    severity: Number(T('input-severity').value),
    note: T('input-note').value,
  };
}

async function submitForm() {
  const editing = view.editingId;
  const input = readForm();
  const res = editing ? await window.eavesApi.update(editing, input) : await window.eavesApi.create(input);
  if (!res || !res.ok) {
    formError(res && res.error ? res.error.message : '保存失败');
    return;
  }
  view.records = res.records;
  drop(true);
  view.selectedId = res.record.id;
  renderAll();
  toast(editing ? '已保存修改' : '已保存新巡检');
}

async function act(kind) {
  if (!view.selectedId) return;
  if (kind === 'delete') {
    const res = await window.eavesApi.remove(view.selectedId);
    if (!res || !res.ok) {
      toast(res && res.error ? res.error.message : '删除失败', true);
      return;
    }
    view.records = res.records;
    view.selectedId = null;
    renderAll();
    toast('已删除记录');
    return;
  }
  const res = await window.eavesApi.move(view.selectedId, kind);
  if (!res || !res.ok) {
    toast(res && res.error ? res.error.message : '操作失败', true);
    return;
  }
  view.records = res.records;
  renderAll();
  toast(kind === 'submit' ? '已提交记录' : '已归档记录');
}

/* ── 导出 / 导入 ────────────────────────────────────── */
async function exportNow() {
  const res = await window.eavesApi.exportArchive();
  if (!res || !res.ok) {
    toast(`导出失败：${res && res.error ? res.error.message : '未知错误'}`, true);
    return;
  }
  toast(`已导出 ${res.count} 条记录`);
}

function paintImportError(err) {
  const node = T('import-error');
  if (!err) {
    node.hidden = true;
    node.textContent = '';
    return;
  }
  node.textContent = `导入失败：${err.code}（${err.message}）`;
  node.hidden = false;
}

function paintReport() {
  const box = T('import-report');
  const report = view.report;
  if (!report) {
    box.hidden = true;
    return;
  }
  T('import-received').textContent = String(report.received);
  T('import-added').textContent = String(report.added);
  T('import-updated').textContent = String(report.updated);
  T('import-unchanged').textContent = String(report.unchanged);
  T('import-deleted').textContent = String(report.deleted);
  T('import-conflicts').textContent = String(report.conflicts.length);
  const list = T('conflict-list');
  list.replaceChildren();
  for (const conflict of report.conflicts) {
    list.append(
      h(
        'li',
        { 'data-testid': `conflict-item-${conflict.id}`, 'data-reason': conflict.reason },
        conflict.id,
        h('span', { class: 'why', text: conflict.reason === 'tie' ? '同版本冲突，保留本地' : '旧版本，保留本地' }),
      ),
    );
  }
  T('conflict-none').hidden = report.conflicts.length !== 0;
  box.hidden = false;
}

function openImport() {
  view.report = null;
  T('import-filename').textContent = '尚未选择文件';
  T('import-input').value = '';
  paintImportError(null);
  paintReport();
  raise('import-panel', T('import-pick'));
}

async function onPickFile(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  if (!file) return;
  T('import-filename').textContent = file.name;
  let text = '';
  try {
    text = await file.text();
  } catch {
    text = '';
  }
  input.value = '';
  const res = await window.eavesApi.importArchive(text);
  if (!res || !res.ok) {
    view.report = null;
    paintReport();
    paintImportError(res && res.error ? res.error : { code: 'E_UNKNOWN', message: '导入失败' });
    return;
  }
  view.records = res.records;
  view.report = res.report;
  if (view.selectedId && !view.records.some((r) => r.id === view.selectedId)) view.selectedId = null;
  renderAll();
  paintImportError(null);
  paintReport();
}

/* ── 事件绑定 ───────────────────────────────────────── */
function bind() {
  T('search-input').addEventListener('input', (event) => {
    view.filters.q = event.target.value;
    renderAll();
  });
  T('site-select').addEventListener('change', (event) => {
    view.filters.site = event.target.value;
    renderAll();
  });
  T('condition-select').addEventListener('change', (event) => {
    view.filters.condition = event.target.value;
    renderAll();
  });
  T('status-select').addEventListener('change', (event) => {
    view.filters.status = event.target.value;
    renderAll();
  });
  T('new-btn').addEventListener('click', () => openEditor(null));
  T('theme-toggle').addEventListener('click', async () => {
    const next = view.theme === 'system' ? 'light' : view.theme === 'light' ? 'dark' : 'system';
    const res = await window.eavesApi.theme(next);
    if (res && res.ok) paintTheme(res.theme, res.resolved);
  });
  T('shortcuts-btn').addEventListener('click', () => raise('shortcuts-dialog', T('shortcuts-close')));
  T('import-btn').addEventListener('click', openImport);
  T('export-btn').addEventListener('click', exportNow);
  T('back-btn').addEventListener('click', closeDetail);
  T('edit-btn').addEventListener('click', () => {
    const rec = view.records.find((r) => r.id === view.selectedId);
    if (rec && rec.status === 'draft') openEditor(rec);
  });
  T('submit-btn').addEventListener('click', () => act('submit'));
  T('archive-btn').addEventListener('click', () => act('archive'));
  T('delete-btn').addEventListener('click', () => act('delete'));
  T('dialog-cancel').addEventListener('click', () => drop(true));
  document.getElementById('record-form').addEventListener('submit', (event) => {
    event.preventDefault();
    submitForm();
  });
  T('import-pick').addEventListener('click', () => T('import-input').click());
  T('import-input').addEventListener('change', onPickFile);
  T('import-close').addEventListener('click', () => drop(true));
  T('shortcuts-close').addEventListener('click', () => drop(true));
  T('about-close').addEventListener('click', () => drop(true));
  for (const name of OVERLAYS) armOverlay(name);
  window.addEventListener('resize', syncLayout);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !view.overlay && view.selectedId && view.layout !== 'wide') {
      event.preventDefault();
      closeDetail();
    }
  });
  window.eavesApi.onEvent((payload) => {
    if (!payload || !payload.type) return;
    switch (payload.type) {
      case 'new': openEditor(null); break;
      case 'import': openImport(); break;
      case 'export': exportNow(); break;
      case 'search': {
        const input = T('search-input');
        input.focus();
        if (typeof input.select === 'function') input.select();
        break;
      }
      case 'shortcuts': raise('shortcuts-dialog', T('shortcuts-close')); break;
      case 'about': raise('about-dialog', T('about-close')); break;
      case 'theme': paintTheme(payload.theme, payload.resolved); break;
      case 'open-record': openRecord(payload.id); break;
      default: break;
    }
  });
}

function fillSelects() {
  const siteSel = T('site-select');
  siteSel.replaceChildren(h('option', { value: 'all', text: '全部建筑' }));
  for (const site of view.catalog.sites) siteSel.append(h('option', { value: site.id, text: site.name }));
  const cpSel = T('input-checkpoint');
  cpSel.replaceChildren();
  for (const cp of view.catalog.checkpoints) cpSel.append(h('option', { value: cp.id, text: cpText(cp.id) }));
}

async function start() {
  const boot = await window.eavesApi.boot();
  view.catalog = boot.catalog;
  view.records = boot.records;
  view.app = boot.app || view.app;
  view.deviceId = boot.deviceId || '';
  view.platform = boot.platform || view.platform;
  document.documentElement.dataset.platform = view.platform.os;
  paintShortcuts();
  paintTheme(boot.theme || 'system', boot.resolvedTheme || 'light');
  fillSelects();
  bind();
  syncLayout();
  renderAll();
  if (boot.pendingRecordId) openRecord(boot.pendingRecordId);
}

start().catch((error) => {
  document.body.textContent = `启动失败：${error && error.message ? error.message : error}`;
});
