const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const StoreModule = require('electron-store');
const { Client } = require('minecraft-launcher-core');
const { Auth } = require('msmc');
const { autoUpdater } = require('electron-updater');

const Store = StoreModule.default || StoreModule;
const launcherConfig = require('../config/launcher.config.json');

const store = new Store({
  name: 'launcher-state',
  defaults: {
    user: {
      username: '',
      uuid: '',
      type: 'msa',
      auth: null
    },
    settings: {
      ramMb: launcherConfig.minecraft.minRamMb,
      closeOnLaunch: false,
      autoUpdate: true,
      discordRpc: false,
      javaPath: launcherConfig.minecraft.javaPath || ''
    },
    launcher: {
      lastNews: [],
      currentClientVersion: launcherConfig.fallbackManifest?.version || '1.0.0',
      lastPlayAt: null
    }
  }
});

let mainWindow;
let launcher = new Client();
let isLaunching = false;

function getDataDir() {
  return path.join(app.getPath('appData'), launcherConfig.minecraft.dataDirName);
}

function getInstanceDir() {
  return path.join(getDataDir(), 'instance');
}

function getAssetsDir() {
  return path.join(getDataDir(), 'assets');
}

function ensureDirectories() {
  fs.mkdirSync(getDataDir(), { recursive: true });
  fs.mkdirSync(getInstanceDir(), { recursive: true });
  fs.mkdirSync(getAssetsDir(), { recursive: true });
}

function sendToRenderer(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1180,
    minHeight: 760,
    backgroundColor: '#08111a',
    title: launcherConfig.branding.name,
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

async function safeFetchJson(url) {
  const response = await fetch(url, {
    headers: {
      'User-Agent': `${launcherConfig.branding.name}/${app.getVersion()}`
    }
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return response.json();
}

async function getNews() {
  if (launcherConfig.features.enableNewsRemote && launcherConfig.network.newsUrl) {
    try {
      const news = await safeFetchJson(launcherConfig.network.newsUrl);
      if (Array.isArray(news) && news.length) {
        store.set('launcher.lastNews', news);
        return news;
      }
    } catch {
      // fallback
    }
  }

  const cached = store.get('launcher.lastNews');
  return Array.isArray(cached) && cached.length ? cached : launcherConfig.fallbackNews;
}

async function getServerStatus() {
  const host = launcherConfig.network.serverStatusHost;
  if (!host) {
    return {
      online: false,
      host: 'À configurer',
      version: 'À configurer',
      players: { online: 0, max: 0 },
      motd: 'Adresse serveur manquante'
    };
  }

  try {
    const response = await fetch(`https://api.mcsrvstat.us/3/${encodeURIComponent(host)}`);
    const data = await response.json();

    return {
      online: Boolean(data.online),
      host,
      version: data.version || 'Inconnue',
      players: {
        online: data.players?.online || 0,
        max: data.players?.max || 0
      },
      motd: Array.isArray(data.motd?.clean) ? data.motd.clean.join(' ') : 'Statut détecté'
    };
  } catch {
    return {
      online: false,
      host,
      version: 'Indisponible',
      players: { online: 0, max: 0 },
      motd: 'Impossible de joindre le service de statut.'
    };
  }
}

function getManifestFallback() {
  return launcherConfig.fallbackManifest || { version: '1.0.0', files: [] };
}

async function getManifest() {
  if (launcherConfig.features.enableManifestRemote && launcherConfig.network.manifestUrl) {
    try {
      return await safeFetchJson(launcherConfig.network.manifestUrl);
    } catch {
      return getManifestFallback();
    }
  }
  return getManifestFallback();
}

async function syncClientFiles(sendProgress) {
  ensureDirectories();

  const manifest = await getManifest();
  const version = manifest.version || '1.0.0';
  store.set('launcher.currentClientVersion', version);

  const files = Array.isArray(manifest.files) ? manifest.files : [];
  if (!files.length) {
    sendProgress({ stage: 'sync', percent: 100, message: 'Aucun fichier distant à synchroniser.' });
    return { updated: false, version };
  }

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const percent = Math.round((index / files.length) * 100);

    sendProgress({
      stage: 'download',
      percent,
      message: `Téléchargement ${file.path}`
    });

    const destination = path.join(getInstanceDir(), file.path);
    fs.mkdirSync(path.dirname(destination), { recursive: true });

    let shouldDownload = true;

    if (fs.existsSync(destination) && file.size) {
      const stats = fs.statSync(destination);
      if (stats.size === file.size) {
        shouldDownload = false;
      }
    }

    if (!shouldDownload) continue;

    const response = await fetch(file.url);
    if (!response.ok) {
      throw new Error(`Impossible de télécharger ${file.path}`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(destination, buffer);
  }

  sendProgress({ stage: 'sync', percent: 100, message: 'Client synchronisé.' });
  return { updated: true, version };
}

function getJavaPath() {
  return store.get('settings.javaPath') || launcherConfig.minecraft.javaPath || undefined;
}

function buildLaunchOptions(user) {
  const settings = store.get('settings');

  if (!user?.auth) {
    throw new Error('Connexion premium requise avant le lancement.');
  }

  return {
    authorization: user.auth,
    root: getDataDir(),
    javaPath: getJavaPath(),
    version: {
      number: launcherConfig.minecraft.gameVersion,
      type: 'release'
    },
    memory: {
      max: `${Math.max(launcherConfig.minecraft.minRamMb, Number(settings.ramMb || 0))}M`,
      min: `${launcherConfig.minecraft.minRamMb}M`
    },
    overrides: {
      gameDirectory: getInstanceDir(),
      detached: false
    }
  };
}

function attachLauncherEvents(progress) {
  launcher.removeAllListeners();

  launcher.on('debug', (line) => {
    sendToRenderer('launcher:log', `[DEBUG] ${line}`);
  });

  launcher.on('data', (line) => {
    sendToRenderer('launcher:log', line);
  });

  launcher.on('progress', (event) => {
    const total = event.total || 100;
    const current = event.progress || 0;
    const percent = Math.max(0, Math.min(100, Math.round((current / total) * 100)));

    progress({
      stage: 'assets',
      percent,
      message: event.task || 'Téléchargement des ressources'
    });
  });
}

async function performPremiumLogin() {
  sendToRenderer('launcher:log', 'Ouverture de la connexion Microsoft...');

  const authManager = new Auth('select_account');
  const xboxManager = await authManager.launch('electron');
  const token = await xboxManager.getMinecraft();
  const auth = token.mclc();

  const user = {
    username: auth.name,
    uuid: auth.uuid,
    type: 'msa',
    auth
  };

  store.set('user', user);
  return user;
}

function initAutoUpdater() {
  if (!launcherConfig.features.enableLauncherAutoUpdate) return;

  autoUpdater.autoDownload = true;

  autoUpdater.on('checking-for-update', () => {
    sendToRenderer('updater:status', 'Vérification des mises à jour du launcher...');
  });

  autoUpdater.on('update-available', (info) => {
    sendToRenderer('updater:status', `Mise à jour trouvée : ${info.version}`);
  });

  autoUpdater.on('update-not-available', () => {
    sendToRenderer('updater:status', 'Aucune mise à jour du launcher disponible.');
  });

  autoUpdater.on('download-progress', (progress) => {
    sendToRenderer('updater:progress', progress.percent || 0);
  });

  autoUpdater.on('update-downloaded', () => {
    sendToRenderer('updater:status', 'Mise à jour téléchargée. Redémarrage...');
    setTimeout(() => autoUpdater.quitAndInstall(), 1500);
  });

  autoUpdater.on('error', (error) => {
    sendToRenderer('updater:status', `Erreur update launcher : ${error.message}`);
  });
}

async function launchGame() {
  if (isLaunching) {
    throw new Error('Le launcher est déjà en train de démarrer Minecraft.');
  }

  const user = store.get('user');
  if (!user?.auth || user?.type !== 'msa') {
    throw new Error('Connecte-toi avec un compte Microsoft premium avant de jouer.');
  }

  isLaunching = true;
  const progress = (payload) => sendToRenderer('launcher:progress', payload);

  try {
    progress({ stage: 'prepare', percent: 4, message: 'Préparation du client…' });
    await syncClientFiles(progress);

    progress({ stage: 'launch', percent: 82, message: 'Démarrage de Minecraft…' });

    attachLauncherEvents(progress);
    const options = buildLaunchOptions(user);

    await new Promise((resolve, reject) => {
      launcher.launch(options);

      launcher.once('close', (code) => {
        store.set('launcher.lastPlayAt', new Date().toISOString());
        progress({ stage: 'done', percent: 100, message: `Jeu fermé (code ${code ?? 0})` });
        resolve();
      });

      launcher.once('error', (error) => {
        reject(error);
      });
    });

    return { ok: true };
  } finally {
    isLaunching = false;
  }
}

ipcMain.handle('app:get-bootstrap', async () => ({
  config: launcherConfig,
  user: store.get('user'),
  settings: store.get('settings'),
  launcher: store.get('launcher'),
  platform: process.platform,
  systemRamMb: Math.round(os.totalmem() / 1024 / 1024),
  appVersion: app.getVersion(),
  javaPath: getJavaPath(),
  dataDir: getDataDir(),
  instanceDir: getInstanceDir()
}));

ipcMain.handle('app:get-news', async () => getNews());
ipcMain.handle('app:get-server-status', async () => getServerStatus());

ipcMain.handle('user:login-premium', async () => {
  try {
    return await performPremiumLogin();
  } catch (error) {
    sendToRenderer('launcher:log', `[ERREUR] ${error.message}`);
    throw error;
  }
});

ipcMain.handle('user:logout', async () => {
  store.set('user', { username: '', uuid: '', type: 'msa', auth: null });
  return store.get('user');
});

ipcMain.handle('settings:save', async (_event, payload) => {
  const current = store.get('settings');
  const next = {
    ...current,
    ...payload,
    ramMb: Number(payload?.ramMb || current.ramMb),
    javaPath: String(payload?.javaPath || current.javaPath || '')
  };

  store.set('settings', next);
  return next;
});

ipcMain.handle('launcher:play', async () => {
  try {
    return await launchGame();
  } catch (error) {
    sendToRenderer('launcher:log', `[ERREUR] ${error.message}`);
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('launcher:open-data-folder', async () => {
  ensureDirectories();
  await shell.openPath(getDataDir());
  return { ok: true };
});

ipcMain.handle('launcher:pick-java', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [
      { name: 'Java', extensions: ['exe'] },
      { name: 'Tous les fichiers', extensions: ['*'] }
    ]
  });

  if (result.canceled || !result.filePaths[0]) {
    return null;
  }

  const javaPath = result.filePaths[0];
  const settings = store.get('settings');
  store.set('settings', { ...settings, javaPath });
  return javaPath;
});

ipcMain.handle('launcher:open-external', async (_event, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    await shell.openExternal(url);
    return { ok: true };
  }
  return { ok: false };
});

ipcMain.handle('updater:check-now', async () => {
  if (!launcherConfig.features.enableLauncherAutoUpdate) {
    return { ok: false, error: 'Auto-update désactivé.' };
  }

  try {
    await autoUpdater.checkForUpdates();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

app.whenReady().then(() => {
  ensureDirectories();
  createWindow();
  initAutoUpdater();

  if (launcherConfig.features.enableLauncherAutoUpdate) {
    autoUpdater.checkForUpdatesAndNotify();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});