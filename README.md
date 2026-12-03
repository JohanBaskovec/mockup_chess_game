# mockup_chess_game

Jeu de stratégie au tour par tour inspiré des échecs, au thème militaire moderne : plateau élargi,
classes d'unités choisies par draft, armes et objets à ramasser, obstacles destructibles qui bloquent
les tirs, et un leader à protéger.

Navigateur et mobile · en ligne et contre une IA · hébergé sur Cloudflare.

**Statut : prototype jouable en local à deux joueurs sur le même écran.** Les valeurs des classes et
des objets sont provisoires.

## Lancer le jeu

Prérequis : Node 22+ et pnpm 10.

```bash
pnpm install
```

```bash
pnpm dev
```

Puis ouvrir http://localhost:5173 (ou l'adresse « Network » affichée pour tester sur un téléphone du
même réseau).

## Documentation

- [Game design](docs/game-design.md) : règles et questions ouvertes
- [Architecture technique](docs/architecture.md) : stack, structure, feuille de route
- [Déploiement](docs/deployment.md) : Cloudflare, production et previews
- Données de jeu modifiables sans toucher au code : `packages/content/data/`
