// 应用菜单：结构、角色与快捷键按平台画像生成（见 TASK.md §2.1）。
'use strict';

function buildMenuTemplate({ profile, appName, theme, actions }) {
  const isMac = profile.isMac;

  const fileSubmenu = [
    { id: 'file-new', label: '新建巡检', accelerator: 'CmdOrCtrl+N', click: () => actions.menu('new') },
    { id: 'file-import', label: '导入档案…', accelerator: 'CmdOrCtrl+I', click: () => actions.menu('import') },
    { id: 'file-export', label: '导出档案', accelerator: 'CmdOrCtrl+E', click: () => actions.menu('export') },
    { type: 'separator' },
    isMac
      ? { id: 'file-close', label: '关闭窗口', role: 'close', accelerator: 'CmdOrCtrl+W' }
      : { id: 'file-quit', label: '退出', role: 'quit', accelerator: 'CmdOrCtrl+Q' },
  ];

  const editMenu = {
    label: '编辑',
    submenu: [
      { label: '撤销', role: 'undo' },
      { label: '重做', role: 'redo' },
      { type: 'separator' },
      { label: '剪切', role: 'cut' },
      { label: '复制', role: 'copy' },
      { label: '粘贴', role: 'paste' },
      { label: '全选', role: 'selectAll' },
    ],
  };

  const viewMenu = {
    label: '查看',
    submenu: [
      { id: 'view-search', label: '搜索', accelerator: 'CmdOrCtrl+F', click: () => actions.menu('search') },
      { type: 'separator' },
      {
        label: '外观',
        submenu: [
          { id: 'view-theme-system', label: '跟随系统', type: 'radio', checked: theme === 'system', click: () => actions.setTheme('system') },
          { id: 'view-theme-light', label: '浅色', type: 'radio', checked: theme === 'light', click: () => actions.setTheme('light') },
          { id: 'view-theme-dark', label: '深色', type: 'radio', checked: theme === 'dark', click: () => actions.setTheme('dark') },
        ],
      },
      { type: 'separator' },
      { label: '切换全屏', role: 'togglefullscreen' },
    ],
  };

  const windowSubmenu = [{ label: '最小化', role: 'minimize' }];
  if (isMac) windowSubmenu.push({ label: '缩放', role: 'zoom' }, { label: '前置全部窗口', role: 'front' });
  windowSubmenu.push({ type: 'separator' }, { label: '关闭窗口', role: 'close' });
  const windowMenu = { label: '窗口', submenu: windowSubmenu };

  const helpSubmenu = [
    { id: 'help-shortcuts', label: '快捷键与操作', accelerator: 'CmdOrCtrl+/', click: () => actions.menu('shortcuts') },
  ];
  if (!isMac) {
    helpSubmenu.push({ type: 'separator' }, { id: 'help-about', label: `关于${appName}`, click: () => actions.menu('about') });
  }
  const helpMenu = { label: '帮助', submenu: helpSubmenu };

  const template = [];
  if (isMac) {
    template.push({
      label: appName,
      submenu: [
        { label: `关于${appName}`, role: 'about' },
        { type: 'separator' },
        { label: '服务', role: 'services' },
        { type: 'separator' },
        { label: `隐藏${appName}`, role: 'hide' },
        { label: '隐藏其他', role: 'hideOthers' },
        { label: '全部显示', role: 'unhide' },
        { type: 'separator' },
        { label: `退出${appName}`, role: 'quit' },
      ],
    });
  }
  template.push({ label: '文件', submenu: fileSubmenu }, editMenu, viewMenu, windowMenu, helpMenu);
  return template;
}

module.exports = { buildMenuTemplate };
