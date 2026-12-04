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
  - **En ligne** (`apps/client/src/online.ts`, `OnlineSession`) : le client applique tout de suite ses
    propres actions (le moteur local les a déjà validées) et les envoie ; les actions de l'adversaire
    arrivent du serveur et attendent dans une file que la scène les joue avec leurs animations. Si le
    serveur refuse une action, ou à la reconnexion, il renvoie la partie complète (`sync`) qui remplace
    l'état local.
- **Mobile d'abord** : tout doit se jouer au toucher (toucher pour sélectionner, toucher pour agir), sans
  dépendre du survol de la souris. Cibles tactiles suffisamment grandes. Plateau 11 × 11 à gauche et panneau
  d'informations à droite en mode paysage (❓ gestion du portrait : plateau en haut et panneau en
  dessous, ou message « tournez l'écran »).
- **Plein écran et installation** :
  - Le bouton en haut à droite, à côté de celui du son (`CornerButtonsScene`), passe en plein écran avec
    l'API Fullscreen et, sur Android, bloque l'écran en paysage. Il n'apparaît que si le navigateur le
    permet : Safari sur iPhone ne le permet pas.
  - Le jeu est une **PWA installable** (`apps/client/public/manifest.webmanifest`, `display:
    fullscreen`, orientation paysage) : « Ajouter à l'écran d'accueil » crée une icône qui l'ouvre sans
    barre d'adresse, iPhone compris (balises `apple-mobile-web-app-*` dans `index.html`). Pas encore de
    service worker : il faut une connexion pour charger le jeu.
  - Icônes : source `apps/client/public/icons/icon.svg` ; après une modification, régénérer les PNG
    avec `node scripts/icons.mjs` depuis `apps/client` (nécessite Playwright).
- Un portage vers les stores via Capacitor reste possible.

## Serveur (`apps/server`)

- Un Worker (`src/index.ts`) qui sert le client (assets statiques) et route `/api/*` :
  - `POST /api/games` crée une partie et renvoie son code (6 caractères sans ambiguïté, ex. `K7QX2M`) ;
  - `GET /api/games/:code` : 200 si la partie existe, 404 sinon ;
  - `GET /api/games/:code/ws` : WebSocket vers le Durable Object de la partie.
- **Un Durable Object `GameRoom` par partie** (`src/GameRoom.ts`, nommé par le code de la partie) :
  - accepte les WebSockets (API Hibernation : on ne paie pas le temps d'inactivité) ;
  - enregistre `seed + actions + jetons des deux sièges` dans son stockage ; l'état se reconstruit avec
    `replay(seed, actions)` ;
  - supprime la partie 7 jours après la dernière action (alarme).
- Les règles du salon sont dans une classe pure, testée sans Cloudflare (`src/room.ts`, `Room`) :
  - **sièges** : le premier jeton (aléatoire, gardé dans le `localStorage` du navigateur) prend Bleu, le
    deuxième Rouge, les suivants regardent (spectateurs). Recharger la page redonne le même siège ;
  - chaque action passe par `engine.applyAction` : **le serveur fait foi**. Une action refusée (pas son
    siège, coup illégal) renvoie une erreur et la partie complète à l'expéditeur ;
  - les actions validées sont diffusées à tous, sauf pendant la personnalisation : les choix de chaque
    joueur restent cachés à l'adversaire et aux spectateurs (seul l'état « prêt » est diffusé), puis
    la partie complète est envoyée à tous quand les deux ont validé.
- Messages (`packages/protocol`, validés avec Zod) :
  - client → serveur : `hello {version, token}`, `action {action}` ; un client d'une autre version
    (`PROTOCOL_VERSION`, actuellement 2) est refusé. Une partie enregistrée qui ne se rejoue plus
    avec les règles actuelles est supprimée au chargement ;
  - serveur → client : `welcome` (siège, graine, actions visibles, présence), `action`, `sync`,
    `presence`, `ready`, `error`.
- Parties privées par code ou lien (`/?game=CODE`). Plus tard : file d'attente (un Durable Object
  `Lobby`), comptes et classement (D1 si besoin).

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
  Vérification rapide sur quelques parties.
- **Équilibrage à grande échelle** : `pnpm balance` (`scripts/balance.mjs`, code dans
  `packages/ai/sim/balance/`) joue des milliers de parties IA contre IA en parallèle (un thread par
  cœur) et écrit un rapport en Markdown dans `reports/balance/` (non versionné), avec les données
  brutes en JSON. **Lent (environ 1,5 s par partie en `normal` sur 4 cœurs) : ne se lance qu'à la
  demande**, jamais dans `pnpm test` ni la CI. Options : `--games`, `--levels normal,hard`,
  `--draft random|ai`, `--workers`, `--max-turns`, `--seed` (`pnpm balance --help`).
  - `--draft random` (par défaut) : cartes draftées et placées **au hasard**, puis parties jouées par
    l'IA. On mesure ainsi la valeur des cartes sans le biais des préférences de l'IA.
  - Le rapport donne : l'avantage du premier joueur (avec intervalle de confiance), les fins et durées
    de partie, la **valeur de chaque classe et arme** (gain de chances de victoire pour une copie de
    plus que l'adversaire, par régression linéaire, relatif à la moyenne de son type, avec
    intervalle de confiance), et des statistiques par classe (survie, éliminations, dégâts), par arme
    (attaques, dégâts par attaque, éliminations), par armure et par objet ramassé.
  - Limite : l'IA joue toutes les cartes de la même façon. Une carte peut paraître faible parce que
    l'IA l'utilise mal.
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
  client, l'API et les Durable Objects.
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
5. ✅ **Multijoueur en ligne** (Durable Objects), parties privées par code ou lien.
6. Finitions : ✅ animations, ✅ sons (synthétisés), musique, ✅ PWA installable (hors ligne : à faire), ✅ plein écran, matchmaking.

## État actuel

- Existe : `packages/content`, `packages/engine`, `packages/ai`, `packages/protocol`, `apps/client`,
  `apps/server` (Worker + Durable Object `GameRoom`).
- Tester le multijoueur en local : `pnpm dev:worker` (Worker sur le port 8787), puis soit
  http://localhost:8787 directement, soit `pnpm dev` dans un autre terminal (Vite relaie `/api` et les
  WebSockets vers le port 8787). Ouvrir deux navigateurs (ou une fenêtre privée) pour les deux joueurs.
- Les packages du workspace sont consommés directement en TypeScript (champ `exports` vers
  `src/index.ts`) : pas d'étape de build intermédiaire, Vite et Vitest compilent à la volée.
- Les écrans (menu, salon, draft, personnalisation, partie) sont faits en Phaser. Le code d'une partie
  se saisit avec `window.prompt` pour l'instant.
- **Graphismes provisoires** : sprites, emblèmes de classe, icônes d'objets et d'obstacles sont dessinés
  en SVG dans `apps/client/src/art/svg.ts` (art original) puis convertis en textures au démarrage
  (`BootScene`). Les clés de texture sont dans `art/textures.ts` (`unit-<classe>-<joueur>`,
  `item-<id>`, `obstacle-<id>`, `emblem-<classe>`…) : de vrais dessins pourront remplacer ces textures
  en chargeant des images sous les mêmes clés. Une classe, un objet ou un obstacle sans dessin dédié a
  un visuel générique.
- **Effets** : `BoardView` garde un sprite par unité, obstacle et objet, et joue les événements du
  moteur (`GameEvent`) avant d'afficher le nouvel état : déplacement, ramassage, soin, tir et
  dégâts, mort, destruction d'obstacle. Les helpers sont dans `apps/client/src/fx.ts`.
- **Sons** (`apps/client/src/audio`) : tous les sons sont **synthétisés** au premier usage (oscillateurs
  et bruit filtré, `synth.ts` ; recettes dans `sounds.ts`) puis joués avec la Web Audio API. Aucun
  fichier audio à charger ni de licence à gérer. Les navigateurs n'autorisent le son qu'après un
  toucher ou un clic : le contexte audio démarre au premier geste. Le son d'une arme dépend de son id,
  sinon il est déduit de sa façon de tirer (portée, dispersion), et celui d'un obstacle de sa matière :
  une nouvelle arme ou un nouvel obstacle a donc un son sans code. Le bouton en haut à droite coupe le
  son (choix gardé dans le `localStorage`). Le système audio de Phaser est désactivé. De vrais
  enregistrements pourront remplacer les sons synthétisés sous les mêmes clés.
- **Équipement** : `Unit.items` a un emplacement par type (`weapon`, `armor`, `utility`, liste
  `SLOTS` et fonction `itemSlot` dans `packages/content`). Sur le plateau, chaque emplacement occupé a
  son badge (arme en haut à droite, armure en bas à gauche, objet utilisable en bas à droite).
- En développement (`pnpm dev`), `window.__debug` donne accès à la partie (`session()`) et au jeu
  Phaser, pour préparer des situations de test depuis la console.
- Le client garde sa partie dans une `Session` (`apps/client/src/session.ts`) : `LocalSession` (deux
  joueurs sur le même écran, ou contre l'IA) ou `OnlineSession` (`online.ts`). Les scènes ne
  connaissent que l'interface : `isRemote(joueur)` dit si un joueur est joué ailleurs (IA ou
  adversaire en ligne), `remoteActions()` attend ses actions. En ligne, le plateau est retourné pour
  Rouge, pour que chacun voie son camp en bas.
