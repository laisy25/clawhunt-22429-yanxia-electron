// 平台画像：所有与 macOS / Windows / Linux 相关的行为都从 profile 推导。
// EAVES_PLATFORM 仅用于在单一主机上验证三端行为（未设置/非法时回退 process.platform）。
'use strict';

const VALID = ['win32', 'darwin', 'linux'];

function resolveProfile(env) {
  const raw = String((env && env.EAVES_PLATFORM) || '').trim().toLowerCase();
  const os = VALID.includes(raw) ? raw : VALID.includes(process.platform) ? process.platform : 'linux';
  const isMac = os === 'darwin';
  return {
    os,
    isMac,
    isWin: os === 'win32',
    isLinux: os === 'linux',
    primaryModifier: isMac ? 'Meta' : 'Control',
    modifierLabel: isMac ? '⌘' : 'Ctrl+',
    shortcut: (key) => (isMac ? `⌘${key}` : `Ctrl+${key}`),
  };
}

module.exports = { resolveProfile, VALID };
