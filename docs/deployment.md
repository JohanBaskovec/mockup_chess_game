# Déploiement sur Cloudflare

Le jeu est déployé comme **un seul Worker Cloudflare** qui sert :

- les fichiers du client Phaser (`apps/client/dist`, en assets statiques) ;
- l'API sous `/api/*` (`/api/health`, `/api/games`…) ;
- les Durable Objects du multijoueur (`GameRoom`, un par partie).

Configuration : `wrangler.jsonc` à la racine du dépôt, pour que les commandes par défaut de Cloudflare
marchent telles quelles. Code du Worker : `apps/server/src`.

## Déploiement automatique : intégration GitHub de Cloudflare (Workers Builds)

Dans le tableau de bord Cloudflare : **Workers & Pages → Create → Import a repository**, choisir le
dépôt `mockup_chess_game`, puis :

| Champ                                | Valeur                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------ |
| Project name                         | `mockup-chess-game` (doit être identique à `name` dans `wrangler.jsonc`) |
| Production branch                    | `main`                                                                   |
| Root directory                       | `/`                                                                      |
| Build command                        | `pnpm build`                                                             |
| Deploy command                       | `npx wrangler deploy`                                                    |
| Builds for non-production branches   | activé                                                                   |
| Non-production branch deploy command | `npx wrangler preview`                                                   |

- Chaque push sur `main` met à jour la production :
  `https://mockup-chess-game.<ton-sous-domaine>.workers.dev`.
- Chaque push sur une autre branche crée ou met à jour la **Worker Preview** de cette branche.
  `wrangler preview` récupère tout seul le nom de la branche (`WORKERS_CI_BRANCH` dans Workers Builds).
- Les vérifications (lint, types, tests) tournent dans GitHub Actions (`.github/workflows/ci.yml`).

Les Worker Previews (`wrangler preview`) sont en **open beta**. Contrairement aux anciennes
« Preview URLs » (`wrangler versions upload`), elles fonctionnent avec les Durable Objects, dont on aura
besoin pour le multijoueur.

⚠️ Les `vars` et les bindings (Durable Objects, KV, D1…) **ne sont pas hérités** par les previews : il
faut les redéclarer dans le bloc `previews` de `wrangler.jsonc`. Exemple actuel : `ENVIRONMENT` vaut
`production` en production et `preview` dans les previews (visible sur `/api/health`).

Le Durable Object `GameRoom` est déclaré deux fois : dans `durable_objects` (production) et dans
`previews.durable_objects` (même nom de binding, même classe). Chaque preview a ainsi ses propres
Durable Objects, séparés de ceux de la production : les parties créées sur une preview n'existent que
là. Les `migrations` (ici `v1` : `new_sqlite_classes: ["GameRoom"]`) ne se déclarent qu'au niveau
racine. Toute nouvelle classe de Durable Object, ou tout renommage, demande une nouvelle migration
(`v2`…) : ne jamais modifier une migration déjà déployée.

Les previews ne sont pas supprimées quand leur branche l'est : `pnpm deploy:delete-preview --name <branche>`.

## Depuis ton ordinateur (optionnel)

Après `pnpm install` et une connexion avec `pnpm exec wrangler login` :

|                                                   | Commande                                     |
| ------------------------------------------------- | -------------------------------------------- |
| Tester le Worker en local                         | `pnpm dev:worker` (http://localhost:8787)    |
| Preview de la branche courante                    | `pnpm deploy:preview`                        |
| Preview avec un nom choisi                        | `pnpm deploy:preview --name mon-test`        |
| Supprimer une preview                             | `pnpm deploy:delete-preview --name mon-test` |
| Production (normalement faite par Workers Builds) | `pnpm deploy:production`                     |

N'utilise pas `pnpm deploy` tout court : c'est une commande intégrée de pnpm qui fait autre chose.

## Domaine personnalisé (plus tard)

Pour servir le jeu sur ton propre domaine (s'il est géré par Cloudflare), ajoute dans
`wrangler.jsonc` :

```jsonc
"routes": [{ "pattern": "jeu.example.com", "custom_domain": true }]
```
