# Déploiement sur Cloudflare

Le jeu est déployé comme **un seul Worker Cloudflare** (`apps/server`) qui sert :

- les fichiers du client Phaser (`apps/client/dist`, en assets statiques) ;
- l'API sous `/api/*` (pour l'instant seulement `/api/health`) ;
- plus tard, les Durable Objects du multijoueur.

Configuration : `wrangler.jsonc` à la racine du dépôt (pour que les commandes par défaut de
Cloudflare marchent telles quelles). Code du Worker : `apps/server/src`. Script : `scripts/deploy.sh`.

## Production et previews

|                                | Commande                                                                | URL                                                        |
| ------------------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| Production                     | `pnpm deploy:production`                                                | `https://mockup-chess-game.<ton-sous-domaine>.workers.dev` |
| Preview de la branche courante | `pnpm deploy:preview`                                                   | affichée par Wrangler à la fin du déploiement              |
| Preview avec un nom choisi     | `pnpm deploy:preview mon-test`                                          | idem                                                       |
| Supprimer une preview          | `pnpm deploy:delete-preview` (ou `pnpm deploy:delete-preview mon-test`) | —                                                          |
| Tester le Worker en local      | `pnpm dev:worker`                                                       | http://localhost:8787                                      |

Avant de déployer, le script lance `pnpm lint`, `pnpm typecheck` et `pnpm test`, puis `pnpm build`.
`SKIP_CHECKS=1` saute les vérifications.

Les previews utilisent les **Worker Previews** de Cloudflare (`wrangler preview`, en **open beta**) :
une preview par branche, nommée d'après la branche (en minuscules, caractères spéciaux remplacés par
des tirets, 40 caractères maximum). Contrairement aux anciennes « Preview URLs »
(`wrangler versions upload`), elles fonctionnent aussi avec les Durable Objects, dont on aura besoin
pour le multijoueur.

⚠️ Les `vars` et les bindings (Durable Objects, KV, D1…) **ne sont pas hérités** par les previews : il
faut les redéclarer dans le bloc `previews` de `wrangler.jsonc`. Exemple actuel :
`ENVIRONMENT` vaut `production` en production et `preview` dans les previews
(visible sur `/api/health`).

## Mise en place : intégration GitHub de Cloudflare (Workers Builds)

C'est la méthode recommandée : Cloudflare construit et déploie le jeu à chaque push, sans token ni
secret à gérer côté GitHub.

1. Dans le tableau de bord Cloudflare : **Workers & Pages → Create → Import a repository**, puis
   connecter GitHub et choisir le dépôt `mockup_chess_game`.
2. Remplir la configuration :

| Champ                                | Valeur                                                                            |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| Project name                         | `mockup-chess-game` (doit être identique à `name` dans `wrangler.jsonc`)          |
| Production branch                    | `main`                                                                            |
| Root directory                       | `/` (racine du dépôt : c'est là que se trouvent `pnpm-lock.yaml` et le workspace) |
| Build command                        | `pnpm build`                                                                      |
| Deploy command                       | `npx wrangler deploy` (la valeur par défaut)                                      |
| Builds for non-production branches   | activé                                                                            |
| Non-production branch deploy command | `SKIP_CHECKS=1 SKIP_BUILD=1 scripts/deploy.sh preview`                            |

3. Sauvegarder : le premier build se lance et crée le Worker.

Chaque push sur `main` met à jour la production. Chaque push sur une autre branche crée ou met à jour
la preview de cette branche : le script récupère le nom de la branche dans `WORKERS_CI_BRANCH`. Les
vérifications (lint, types, tests) tournent déjà dans GitHub Actions (`.github/workflows/ci.yml`),
d'où `SKIP_CHECKS=1`.

⚠️ À vérifier au premier build, car je n'ai pas pu tester sur un vrai compte :

- que la variable `WORKERS_CI_BRANCH` est bien fournie (sinon, le script prend la branche git
  courante) ;
- que `wrangler preview` (open beta) fonctionne dans Workers Builds. Sinon, remettre la commande par
  défaut `npx wrangler versions upload`, et ajouter
  `"preview_urls": true` dans `wrangler.jsonc`. Ce sont alors les anciennes « Preview URLs », qui ne
  marcheront plus une fois les Durable Objects ajoutés.

Les previews ne sont pas supprimées automatiquement quand une branche est supprimée :
`pnpm deploy:delete-preview nom-de-la-branche`.

## Déployer depuis ton ordinateur (optionnel)

Utile pour tester une preview sans pousser de code.

1. `pnpm install`
2. `pnpm exec wrangler login` (ouvre le navigateur)
3. `pnpm deploy:preview` ou `pnpm deploy:production`

## Domaine personnalisé (plus tard)

Pour servir le jeu sur ton propre domaine (s'il est géré par Cloudflare), ajoute dans
`wrangler.jsonc` :

```jsonc
"routes": [{ "pattern": "jeu.example.com", "custom_domain": true }]
```
