# Déploiement sur Cloudflare

Le jeu est déployé comme **un seul Worker Cloudflare** (`apps/server`) qui sert :

- les fichiers du client Phaser (`apps/client/dist`, en assets statiques) ;
- l'API sous `/api/*` (pour l'instant seulement `/api/health`) ;
- plus tard, les Durable Objects du multijoueur.

Configuration : `apps/server/wrangler.jsonc`. Script : `scripts/deploy.sh`.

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

## Mise en place (une seule fois)

### Depuis ton ordinateur

1. Installer les dépendances : `pnpm install`.
2. Se connecter à Cloudflare : `pnpm --filter server exec wrangler login` (ouvre le navigateur).
3. Si ton compte n'a pas encore de sous-domaine `workers.dev`, le choisir dans le tableau de bord
   Cloudflare (Workers & Pages).
4. Premier déploiement : `pnpm deploy:production`. Le Worker `mockup-chess-game` est créé
   automatiquement. Pour changer son nom, modifie `name` dans `apps/server/wrangler.jsonc` **avant**
   le premier déploiement.

### Déploiement automatique depuis GitHub (optionnel)

Le workflow `.github/workflows/deploy.yml` déploie :

- la **production** à chaque push sur `main` ;
- une **preview** à chaque push sur une autre branche ;
- et **supprime la preview** quand la branche est supprimée.

Il ne fait rien tant que ces deux réglages n'existent pas dans le dépôt GitHub
(Settings → Secrets and variables → Actions) :

1. **Variable** `CLOUDFLARE_ACCOUNT_ID` : l'identifiant de ton compte (affiché par
   `wrangler whoami` ou dans le tableau de bord Cloudflare).
2. **Secret** `CLOUDFLARE_API_TOKEN` : un token créé dans Cloudflare (My Profile → API Tokens →
   Create Token) avec le modèle **« Edit Cloudflare Workers »**, limité à ton compte.

## Domaine personnalisé (plus tard)

Pour servir le jeu sur ton propre domaine (s'il est géré par Cloudflare), ajoute dans
`wrangler.jsonc` :

```jsonc
"routes": [{ "pattern": "jeu.example.com", "custom_domain": true }]
```
