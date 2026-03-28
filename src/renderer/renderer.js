const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const state = {
  bootstrap: null,
  news: [],
  status: null,
  heroIndex: 0,
  heroInterval: null,
  heroCaptions: [
    'Lobby principal — vue cinématique',
    'Lobby principal — vue aérienne',
    'Arène PvP — vue panoramique',
    'Arène PvP — vue centrale'
  ]
};

function appendLog(message) {
  const output = $('#logOutput');
  const now = new Date().toLocaleTimeString('fr-FR');
  output.textContent += `[${now}] ${message}\n`;
  output.scrollTop = output.scrollHeight;
}

function formatGo(mb) {
  return `${(Number(mb) / 1024).toFixed(Number(mb) % 1024 === 0 ? 0 : 1)} Go`;
}

function openModal(id) {
  $('#modalBackdrop').classList.add('open');
  $$('.modal').forEach((modal) => modal.classList.remove('open'));
  $(id).classList.add('open');
}

function closeModals() {
  $('#modalBackdrop').classList.remove('open');
  $$('.modal').forEach((modal) => modal.classList.remove('open'));
}

function renderNews(list, selector, limit = null) {
  const target = $(selector);
  const items = typeof limit === 'number' ? list.slice(0, limit) : list;
  target.innerHTML = '';

  if (!items.length) {
    target.innerHTML = '<div class="empty-state">Aucune actualité pour le moment.</div>';
    return;
  }

  for (const item of items) {
    const article = document.createElement('article');
    article.className = 'news-card';
    article.innerHTML = `
      <div class="news-top">
        <span class="news-tag">${item.category || 'News'}</span>
        <span class="news-date">${item.date || ''}</span>
      </div>
      <h4>${item.title}</h4>
      <p>${item.content}</p>
    `;
    target.appendChild(article);
  }
}

function setHero(index) {
  const images = $$('[data-hero-image]');
  const dots = $$('.hero-dot');

  if (!images.length) return;

  state.heroIndex = index % images.length;

  images.forEach((img, i) => {
    img.classList.toggle('active', i === state.heroIndex);
  });

  dots.forEach((dot, i) => {
    dot.classList.toggle('active', i === state.heroIndex);
  });

  $('#heroCaption').textContent = state.heroCaptions[state.heroIndex] || '';
}

function startHeroRotation() {
  if (state.heroInterval) clearInterval(state.heroInterval);

  state.heroInterval = setInterval(() => {
    const total = $$('[data-hero-image]').length;
    if (!total) return;
    setHero((state.heroIndex + 1) % total);
  }, 4200);
}

function hideBootOverlay() {
  setTimeout(() => {
    $('#bootOverlay')?.classList.add('hidden');
  }, 900);
}

function renderUser(user) {
  const currentUser = $('#currentUserText');

  if (user?.username) {
    currentUser.textContent = `Compte premium : ${user.username}`;
    currentUser.classList.add('connected');
  } else {
    currentUser.textContent = 'Aucun compte premium connecté';
    currentUser.classList.remove('connected');
  }
}

function renderBootstrap(bootstrap) {
  state.bootstrap = bootstrap;

  const {
    config,
    settings,
    user,
    platform,
    appVersion,
    dataDir,
    instanceDir,
    javaPath,
    launcher
  } = bootstrap;

  document.title = config.branding.name;
  $('#brandName').textContent = config.branding.name;
  $('#tagline').textContent = config.branding.tagline;
  $('#heroTitle').textContent = config.branding.serverName;
  $('#heroSubtitle').textContent = config.branding.backgroundTitle;

  $('#launcherVersionText').textContent = appVersion;
  $('#platformText').textContent = platform;
  $('#gameVersionText').textContent = config.minecraft.gameVersion;
  $('#loaderText').textContent = `${config.minecraft.loader} ${config.minecraft.loaderVersion}`;
  $('#clientVersionText').textContent = launcher.currentClientVersion || '0.0.0';

  $('#ramDisplayText').textContent = formatGo(settings.ramMb);
  $('#ramValue').textContent = formatGo(settings.ramMb);

  $('#ramRange').min = config.minecraft.minRamMb;
  $('#ramRange').max = config.minecraft.maxRamMb;
  $('#ramRange').value = settings.ramMb;

  $('#closeOnLaunch').checked = Boolean(settings.closeOnLaunch);
  $('#autoUpdate').checked = Boolean(settings.autoUpdate);
  $('#discordRpc').checked = Boolean(settings.discordRpc);

  $('#dataDirText').textContent = dataDir;
  $('#instanceDirText').textContent = instanceDir;
  $('#javaPathText').textContent = javaPath || 'Aucun chemin défini';
  $('#javaPathTextSettings').textContent = javaPath || 'Aucun chemin défini';

  $('#manifestModeText').textContent =
    config.features.enableManifestRemote ? 'Manifest distant' : 'Manifest local';

  $('#lastPlayText').textContent = launcher.lastPlayAt
    ? new Date(launcher.lastPlayAt).toLocaleString('fr-FR')
    : 'Jamais';

  $('#serverHostText').textContent = config.network.serverStatusHost || 'À configurer';
  $('#ddnsAddress').textContent = config.network.serverStatusHost || 'À configurer';

  renderUser(user);
}

function renderStatus(status) {
  state.status = status;

  $('#serverHostText').textContent = status.host || 'À configurer';
  $('#statusPlayers').textContent = `${status.players?.online || 0} / ${status.players?.max || 0}`;

  const badge = $('#serverStatusBadge');
  badge.textContent = status.online ? 'Serveur en ligne' : 'Serveur hors ligne';
  badge.classList.toggle('online', Boolean(status.online));
}

function renderUpdaterStatus(message) {
  $('#updaterStatusText').textContent = message;
}

function renderUpdaterProgress(percent) {
  const rounded = Math.round(percent || 0);
  $('#updaterPercentText').textContent = `${rounded}%`;
}

async function bootstrapApp() {
  appendLog('Initialisation du launcher...');

  const bootstrap = await window.launcherApi.getBootstrap();
  renderBootstrap(bootstrap);

  appendLog('Configuration chargée.');

  const [news, status] = await Promise.all([
    window.launcherApi.getNews(),
    window.launcherApi.getServerStatus()
  ]);

  state.news = Array.isArray(news) ? news : [];

  renderNews(state.news, '#newsListCompact', 2);
  renderNews(state.news, '#newsListFull');
  renderStatus(status || {});
  renderUpdaterStatus('Prêt à vérifier les mises à jour du launcher.');
  renderUpdaterProgress(0);

  setHero(0);
  startHeroRotation();
  hideBootOverlay();

  appendLog('Interface prête.');
}

function bindEvents() {
  $('#premiumLoginBtn').addEventListener('click', async () => {
    try {
      appendLog('Connexion Microsoft demandée...');
      const user = await window.launcherApi.loginPremium();
      renderUser(user);
      appendLog(`Compte premium connecté : ${user.username}`);
    } catch (error) {
      appendLog(`[ERREUR] ${error.message}`);
      alert(error.message);
    }
  });

  $('#logoutBtn').addEventListener('click', async () => {
    const user = await window.launcherApi.logout();
    renderUser(user);
    appendLog('Session premium supprimée.');
  });

  $('#playBtn').addEventListener('click', async () => {
    appendLog('Lancement demandé...');
    const result = await window.launcherApi.play();

    if (!result?.ok) {
      alert(result?.error || 'Impossible de lancer Minecraft.');
    }
  });

  $('#checkUpdatesBtn').addEventListener('click', async () => {
    appendLog('Vérification manuelle des mises à jour du launcher...');

    const result = await window.launcherApi.checkForLauncherUpdates();

    if (!result?.ok && result?.error) {
      appendLog(`[UPDATER] ${result.error}`);
      renderUpdaterStatus(result.error);
    }
  });

  $('#copyHostBtn').addEventListener('click', async () => {
    const host = $('#serverHostText').textContent.trim();

    try {
      await navigator.clipboard.writeText(host);
      appendLog(`Adresse copiée : ${host}`);
    } catch {
      appendLog('Impossible de copier automatiquement l’adresse.');
    }
  });

  $('#newsBtn').addEventListener('click', () => openModal('#newsModal'));
  $('#consoleBtn').addEventListener('click', () => openModal('#consoleModal'));
  $('#settingsBtn').addEventListener('click', () => openModal('#settingsModal'));
  $('#openNewsModalBtn').addEventListener('click', () => openModal('#newsModal'));

  $('#modalBackdrop').addEventListener('click', closeModals);
  $$('[data-close-modal]').forEach((button) => {
    button.addEventListener('click', closeModals);
  });

  $('#ramRange').addEventListener('input', (event) => {
    $('#ramValue').textContent = formatGo(event.target.value);
    $('#ramDisplayText').textContent = formatGo(event.target.value);
  });

  $('#pickJavaBtn').addEventListener('click', async () => {
    const javaPath = await window.launcherApi.pickJava();

    if (javaPath) {
      $('#javaPathText').textContent = javaPath;
      $('#javaPathTextSettings').textContent = javaPath;
      appendLog(`Java sélectionné : ${javaPath}`);
    }
  });

  $('#saveSettingsBtn').addEventListener('click', async () => {
    const payload = {
      ramMb: Number($('#ramRange').value),
      closeOnLaunch: $('#closeOnLaunch').checked,
      autoUpdate: $('#autoUpdate').checked,
      discordRpc: $('#discordRpc').checked,
      javaPath:
        $('#javaPathTextSettings').textContent === 'Aucun chemin défini'
          ? ''
          : $('#javaPathTextSettings').textContent
    };

    const next = await window.launcherApi.saveSettings(payload);

    $('#ramValue').textContent = formatGo(next.ramMb);
    $('#ramDisplayText').textContent = formatGo(next.ramMb);

    appendLog('Paramètres enregistrés.');
    closeModals();
  });

  $$('.hero-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      setHero(Number(dot.dataset.heroIndex || 0));
      startHeroRotation();
    });
  });

  window.launcherApi.onProgress((payload) => {
    $('#progressStage').textContent = payload.message || payload.stage || 'Chargement';
    $('#progressPercent').textContent = `${payload.percent || 0}%`;
    $('#progressFill').style.width = `${payload.percent || 0}%`;

    appendLog(
      `${(payload.stage || 'info').toUpperCase()} - ${payload.message || ''} (${payload.percent || 0}%)`
    );
  });

  window.launcherApi.onLog((message) => {
    appendLog(message);
  });

  window.launcherApi.onUpdaterStatus((message) => {
    renderUpdaterStatus(message);
    appendLog(`[UPDATER] ${message}`);
  });

  window.launcherApi.onUpdaterProgress((percent) => {
    renderUpdaterProgress(percent);
    appendLog(`[UPDATER] Téléchargement launcher : ${Math.round(percent || 0)}%`);
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeModals();
  });
}

bindEvents();

bootstrapApp().catch((error) => {
  appendLog(`Échec d'initialisation : ${error.message}`);
});