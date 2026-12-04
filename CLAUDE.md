# CLAUDE.md

Jeu de stratégie au tour par tour inspiré des échecs, au thème militaire moderne. Navigateur et mobile,
multijoueur en ligne et contre une IA. Hébergé sur Cloudflare.

**Statut : prototype jouable en local à deux joueurs (moteur + draft classes/armes + personnalisation +
partie à points d'action, capacités de classe, plateau 11 × 11).**
IA jouable (3 niveaux). Multijoueur en ligne par code ou lien (Durable Object `GameRoom`). À venir :
finitions (voir la feuille de route dans `docs/architecture.md`).

## Documentation de référence

- `docs/game-design.md` : règles du jeu et **questions ouvertes (❓)**. Ne jamais inventer une règle
  marquée ❓ : demander, ou la rendre configurable et le signaler.
- `docs/architecture.md` : stack, structure du dépôt, principes du moteur, serveur, IA, feuille de route.
- `docs/deployment.md` : déploiement Cloudflare (production, previews, CI).

Mettre ces documents à jour quand une règle ou une décision technique change.

## Stack

TypeScript 7 strict · pnpm workspaces · Phaser 4 + Vite (client) · Cloudflare Workers + Durable Objects
(multijoueur) · Zod 4 (données et messages) · Vitest · Biome (lint + format).

## Structure

```
packages/content   données de jeu (data/*.json) + schémas Zod (src/schemas.ts)
packages/engine    règles pures (aucune dépendance à Phaser, au DOM ou au réseau)
apps/client        Phaser + Vite : scènes (src/scenes), plateau + effets (src/BoardView.ts, src/fx.ts), IA en Web Worker (src/ai),
                   cartes (src/cards.ts), dessins SVG et clés de texture (src/art/),
                   session locale ou en ligne (src/session.ts, src/online.ts), sons synthétisés (src/audio)
packages/ai        IA : recherche en faisceau par tour + réponse adverse (src/search.ts, evaluate.ts)
packages/protocol  messages client <-> serveur (schémas Zod), codes de partie
apps/server        Worker Cloudflare (config : wrangler.jsonc à la racine) : sert le client + /api ;
                   Durable Object GameRoom (src/GameRoom.ts) autour de la classe pure Room (src/room.ts)
```

Moteur (`packages/engine/src`) : `types.ts` (état, actions, événements), `setup.ts` (`createGame`),
`queries.ts` (déplacements, attaques, ligne de vue, points d'action, effets des capacités), `actions.ts`
(`applyAction`), `legal.ts`
(`getLegalActions`, `replay`). Les tests utilisent `test/helpers.ts` (`sandbox()` crée une partie avec
seulement les unités, obstacles et objets voulus, sur un plateau 17 × 8 : leaders en (8, 0) et (8, 7)).

Règles configurables : `packages/content/data/ruleset.json`. Valeurs de classes et d'objets
**provisoires** : `classes.json`, `items.json`, `obstacles.json`.

## Règles d'architecture (à respecter)

1. **Toute règle du jeu vit dans `packages/engine`.** Le client (Phaser) affiche et capte les entrées ; le
   serveur valide et relaie. Aucun des deux ne réimplémente une règle.
2. **Moteur pur et déterministe** : état immuable, `applyAction(state, action) → state`, pas de
   `Math.random()` ni de `Date` : on utilise le générateur pseudo-aléatoire avec graine stocké dans l'état.
3. **Les actions sont des objets JSON sérialisables** avec un champ `type` : les mêmes servent au réseau,
   aux replays et à l'IA.
4. **Piloté par les données** : classes, armes, armures et obstacles sont décrits dans `packages/content`.
   Pas de cas particulier codé en dur pour une arme : ajouter une primitive générique (portée, forme,
   ligne de vue, dégâts par distance).
5. **Le serveur fait foi** en ligne : chaque action client passe par `engine.applyAction` dans le Durable Object.
6. **Mobile d'abord** : tout doit se jouer au toucher, sans dépendre du survol.
7. L'IA tourne dans un **Web Worker** côté client ; `getLegalActions` et `applyAction` doivent rester rapides.

## Conventions

- Code, identifiants, noms de fichiers et commentaires en **anglais**. Documentation dans `docs/` en **français**.
- Tout changement du moteur s'accompagne de tests Vitest (cas nominal + cas limites : obstacles, bords du
  plateau, mort d'unité avec lâcher d'objet, conditions de victoire).
- Coordonnées : `x` = colonne (0 à largeur-1), `y` = rangée (0 à hauteur-1).

## Commandes

```
pnpm install
pnpm dev          # client sur http://localhost:5173
pnpm test         # Vitest (tous les packages)
pnpm simulate     # quelques auto-parties IA contre IA (SIM_GAMES, SIM_LEVEL0/1)
pnpm balance      # équilibrage : milliers de parties en parallèle, rapport dans reports/balance/
                  # (lent : uniquement quand l'utilisateur le demande ; `pnpm balance --help`)
pnpm typecheck    # tsc dans chaque package
pnpm lint         # Biome ; `pnpm format` corrige
pnpm build        # build du client (apps/client/dist)
pnpm dev:worker   # build + Worker en local (wrangler dev) sur http://localhost:8787 ; nécessaire pour le
                  # multijoueur (pnpm dev relaie /api vers ce port)
pnpm deploy:production       # déploiement Cloudflare (voir docs/deployment.md)
pnpm deploy:preview          # Worker Preview de la branche courante
```

`pnpm deploy` est une commande intégrée de pnpm : toujours utiliser `pnpm deploy:production`.
Toute binding ou `var` ajoutée dans `wrangler.jsonc` doit aussi être déclarée dans le bloc `previews`.

Avant de commiter : `pnpm lint && pnpm typecheck && pnpm test` doivent passer (c'est ce que vérifie la CI).
Vérifier le **code de sortie** de ces commandes, pas seulement leur affichage.

Ne **jamais** lancer `pnpm balance` (ni de longues séries `pnpm simulate`) de sa propre initiative, même
après un changement d'équilibrage : l'utilisateur dit quand les lancer.
