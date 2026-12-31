// ============================================================
// Electron Main Process — PMS Desktop Wrapper
// ============================================================
// This loads the Vite dev server in development or the built
// files in production. No changes needed when you update code.
// ============================================================

const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

const isDev = !app.isPackaged;

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'PMS — Production Management System',
    icon: path.join(__dirname, 'public', 'pms-icon-512.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
    // Sleek frameless design with custom title bar color
    backgroundColor: '#0f0f1a',
    autoHideMenuBar: true,
  });

  // Load the app
  if (isDev) {
    // Development: load from Vite dev server
    win.loadURL('http://localhost:5173');
    // Open DevTools in development
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    // Production: load built files
    win.loadFile(path.join(__dirname, 'dist', 'index.html'));
  }

  // Open external links in the default browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  return win;
}

// Build a simple app menu
function createMenu() {
  const template = [
    {
      label: 'PMS',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'resetZoom' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  createMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
