// 时间约定：v2 存储/传输统一用 UTC ISO-8601（毫秒）；界面按东八区（Asia/Shanghai，无夏令时）显示。
'use strict';

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const TZ_OFFSET_MS = 8 * 3600 * 1000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function nowIso() {
  return new Date().toISOString();
}

// 'YYYY-MM-DD HH:mm'（东八区）→ UTC ISO；非法返回 null
function localToIso(text) {
  if (typeof text !== 'string') return null;
  const m = LOCAL_RE.exec(text.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const utc = Date.UTC(y, mo - 1, d, h, mi) - TZ_OFFSET_MS;
  const check = new Date(utc + TZ_OFFSET_MS);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return new Date(utc).toISOString();
}

// UTC ISO → 'YYYY-MM-DD HH:mm'（东八区）
function isoToLocal(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const t = new Date(ms + TZ_OFFSET_MS);
  return (
    `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())} ` +
    `${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}`
  );
}

function isIsoUtc(value) {
  if (typeof value !== 'string' || !ISO_RE.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString() === value;
}

module.exports = { localToIso, isoToLocal, isIsoUtc, nowIso, pad2 };
