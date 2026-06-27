function navigateHome({ appUrl, getMainWindow }) {
  const win = getMainWindow();

  if (!win || !appUrl) {
    return;
  }

  win.loadURL(`${appUrl}/`).catch((error) => {
    console.error('Failed to navigate to Firefly dashboard', error);
  });
}

function homeMenuItem(options) {
  return {
    label: 'Home',
    accelerator: 'Alt+Home',
    click: () => navigateHome(options)
  };
}

function buildApplicationMenuTemplate(options) {
  return [
    {
      label: 'File',
      submenu: [
        homeMenuItem(options),
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        homeMenuItem(options),
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'close' }
      ]
    },
    {
      label: 'Help',
      submenu: []
    }
  ];
}

function installApplicationMenu({ Menu, appUrl, getMainWindow }) {
  Menu.setApplicationMenu(Menu.buildFromTemplate(buildApplicationMenuTemplate({ appUrl, getMainWindow })));
}

module.exports = {
  buildApplicationMenuTemplate,
  installApplicationMenu,
  navigateHome
};
