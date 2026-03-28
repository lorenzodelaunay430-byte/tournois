# LTA FR Launcher — Final Premium

Cette version du launcher est orientée **premium uniquement**.

## Ce qui a changé
- connexion Microsoft premium avant lancement
- suppression de la connexion pseudo locale
- lancement via authentification premium
- interface finale gardant le logo et les images du lobby / arène
- serveur configuré sur `ltafr.ddns.net:25592`

## Installation

```bash
npm install
npm run dev
```

## Build Windows

```bash
npm run dist
```

## Important
Pour que le serveur soit réellement premium-only côté serveur aussi, garde bien `online-mode=true` dans `server.properties`.
