// 檐下 v1 — 渲染进程（原生 JS，无框架）
'use strict';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const CONDITION_LABEL = { good: '完好', watch: '关注', defect: '隐患' };
const STATUS_LABEL = { draft: '草稿', submitted: '已提交', archived: '已归档' };

const state = {
  catalog: null,
  records: [],
  selectedId: null,
  editingId: null,
  overlay: null,
  lastFocus: null,
  filters: { site: 'all', condition: 'all', status: 'all', q: '' },
  toastTimer: null,
};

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

function formatLocal(date) {
  const t = new Date(date.getTime() + 8 * 3600 * 1000);
  return (
    `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())} ` +
    `${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}`
  );
}

function siteOfRecord(record) {
  const cp = state.catalog.checkpoints.find((c) => c.id === record.cpId);
  if (!cp) return null;
  return state.catalog.sites.find((s) => s.id === cp.siteId) || null;
}

function cpOfRecord(record) {
  return state.catalog.checkpoints.find((c) => c.id === record.cpId) || null;
}

function cpLabel(cpId) {
  const cp = state.catalog.checkpoints.find((c) => c.id === cpId);
  if (!cp) return cpId;
  const site = state.catalog.sites.find((s) => s.id === cp.siteId);
  return `${site ? site.name : cp.siteId} · ${cp.name}`;
}

function nextId() {
  let max = 0;
  for (const r of state.records) {
    const m = /^R-2026-(\d+)$/.exec(r.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `R-2026-${String(max + 1).padStart(3, '0')}`;
}

function visibleRecords() {
  const { site, condition, status, q } = state.filters;
  const needle = q.trim().toLowerCase();
  return state.records
    .filter((r) => {
      if (site !== 'all' && (cpOfRecord(r) || {}).siteId !== site) return false;
      if (condition !== 'all' && r.condition !== condition) return false;
      if (status !== 'all' && r.status !== status) return false;
      if (needle) {
        const cp = cpOfRecord(r);
        const st = siteOfRecord(r);
        const hay = [r.id, r.inspector, r.note, cp ? cp.name : '', st ? st.name : ''].join('\n').toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.inspectedAt !== b.inspectedAt) return a.inspectedAt < b.inspectedAt ? 1 : -1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
}

/* ── 渲染 ───────────────────────────────────────────── */

function renderList() {
  const list = visibleRecords();
  const current = state.selectedId;
  if (current && !list.some((r) => r.id === current)) state.selectedId = null;

  const rows = list.map((r) => {
    const cp = cpOfRecord(r);
    const site = siteOfRecord(r);
    const selected = r.id === state.selectedId;
    return (
      `<button type="button" class="record-row" role="listitem" data-testid="record-row-${escapeHtml(r.id)}" data-record-id="${escapeHtml(r.id)}"${selected ? ' aria-current="true"' : ''}>` +
      `<span class="row-main">` +
      `<span class="row-top">` +
      `<span class="row-site">${escapeHtml(site ? site.name : '未知建筑')}</span>` +
      `<span class="row-cp">${escapeHtml(cp ? cp.name : r.cpId)}</span>` +
      `<span class="row-meta">${escapeHtml(r.inspector)} · ${escapeHtml(r.inspectedAt)}</span>` +
      `</span>` +
      `<span class="row-note">${escapeHtml(r.note || '（无备注）')}</span>` +
      `</span>` +
      `<span class="row-badges">` +
      `<span class="badge badge-${escapeHtml(r.condition)}">${CONDITION_LABEL[r.condition] || r.condition}</span>` +
      `<span class="badge badge-status-${escapeHtml(r.status)}">${STATUS_LABEL[r.status] || r.status}</span>` +
      `</span>` +
      `</button>`
    );
  });

  $('[data-testid="record-list"]').innerHTML = rows.join('');
  $('[data-testid="result-count"]').textContent = String(list.length);
  $('[data-testid="list-empty"]').hidden = list.length !== 0;
}

function renderStats() {
  const all = state.records;
  const set = (testid, value) => {
    $(`[data-testid="${testid}"]`).textContent = String(value);
  };
  set('stat-total', all.length);
  set('stat-defect', all.filter((r) => r.condition === 'defect').length);
  set('stat-draft', all.filter((r) => r.status === 'draft').length);
  set('stat-submitted', all.filter((r) => r.status === 'submitted').length);
}

function renderDetail() {
  const panel = $('[data-testid="detail-panel"]');
  const record = state.records.find((r) => r.id === state.selectedId);
  if (!record) {
    panel.hidden = true;
    return;
  }
  const cp = cpOfRecord(record);
  const site = siteOfRecord(record);
  const set = (testid, text) => {
    $(`[data-testid="${testid}"]`).textContent = text;
  };
  set('detail-id', record.id);
  set('detail-checkpoint', cpLabel(record.cpId));
  set('detail-site', site ? site.name : '未知建筑');
  set('detail-inspector', record.inspector);
  set('detail-time', record.inspectedAt);
  set('detail-condition', CONDITION_LABEL[record.condition] || record.condition);
  set('detail-severity', String(record.severity));
  set('detail-note', record.note || '—');
  set('detail-status', STATUS_LABEL[record.status] || record.status);
  const statusEl = $('[data-testid="detail-status"]');
  statusEl.className = `badge badge-status-${record.status}`;

  $('[data-testid="edit-btn"]').disabled = record.status !== 'draft';
  $('[data-testid="delete-btn"]').disabled = record.status !== 'draft';
  $('[data-testid="submit-btn"]').disabled = record.status !== 'draft';
  $('[data-testid="archive-btn"]').disabled = record.status !== 'submitted';
  panel.hidden = false;
}

function renderAll() {
  renderStats();
  renderList();
  renderDetail();
}

/* ── 提示与弹层 ─────────────────────────────────────── */

function showToast(text, isError) {
  const el = $('[data-testid="toast"]');
  el.textContent = text;
  el.classList.toggle('toast-error', Boolean(isError));
  el.hidden = false;
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 3800);
}

function showOverlay(name) {
  state.overlay = name;
  for (const id of ['record-dialog', 'about-dialog']) {
    $(`[data-testid="${id}"]`).hidden = id !== name;
  }
}

function closeOverlay(focusBack) {
  if (!state.overlay) return;
  const overlay = state.overlay;
  state.overlay = null;
  if (overlay === 'record-dialog') $('[data-testid="record-dialog"]').hidden = true;
  if (overlay === 'about-dialog') $('[data-testid="about-dialog"]').hidden = true;
  if (focusBack && state.lastFocus && document.contains(state.lastFocus) && typeof state.lastFocus.focus === 'function') {
    state.lastFocus.focus();
  }
}

/* ── 记录表单 ───────────────────────────────────────── */

function setFormError(message) {
  const el = $('[data-testid="form-error"]');
  if (!message) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.textContent = message;
  el.hidden = false;
}

function openRecordDialog(record) {
  state.lastFocus = document.activeElement;
  state.editingId = record ? record.id : null;
  $('#dialog-title').textContent = record ? '编辑巡检' : '新建巡检';
  $('[data-testid="input-inspector"]').value = record ? record.inspector : '';
  $('[data-testid="input-checkpoint"]').value = record ? record.cpId : 'CP-01';
  $('[data-testid="input-time"]').value = record ? record.inspectedAt : formatLocal(new Date());
  $('[data-testid="input-condition"]').value = record ? record.condition : 'good';
  $('[data-testid="input-severity"]').value = record ? String(record.severity) : '0';
  $('[data-testid="input-note"]').value = record ? record.note : '';
  setFormError('');
  showOverlay('record-dialog');
  $('[data-testid="input-inspector"]').focus();
}

function readForm() {
  return {
    inspector: $('[data-testid="input-inspector"]').value.trim(),
    cpId: $('[data-testid="input-checkpoint"]').value,
    inspectedAt: $('[data-testid="input-time"]').value.trim(),
    condition: $('[data-testid="input-condition"]').value,
    severity: Number($('[data-testid="input-severity"]').value),
    note: $('[data-testid="input-note"]').value,
  };
}

function validateForm(values) {
  if (!values.inspector || values.inspector.length > 20) return '请填写巡检人（1–20 个字）';
  if (!state.catalog.checkpoints.some((c) => c.id === values.cpId)) return '请选择有效的巡检点';
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(values.inspectedAt)) return '巡检时间格式应为 YYYY-MM-DD HH:mm';
  if (!CONDITION_LABEL[values.condition]) return '请选择有效的状况';
  if (!Number.isInteger(values.severity) || values.severity < 0 || values.severity > 4) return '严重度需为 0–4 的整数';
  if (values.condition === 'defect' && values.severity < 1) return '隐患记录的严重度需为 1–4';
  if (values.condition !== 'defect' && values.severity !== 0) return '非隐患记录的严重度必须为 0';
  if (values.note.length > 200) return '备注不能超过 200 个字';
  return '';
}

async function persist() {
  try {
    await window.eaves.save(state.records.map((r) => ({ ...r })));
    return true;
  } catch (error) {
    showToast(`保存失败：${error && error.message ? error.message : '未知错误'}`, true);
    return false;
  }
}

async function saveRecord() {
  const values = readForm();
  const error = validateForm(values);
  if (error) {
    setFormError(error);
    return;
  }
  if (state.editingId) {
    const record = state.records.find((r) => r.id === state.editingId);
    if (!record) {
      setFormError('记录已不存在');
      return;
    }
    if (record.status !== 'draft') {
      setFormError('仅草稿状态的记录可以编辑');
      return;
    }
    record.inspector = values.inspector;
    record.cpId = values.cpId;
    record.inspectedAt = values.inspectedAt;
    record.condition = values.condition;
    record.severity = values.severity;
    record.note = values.note;
    record.updatedAt = formatLocal(new Date());
    if (!(await persist())) return;
    closeOverlay(true);
    state.selectedId = record.id;
    renderAll();
    showToast('已保存修改');
    return;
  }
  const record = {
    id: nextId(),
    cpId: values.cpId,
    inspector: values.inspector,
    inspectedAt: values.inspectedAt,
    condition: values.condition,
    severity: values.severity,
    note: values.note,
    status: 'draft',
    updatedAt: formatLocal(new Date()),
  };
  state.records.push(record);
  if (!(await persist())) {
    state.records.pop();
    return;
  }
  closeOverlay(true);
  state.selectedId = record.id;
  renderAll();
  showToast('已保存新巡检');
}

/* ── 动作 ───────────────────────────────────────────── */

async function submitSelected() {
  const record = state.records.find((r) => r.id === state.selectedId);
  if (!record || record.status !== 'draft') return;
  if (record.condition === 'defect' && record.note.trim().length < 8) {
    showToast('提交失败：隐患记录备注至少 8 个字', true);
    return;
  }
  record.status = 'submitted';
  record.updatedAt = formatLocal(new Date());
  if (!(await persist())) return;
  renderAll();
  showToast('已提交记录');
}

async function archiveSelected() {
  const record = state.records.find((r) => r.id === state.selectedId);
  if (!record || record.status !== 'submitted') return;
  record.status = 'archived';
  record.updatedAt = formatLocal(new Date());
  if (!(await persist())) return;
  renderAll();
  showToast('已归档记录');
}

async function deleteSelected() {
  const record = state.records.find((r) => r.id === state.selectedId);
  if (!record || record.status !== 'draft') return;
  const before = state.records;
  state.records = state.records.filter((r) => r.id !== record.id);
  if (!(await persist())) {
    state.records = before;
    return;
  }
  state.selectedId = null;
  renderAll();
  showToast('已删除记录');
}

function openAbout() {
  state.lastFocus = document.activeElement;
  showOverlay('about-dialog');
  $('[data-testid="about-close"]').focus();
}

/* ── 初始化 ─────────────────────────────────────────── */

function populateSelects() {
  const siteSelect = $('[data-testid="site-select"]');
  siteSelect.innerHTML =
    '<option value="all">全部建筑</option>' +
    state.catalog.sites.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join('');
  const cpSelect = $('[data-testid="input-checkpoint"]');
  cpSelect.innerHTML = state.catalog.checkpoints
    .map((cp) => `<option value="${escapeHtml(cp.id)}">${escapeHtml(cpLabel(cp.id))}</option>`)
    .join('');
}

function bindEvents() {
  $('[data-testid="search-input"]').addEventListener('input', (event) => {
    state.filters.q = event.target.value;
    renderAll();
  });
  $('[data-testid="site-select"]').addEventListener('change', (event) => {
    state.filters.site = event.target.value;
    renderAll();
  });
  $('[data-testid="condition-select"]').addEventListener('change', (event) => {
    state.filters.condition = event.target.value;
    renderAll();
  });
  $('[data-testid="status-select"]').addEventListener('change', (event) => {
    state.filters.status = event.target.value;
    renderAll();
  });
  $('[data-testid="record-list"]').addEventListener('click', (event) => {
    const row = event.target.closest('[data-record-id]');
    if (!row) return;
    state.selectedId = row.getAttribute('data-record-id');
    renderAll();
  });
  $('[data-testid="new-btn"]').addEventListener('click', () => openRecordDialog(null));
  $('[data-testid="edit-btn"]').addEventListener('click', () => {
    const record = state.records.find((r) => r.id === state.selectedId);
    if (record && record.status === 'draft') openRecordDialog(record);
  });
  $('[data-testid="submit-btn"]').addEventListener('click', submitSelected);
  $('[data-testid="archive-btn"]').addEventListener('click', archiveSelected);
  $('[data-testid="delete-btn"]').addEventListener('click', deleteSelected);
  $('[data-testid="dialog-cancel"]').addEventListener('click', () => closeOverlay(true));
  $('[data-testid="about-close"]').addEventListener('click', () => closeOverlay(true));
  $('#record-form').addEventListener('submit', (event) => {
    event.preventDefault();
    saveRecord();
  });
  $('[data-testid="record-dialog"]').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) closeOverlay(true);
  });
  $('[data-testid="about-dialog"]').addEventListener('click', (event) => {
    if (event.target === event.currentTarget) closeOverlay(true);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.overlay) {
      event.preventDefault();
      closeOverlay(true);
    }
  });
  window.eaves.onAction((payload) => {
    if (!payload || !payload.action) return;
    if (payload.action === 'new') openRecordDialog(null);
    if (payload.action === 'about') openAbout();
  });
}

async function init() {
  const data = await window.eaves.load();
  state.catalog = data.catalog;
  state.records = data.records;
  populateSelects();
  bindEvents();
  renderAll();
}

init().catch((error) => {
  document.body.innerHTML = `<pre style="padding:24px;color:#8e2a1e">${escapeHtml(String(error && error.stack ? error.stack : error))}</pre>`;
});
