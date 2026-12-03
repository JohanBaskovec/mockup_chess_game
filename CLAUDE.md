# CLAUDE.md

Jeu de stratégie au tour par tour inspiré des échecs, au thème militaire moderne. Navigateur et mobile,
multijoueur en ligne et contre une IA. Hébergé sur Cloudflare.

**Statut : phase de conception, pas encore de code.** Ne pas lancer de scaffolding ni écrire de code
sans demande explicite.

## Documentation de référence

- `docs/game-design.md` : règles du jeu et **questions ouvertes (❓)**. Ne jamais inventer une règle
  marquée ❓ : demander, ou la rendre configurable et le signaler.
- `docs/architecture.md` : stack, structure du dépôt, principes du moteur, serveur, IA, feuille de route.

Mettre ces documents à jour quand une règle ou une décision technique change.

## Stack

TypeScript strict · pnpm workspaces · Phaser + Vite (client) · Cloudflare Workers + Durable Objects
(multijoueur) · Zod (données et messages) · Vitest.

## Structure prévue

```
packages/engine    règles pures (aucune dépendance à Phaser, au DOM ou au réseau)
packages/content   données de jeu JSON + schémas Zod
packages/ai        IA minimax / alpha-beta, dépend de engine
packages/protocol  types des messages client <-> serveur
apps/client        Phaser + Vite
apps/server        Worker Cloudflare + Durable Object GameRoom
```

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

À définir au scaffolding (prévu : `pnpm install`, `pnpm test`, `pnpm typecheck`, `pnpm lint`,
`pnpm dev` pour le client, `pnpm --filter server dev` avec Wrangler). Mettre à jour cette section à ce moment-là.
