# Game design

> **Statut : brouillon vivant.** Ce document rassemble ce qui a été décidé avec le game designer.
> Les points marqués **❓** ne sont pas encore tranchés. Quand le code a dû faire un choix, la règle est
> **configurable** (voir `packages/content/data/ruleset.json`) et le choix par défaut est indiqué ici par
> « _Par défaut :_ ». La liste complète est en fin de document.

## Concept

Un jeu de stratégie au tour par tour inspiré des échecs, avec un thème militaire moderne
(fusils à pompe, mitraillettes, snipers…). Deux joueurs s'affrontent sur un plateau en grille.
Chaque unité a une **classe** (qui définit ses déplacements, ses PV et une **capacité**) et un
**équipement** à trois emplacements : **une arme**, **une armure** et, plus tard, **un objet
utilisable**. L'équipement est choisi pendant le draft ou ramassé sur le plateau.

- Plateformes : **navigateur et mobile**.
- Modes : **en ligne** (joueur contre joueur) et **contre une IA**.
- Rendu : **2D vue de dessus**, comme un échiquier classique.

## Plateau

- **11 × 11 cases** : chaque joueur a **1 leader au centre et 5 troupes de chaque côté**, soit
  **11 unités par joueur**, alignées sur sa rangée de départ. (Version précédente : 17 × 8.)
- Une case peut être : vide, occupée par une unité, contenir un ou plusieurs objets au sol, ou être un
  **obstacle**.
- **Obstacles** :
  - ils **bloquent les tirs** (c'est la couverture) ;
  - ils ont des **points de vie** et peuvent être **détruits** par les attaques ;
  - ❓ infranchissables ? _Par défaut : oui, on ne peut pas se déplacer sur un obstacle._
  - ❓ placement : fixe, aléatoire, symétrique ? _Par défaut : aléatoire avec symétrie centrale
    (rotation de 180°), entre les deux rangées de départ._

## Déroulement d'une partie

1. **Génération du plateau.** Les objets et les obstacles sont disposés aléatoirement à partir d'une
   **graine** (seed). ❓ _Par défaut : disposition symétrique (rotation de 180°) pour l'équité._
2. **Draft des cartes de classe et d'arme.** Les cartes choisies sont **visibles par l'adversaire**.
   À chaque choix, le joueur prend au choix une carte de classe ou une carte d'arme, tant qu'il lui
   reste des choix de ce type.
   - ❓ nombre de cartes. _Par défaut : 6 cartes de classe et 4 cartes d'arme par joueur._
   - ❓ composition du pool. _Par défaut : un pool commun avec plusieurs exemplaires de chaque carte
     (3 de chaque classe ; 3 fusils à pompe, 2 snipers, 3 mitraillettes, 3 fusils d'assaut). Les kits
     de soin ne se draftent pas._ Les armures peuvent être mises dans le pool (carte d'objet) : elles
     vont alors dans l'emplacement d'armure. ❓ mettre des armures dans le draft ? _Par défaut : non._
   - ❓ choisit-on librement le type de carte à chaque choix ? _Par défaut : oui, dans la limite des
     quotas._
   - ❓ ordre des choix. _Par défaut : en serpent (J1, J2, J2, J1, J1, J2…). L'alternance simple est
     aussi disponible._
3. **Personnalisation des unités.** Chaque joueur attribue ses cartes de classe à ses troupes et ses
   cartes d'arme à ses unités (l'unité commence la partie en portant l'arme). Les troupes sans carte
   gardent la **classe par défaut**. Les positions de départ sont fixes : choisir quelle unité reçoit
   quelle carte revient à choisir où se trouve chaque classe sur la rangée de départ.
   - ❓ le leader peut-il recevoir une carte de classe ? _Par défaut : non._
   - ❓ le leader peut-il recevoir une carte d'arme ? _Par défaut : oui._
   - ❓ en ligne, voit-on les choix de l'adversaire ? _Par défaut : non. Les deux joueurs personnalisent
     en même temps, chacun ne voit que si l'autre a validé ; les choix sont révélés quand les deux ont
     validé (on peut encore changer ses choix après avoir validé, tant que l'autre n'a pas validé)._
4. **Tours et points d'action.** À chaque tour, le joueur actif dispose de **points d'action (PA)**
   qu'il répartit entre **plusieurs unités**.
   - ❓ nombre de PA. _Par défaut : 3 par tour, et 2 seulement au tout premier tour de la partie
     (pour compenser l'avantage de jouer en premier)._
   - Coûts : se déplacer **1 PA**, attaquer **1 PA**, utiliser un objet **1 PA**, capacité active : coût
     indiqué sur la carte.
   - ❓ limites par unité. _Par défaut : une unité se déplace **une fois** par tour (sauf capacité) et
     attaque **une fois** par tour ; elle peut se déplacer puis attaquer, mais **plus se déplacer après
     avoir attaqué**._
   - Le tour se termine quand il n'y a plus de PA, ou quand le joueur appuie sur « Fin du tour » (il peut
     toujours finir son tour plus tôt, y compris sans rien jouer). ❓ _Par défaut : les PA non utilisés
     sont perdus._ Avec `autoEndTurn`, le tour se termine aussi tout seul quand plus aucune action
     n'est possible.
5. **Fin de partie** : voir [Conditions de victoire](#conditions-de-victoire).

## Unités

- Chaque unité a ses propres **points de vie**, dont le maximum est défini par sa **classe**.
- La classe définit le **motif de déplacement**, exprimé du point de vue du joueur (« en avant »
  pointe vers l'adversaire). Deux types de motifs :
  - **glissement** dans des directions, jusqu'à N cases, bloqué par les unités et obstacles ;
  - **saut** vers des cases précises, qui ignore ce qui se trouve entre les deux (comme le cavalier).
- On ne se déplace que sur une case libre (sans unité ni obstacle). Il n'y a pas de capture par
  déplacement : on élimine une unité en l'attaquant.
- **Équipement** : chaque unité a trois emplacements, et chacun contient **au plus un objet** :
  - **arme** (sans arme, l'unité se bat à mains nues) ;
  - **armure** ;
  - **objet utilisable** : prévu pour plus tard. Aucun objet ne l'occupe pour l'instant (le kit de
    soin est utilisé dès qu'il est ramassé). Un consommable configuré pour être conservé
    (`consumeOnPickup: false`) irait dans cet emplacement et s'utiliserait pour 1 PA.
- Quand une unité meurt, **tout son équipement tombe sur la case où elle est morte**.
- **Leader** : une unité spéciale par joueur, à protéger. ❓ PV et déplacement (valeurs provisoires
  dans les données).

### Classes et capacités

Les classes sont définies dans `packages/content/data/classes.json`. **Les valeurs actuelles sont
provisoires**, à remplacer par celles du game designer.

Chaque classe a **une capacité**. Une capacité est **passive** (toujours active) ou **active** (on
l'utilise pour des PA ; ses effets durent jusqu'au début du prochain tour de son camp et l'unité ne peut
plus agir pendant ce tour). Les capacités sont des combinaisons d'effets génériques décrits dans les
données (`defense`, `range`, `extraMoves`, `obstacleDamage`, `damageAfterMove`, `allyDamageAura`) :
aucune n'est codée en dur.

❓ Capacités proposées par défaut (à valider) :

| Classe       | Capacité       | Effet                                                                           |
| ------------ | -------------- | ------------------------------------------------------------------------------- |
| Soldat       | Retranchement  | Active, 1 PA : +2 de défense jusqu'au prochain tour ; l'unité ne peut plus agir |
| Leader       | Inspiration    | Les alliés adjacents infligent +1 dégât                                         |
| Éclaireur    | Sprint         | Peut se déplacer deux fois par tour                                             |
| Lourd        | Blindage       | Subit 1 dégât de moins (s'ajoute à l'armure)                                    |
| Parachutiste | Assaut aérien  | +1 dégât s'il s'est déplacé plus tôt dans le tour                               |
| Ranger       | Tireur d'élite | +1 de portée maximale avec une arme (pas à mains nues)                          |
| Assaut       | Brèche         | +3 dégâts contre les obstacles                                                  |

Premier équilibrage (décembre 2026, mesuré avec `pnpm balance` sur des drafts aléatoires) :

- **Lourd** : se déplace d'une case dans toutes les directions, ou de deux en ligne droite (avant :
  une case en ligne droite seulement ; il était trop lent pour peser sur la partie).
- **Parachutiste** : bonus après déplacement ramené de +2 à +1 dégât.
- **Assaut** : 8 PV (au lieu de 7) ; sa charge va jusqu'à 3 cases tout droit **ou en diagonale**
  vers l'avant (avant : 4 cases tout droit), une case dans les autres directions.

Les bonus de dégâts ne s'appliquent que si l'attaque fait au moins 1 dégât de base. Au-delà de la portée
normale d'une arme (bonus de portée), les dégâts sont ceux de la dernière tranche de distance.

## Objets

Disposés aléatoirement en début de partie, ou choisis pendant le draft (armes). ❓ _Par défaut, au sol :
2 fusils à pompe, 2 mitraillettes, 2 gilets, 2 armures lourdes, 4 kits de soin._ Trois familles :

- **Armes** : donnent un type d'attaque (portée, zone, dégâts selon la distance).
- **Armures** : réduisent les dégâts subis.
- **Consommables** : kit de soin, etc. (emplacement d'objet utilisable s'ils sont conservés).

Ramassage : **une unité ramasse un objet en se déplaçant sur sa case**, et le met dans l'emplacement
de son type. Si cet emplacement est déjà occupé, elle **échange** : l'ancien objet est posé sur cette
case. Les autres emplacements ne changent pas (ramasser une armure garde l'arme).

- ❓ ramasse-t-on aussi les objets des cases traversées pendant un déplacement ? _Par défaut : non,
  seulement sur la case d'arrivée._
- ❓ quand plusieurs objets sont sur la même case (une unité morte y a lâché son arme et son armure),
  lesquels sont ramassés ? _Par défaut : les objets s'empilent et on ramasse **un objet par
  emplacement**, le dernier posé de chaque type (une arme et une armure, par exemple). Configurable
  (`rules.pickUp` : `onePerSlot`, ou `topItem` pour ne ramasser que le dernier objet posé)._
- ❓ kit de soin : utilisé immédiatement ou conservé ? _Par défaut : utilisé immédiatement au
  ramassage. Il ne prend aucun emplacement. Configurable par objet
  (`consumeOnPickup`)._
- ❓ munitions ou utilisation limitée ? _Par défaut : non._

Exemples d'armes (valeurs provisoires dans `packages/content/data/items.json`) :

| Arme          | Comportement                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Mains nues    | Corps à corps (case adjacente), faibles dégâts. **Toute unité sans arme peut attaquer ainsi.**                               |
| Fusil à pompe | Énormes dégâts au corps à corps, moins à distance, **dispersion importante** (touche aussi les cases voisines de la cible)   |
| Sniper        | Tire de **loin** (2 à 8 cases), plus fort de loin (4) que de près (3), **uniquement en ligne droite**, jamais à bout portant |
| Mitraillette  | Portée moyenne, dégâts moyens ❓                                                                                             |

Premier équilibrage (décembre 2026) : le sniper était de loin la meilleure carte (+9 points de chances
de victoire par copie). Sa portée passe de 20 (tout le plateau) à 8 cases et ses dégâts de 6 à 4,
et 3 seulement jusqu'à 3 cases. Le fusil à pompe fait 2 dégâts à 3 cases (au lieu de 1). Après ces
changements, aucune classe ni arme ne s'écarte significativement de la moyenne (toutes entre −1,4 et
+1,7 point, sur 1000 parties).

## Combat

- **Dégâts fixes** : aucun aléatoire dans la résolution des attaques.
- Une attaque vise une **unité ennemie ou un obstacle**.
- Chaque arme définit :
  - le **ciblage** : ligne droite (8 directions, comme la dame aux échecs) ou libre (n'importe quelle case
    à portée) ;
  - la **portée** minimale et maximale (distance en nombre de cases, diagonales comprises, comme le roi) ;
  - les **dégâts selon la distance** ;
  - la **dispersion** : nombre de cases touchées de chaque côté de la cible, perpendiculairement au tir.
- **Ligne de vue** : les obstacles bloquent les tirs. ❓ les unités aussi ? _Par défaut : oui, on ne
  peut pas tirer à travers une unité._ La dispersion touche les cases voisines même sans ligne de vue.
- ❓ tir ami (dispersion qui touche un allié) ? _Par défaut : non._
- **Armure** : ❓ formule. _Par défaut : dégâts subis = max(1, dégâts − défense)._ Les obstacles n'ont
  pas d'armure.
- Une unité à 0 PV meurt et lâche son objet. Un obstacle à 0 PV est détruit.

## Conditions de victoire

Un joueur gagne s'il :

1. **tue le leader adverse**, ou
2. **amène son propre leader sur la case de départ du leader adverse**.

Un joueur peut aussi abandonner.

❓ Égalité possible (limite de tours, aucun coup légal) ? _Par défaut : pas de limite de tours. Un
joueur peut toujours finir son tour sans jouer._

## Information et hasard

- **Information parfaite** : les cartes choisies sont visibles et les objets au sol aussi.
  ❓ À confirmer : la nature des objets au sol est-elle visible avant ramassage ? _Par défaut : oui._
- **Le seul hasard est la génération initiale du plateau.** Ensuite, la partie est entièrement
  déterministe (dégâts fixes). Conséquences techniques :
  - une partie se rejoue à l'identique à partir de `graine + configuration + liste des actions` ;
  - l'IA peut explorer les coups sans aléa (voir `docs/architecture.md`, section IA).

## Récapitulatif des questions ouvertes

1. Taille du plateau : 11 × 11 retenu ; nombre et types d'obstacles et d'objets au sol ?
2. Obstacles infranchissables ? Placement fixe ou aléatoire ? Nombre et types ?
3. Disposition des objets : symétrique ou non ? Combien ?
4. Draft : nombre de cartes de classe et d'arme, composition du pool, ordre des choix.
5. Le leader peut-il recevoir une carte de classe ? une carte d'arme ? Ses PV et son déplacement ?
6. Points d'action : combien par tour (et au premier tour) ? Limites par unité ? Se déplacer après
   avoir attaqué ? PA non utilisés perdus ?
7. Ramassage sur les cases traversées ? Plusieurs objets sur une même case ?
8. Kit de soin : immédiat ou conservé ? Munitions ?
9. Les unités bloquent-elles les tirs ? Tir ami ?
10. Formule de l'armure.
11. Égalité / limite de tours.
12. Liste des classes et des objets avec leurs valeurs (actuellement provisoires).
13. Capacités des classes (proposition par défaut ci-dessus).
