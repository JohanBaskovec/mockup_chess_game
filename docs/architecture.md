# Architecture technique

> Les décisions ci-dessous sont validées. Versions utilisées : TypeScript 7, Phaser 4, Vite 8,
> Vitest 5, Zod 4, Biome 2, Node 22+, pnpm 10.

## Stack

| Domaine               | Choix                                                   |
| --------------------- | ------------------------------------------------------- |
| Langage               | **TypeScript** (strict) partout                         |
| Monorepo              | **pnpm workspaces**                                     |
| Moteur de règles      | TypeScript pur, sans dépendance au rendu ni au réseau   |
| Rendu / client        | **Phaser 4** + **Vite**                                 |
| Données de jeu        | Fichiers JSON validés par des schémas **Zod**           |
| Multijoueur           | **Cloudflare Workers + Durable Objects** (WebSockets)   |
| Hébergement du client | **Cloudflare** (Worker avec assets statiques, ou Pages) |
| IA                    | TypeScript, exécutée côté client dans un **Web Worker** |
| Tests                 | **Vitest**                                              |
| Lint / format         | **Biome**                                               |
| Outillage Cloudflare  | **Wrangler**                                            |

### Pourquoi Phaser

- Gère le rendu 2D, les animations (tirs, explosions), les entrées tactiles et la mise à l'échelle
  de l'écran sur mobile (Scale Manager).
- Phaser n'est utilisé **que pour l'affichage et les entrées**. Toutes les règles vivent dans le moteur.
- Formulaires et saisie de texte (pseudo, code de partie) : un simple overlay HTML/CSS par-dessus
  le canvas plutôt qu'un widget Phaser.

### Pourquoi Cloudflare Durable Objects (et pas Colyseus)

Colyseus a besoin d'un serveur Node.js qui tourne en continu, ce que Cloudflare Workers ne fournit pas.
Les **Durable Objects** correspondent bien au besoin : **un Durable Object par partie**, qui fait foi sur
l'état de la partie, garde les connexions WebSocket des deux joueurs (API WebSocket Hibernation) et
enregistre l'état dans son stockage. Le Durable Object importe le même package `engine` que le client.

## Structure du dépôt

```
packages/
  engine/      Règles du jeu : état, coups légaux, application des actions, victoire. TS pur.
  content/     Données de jeu (classes, objets, obstacles) en JSON + schémas Zod.
  ai/          IA (recherche minimax / alpha-beta + fonction d'évaluation). Dépend de engine.
  protocol/    Types des messages client <-> serveur (partagés).
apps/
  client/      Jeu Phaser + Vite. Dépend de engine, content, ai, protocol.
  server/      Worker Cloudflare + Durable Objects. Dépend de engine, content, protocol.
docs/          Documentation (game design, architecture).
```

Règles de dépendance : `engine` ne dépend de rien d'autre que `content` (types et données).
`client` et `server` ne s'importent jamais entre eux.

## Moteur de règles (`packages/engine`)

Principes :

- **Fonctions pures, état immuable.** API centrale :
  - `createGame(config, seed) → GameState`
  - `getLegalActions(state) → Action[]`
  - `applyAction(state, action) → GameState` (lève une erreur ou renvoie un résultat d'erreur si l'action est illégale)
  - `getWinner(state) → PlayerId | null`
- **Actions sérialisables** (objets JSON simples avec un champ `type`). Ces mêmes actions passent sur le
  réseau, sont rejouées par le serveur et explorées par l'IA.
- **Déterministe** : aucun `Math.random()`, aucune date. Le seul hasard (génération du plateau) passe par un
  **générateur pseudo-aléatoire avec graine** stocké dans l'état.
- **Toute la partie est une machine à états** : phases `draft` → `customization` → `placement` → `play` → `ended`.
  Le draft et la personnalisation sont eux aussi des actions du moteur.
- **Tour à points d'action** : `TurnState` contient les PA restants et ce que chaque unité a fait pendant
  le tour (`activity` : déplacements, attaque, capacité). Les requêtes `canMove`, `canAttack`,
  `canUseAbility`, `canUseItem` disent ce qu'une unité peut encore faire ; le client et `getLegalActions`
  s'appuient dessus.
- **Capacités** : décrites dans les données comme des listes d'effets génériques (`effectsOf`,
  `effectAmount`). Une capacité active pose `unit.abilityActive`, remis à `false` au début du tour
  suivant de son camp.
- **Piloté par les données** : motifs de déplacement, zones d'attaque, dégâts selon la distance, PV, etc.
  viennent de `content`. Pas de `if (weapon === "sniper")` dans le moteur : on ajoute des primitives
  génériques (portée, forme, besoin de ligne de vue, dégâts par distance) et on décrit les armes avec.
- **Performance** : l'IA va appeler `getLegalActions` / `applyAction` des milliers de fois. Garder ces
  fonctions rapides et éviter les copies profondes inutiles.
- **Rejouabilité** : une partie = `seed + config + liste d'actions`. Utile pour le débogage, les replays et
  la reprise après une reconnexion.

Coordonnées : `x` de 0 à `largeur - 1` (colonnes), `y` de 0 à `hauteur - 1` (rangées).

## Données de jeu (`packages/content`)

- Une entrée par classe, objet et type d'obstacle, avec un identifiant stable (`"shotgun"`, `"sniper"`…).
- Validation par schémas Zod au chargement et dans les tests (une donnée invalide fait échouer la CI).
- Objectif : le game designer doit pouvoir rééquilibrer le jeu en ne modifiant **que** ces fichiers.

## Client (`apps/client`)

- Scènes Phaser prévues : `Boot/Preload`, `Menu`, `Lobby`, `Draft`, `Customization`, `Game`, `GameOver`.
- Le client garde un `GameState` local, affiche les coups légaux venant du moteur et envoie des actions.
  - **Contre l'IA** : le client applique les actions localement ; l'IA tourne dans un Web Worker pour ne pas
    figer l'affichage.
  - **En ligne** : le client envoie l'action au serveur et applique l'état ou l'action que le serveur confirme.
- **Mobile d'abord** : tout doit se jouer au toucher (toucher pour sélectionner, toucher pour agir), sans
  dépendre du survol de la souris. Cibles tactiles suffisamment grandes. Plateau 11 × 11 à gauche et panneau
  d'informations à droite en mode paysage (❓ gestion du portrait : plateau en haut et panneau en
  dessous, ou message « tournez l'écran »).
- PWA (installable) envisageable plus tard. Un portage vers les stores via Capacitor reste possible.

## Serveur (`apps/server`)

- Un Worker qui sert le client (assets statiques) et route `/api/*` et `/ws/*`.
- **Un Durable Object `GameRoom` par partie** :
  - accepte les WebSockets des deux joueurs (API Hibernation pour ne pas payer le temps d'inactivité) ;
  - valide chaque action avec `engine.applyAction` : **le serveur fait foi**, le client ne peut pas tricher ;
  - enregistre `seed + config + actions` (ou l'état) dans le stockage du Durable Object ;
  - diffuse les actions validées aux deux joueurs ;
  - gère la reconnexion (renvoi de l'état complet).
- Matchmaking, dans l'ordre : d'abord des parties privées par code ou lien, puis éventuellement une file
  d'attente (un Durable Object `Lobby`). Comptes et classement : plus tard (D1 si besoin).
- Les messages sont typés dans `packages/protocol` et validés avec Zod côté serveur.

## IA (`packages/ai`)

- Le jeu est à **information parfaite et déterministe** après la génération du plateau. Avec les points
  d'action, un tour est une **séquence de plusieurs actions** (environ 100 actions possibles à chaque
  étape) : un minimax action par action serait trop coûteux. L'IA raisonne donc **tour par tour** :
  1. **recherche en faisceau** (beam search) sur les enchaînements d'actions de son tour : à chaque étape,
     on garde les `width` meilleures positions selon l'évaluation (les ordres différents menant à la
     même position sont fusionnés) ;
  2. **anticipation de la réponse** : les `replyCandidates` meilleurs tours sont rejoués contre la
     meilleure réponse adverse trouvée par la même recherche (`replyWidth`), et l'IA garde le tour
     dont le pire cas est le meilleur (minimax à l'échelle du tour).
- **Évaluation** (`evaluate.ts`) : valeur des unités (PV, classe, objet porté), PV du leader, avancée
  vers l'adversaire, attaques immédiates du joueur qui joue ensuite (dont une victoire forcée : leader
  tuable ou case de victoire atteignable).
- **Niveaux** (`AI_LEVELS`) : `easy` (faisceau étroit, pas d'anticipation, bruit aléatoire), `normal`,
  `hard`. Temps mesurés : environ 0,15 s par tour en normal et 0,5 s en difficile.
- **Draft et personnalisation** : heuristiques (`setup.ts`) calculées à partir des données (valeur d'une
  classe ou d'une arme, synergies comme la portée du Ranger) : pas de cas codé en dur.
- API : `chooseActions(state, player, { level, seed })` renvoie les actions à jouer maintenant (un choix de
  draft, toute la personnalisation, ou tout le tour terminé par `endTurn`). Fonction pure : le hasard
  passe par une graine.
- Côté client, l'IA tourne dans un **Web Worker** (`apps/client/src/ai/`) ; le client rejoue ensuite les
  actions une à une avec leurs animations.
- **Auto-parties** : `pnpm simulate` fait jouer l'IA contre elle-même et affiche victoires par camp, raisons,
  durée des parties et temps de réflexion (`SIM_GAMES`, `SIM_LEVEL0`, `SIM_LEVEL1`, `SIM_MAX_TURNS`).
  Utile pour équilibrer les données.
- Pistes d'amélioration : approfondissement itératif avec budget de temps, meilleure évaluation (contrôle
  des objets, couverture), IA côté serveur si besoin un jour.

## Tests et qualité

- **Le moteur est la partie la plus testée** : déplacements par classe, zones d'attaque, ligne de vue,
  couverture, ramassage et lâcher d'objets, victoire, déterminisme (même graine → même partie).
- Tests de données : toutes les entrées de `content` respectent les schémas.
- Tests de l'IA : elle ne joue que des coups légaux et trouve les gains en un coup évidents.
- Client : tests manuels et éventuellement quelques tests Playwright de bout en bout plus tard.

## Déploiement

- Tout sur Cloudflare via Wrangler : un seul Worker (`apps/server`) qui sert les assets statiques du
  client, l'API et, plus tard, les Durable Objects.
- **Production** : `wrangler deploy`. **Previews** : Worker Previews (`wrangler preview`, open beta),
  une par branche.
- Déploiement continu par l'intégration GitHub de Cloudflare (Workers Builds) : production sur `main`,
  preview sur les autres branches. GitHub Actions (`ci.yml`) ne fait que les vérifications (lint,
  types, tests, build).
- Détails et mise en place : `docs/deployment.md`.

## Feuille de route

1. ✅ **Moteur** : plateau, classes, armes, obstacles destructibles, objets, victoire du leader, tests.
2. ✅ **Client Phaser en local à deux joueurs sur le même écran** (« hot-seat ») pour tester le gameplay.
3. ✅ **Draft + personnalisation** (données de jeu encore provisoires).
   3b. ✅ **Points d'action, armes dans le draft, plateau 11 × 11, une capacité par classe.**
4. ✅ **IA** (recherche en faisceau par tour + anticipation de la réponse), trois niveaux.
5. **Multijoueur en ligne** (Durable Objects), parties privées par lien.
6. Finitions : animations, sons, PWA, matchmaking.

## État actuel

- Existe : `packages/content`, `packages/engine`, `packages/ai`, `apps/client`, `apps/server` (Worker
  minimal : assets + `/api/health`). À venir : `packages/protocol`, le multijoueur dans `apps/server`.
- Les packages du workspace sont consommés directement en TypeScript (champ `exports` vers
  `src/index.ts`) : pas d'étape de build intermédiaire, Vite et Vitest compilent à la volée.
- Les écrans (menu, draft, personnalisation, partie) sont faits en Phaser. Les formulaires HTML
  viendront avec le multijoueur (pseudo, code de partie).
- **Graphismes provisoires** : sprites, emblèmes de classe, icônes d'objets et d'obstacles sont dessinés
  en SVG dans `apps/client/src/art/svg.ts` (art original) puis convertis en textures au démarrage
  (`BootScene`). Les clés de texture sont dans `art/textures.ts` (`unit-<classe>-<joueur>`,
  `item-<id>`, `obstacle-<id>`, `emblem-<classe>`…) : de vrais dessins pourront remplacer ces textures
  en chargeant des images sous les mêmes clés. Une classe, un objet ou un obstacle sans dessin dédié a
  un visuel générique.
- **Effets** : `BoardView` garde un sprite par unité, obstacle et objet, et joue les événements du
  moteur (`GameEvent`) avant d'afficher le nouvel état : déplacement, ramassage, soin, tir et
  dégâts, mort, destruction d'obstacle. Les helpers sont dans `apps/client/src/fx.ts`.
- En développement (`pnpm dev`), `window.__debug` donne accès à la partie (`session()`) et au jeu
  Phaser, pour préparer des situations de test depuis la console.
- Le client garde sa partie dans `apps/client/src/session.ts` (`LocalSession`). Une session en ligne
  aura la même interface et enverra les actions au serveur.
