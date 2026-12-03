# Game design

> **Statut : brouillon vivant.** Ce document rassemble ce qui a été décidé lors des premières discussions.
> Les points marqués **❓** ne sont pas encore tranchés : ne pas les implémenter sans décision
> (ou les rendre configurables). La liste complète est en fin de document.

## Concept

Un jeu de stratégie au tour par tour inspiré des échecs, avec un thème militaire moderne
(fusils à pompe, mitraillettes, snipers…). Deux joueurs s'affrontent sur un plateau en grille.
Chaque unité a une **classe** (qui définit ses déplacements et ses PV) et peut porter
**un objet** ramassé sur le plateau (arme, armure, kit de soin…).

- Plateformes : **navigateur et mobile**.
- Modes : **en ligne** (joueur contre joueur) et **contre une IA**.
- Rendu : **2D** (❓ vue de dessus ou isométrique : à confirmer).

## Plateau

- Deux fois plus large qu'un échiquier. **Hypothèse de travail : 16 colonnes × 8 rangées** (❓ à confirmer).
- Une case peut être : vide, occupée par une unité, contenir un objet au sol, ou être un **obstacle**.
- **Obstacles / couverture** : des obstacles sont disposés sur le plateau et offrent une couverture.
  - ❓ Un obstacle est-il infranchissable ?
  - ❓ Bloque-t-il la ligne de vue (tir du sniper, par exemple) ?
  - ❓ Quel est l'effet exact de la couverture : réduction de dégâts fixe, en pourcentage, ou immunité ?
    Et dans quelles conditions (unité adjacente à l'obstacle, obstacle entre le tireur et la cible) ?
  - ❓ Placement des obstacles : fixe (cartes dessinées à la main), aléatoire, ou aléatoire et symétrique ?

## Déroulement d'une partie

1. **Génération du plateau.** Les objets (et peut-être les obstacles) sont disposés aléatoirement
   à partir d'une **graine** (seed). ❓ Disposition symétrique pour l'équité ?
2. **Draft des cartes de classe.** Les joueurs **choisissent** leurs cartes à tour de rôle. Les cartes
   choisies sont **visibles par l'adversaire**.
   - ❓ Format du draft : pool commun, choix alternés, nombre de cartes par joueur, une même classe
     peut-elle être prise deux fois ?
3. **Personnalisation des unités.** Chaque joueur attribue ses cartes à ses unités. Il y a **moins de
   cartes que d'unités** : les unités sans carte gardent la **classe par défaut**.
   - ❓ Le leader peut-il recevoir une carte de classe ?
4. **Placement.** Au début, **toutes les unités se trouvent sur le bord du plateau** (chaque joueur sur
   son bord). ❓ Placement libre sur le bord ou positions fixes ? Combien d'unités par joueur ?
   (Avec 16 colonnes, 16 unités tiennent sur une seule rangée.)
5. **Tours.** À chaque tour, le joueur actif joue **une seule unité**.
   - ❓ Que peut faire l'unité pendant son tour : se déplacer **ou** attaquer, se déplacer **puis**
     attaquer, utiliser un objet ?
6. **Fin de partie** : voir [Conditions de victoire](#conditions-de-victoire).

## Unités

- Chaque unité a ses propres **points de vie**, dont le maximum est défini par sa **classe**.
- La classe définit le **motif de déplacement** (comme les pièces d'échecs, mais personnalisable).
- Une unité porte **au maximum un objet**.
- Quand une unité meurt, son objet **tombe sur la case où elle est morte**.
- **Leader** : une unité spéciale par joueur, à protéger.
  - ❓ PV, déplacement et capacité à porter un objet du leader.

### Classes

Les classes sont décrites dans des fichiers de données (voir `docs/architecture.md`). Exemples à définir
avec le game designer :

| Classe | PV | Déplacement | Notes |
|---|---|---|---|
| Par défaut | ❓ | ❓ | Unités sans carte |
| Leader | ❓ | ❓ | Condition de victoire |
| … | | | |

## Objets

Disposés aléatoirement en début de partie. Trois familles :

- **Armes** : donnent un type d'attaque (portée, zone, dégâts selon la distance).
- **Armures** : bonus de défense.
- **Consommables** : kit de soin, etc.

Exemples d'armes évoqués :

| Arme | Comportement |
|---|---|
| Fusil à pompe | Énormes dégâts au corps à corps, moins à distance, **dispersion importante** (touche une zone) |
| Sniper | Tire de **très loin**, beaucoup de dégâts, **uniquement en ligne droite** |
| Mitraillette | ❓ |

Questions ouvertes :

- ❓ Une unité sans arme peut-elle attaquer (attaque de base au corps à corps) ?
- ❓ Ramassage : automatique en passant sur la case, en s'y arrêtant, ou par une action dédiée ?
- ❓ Si l'unité porte déjà un objet : échange (l'ancien objet est posé au sol) ou ramassage impossible ?
- ❓ Le kit de soin est-il utilisé immédiatement au ramassage ou conservé jusqu'à utilisation ?
- ❓ Les armes ont-elles des munitions ou une utilisation limitée ?
- ❓ La dispersion du fusil à pompe peut-elle toucher les alliés ?

## Combat

- **Dégâts fixes** : aucun aléatoire dans la résolution des attaques.
- Une attaque est définie par l'arme : portée, forme de la zone touchée, dégâts selon la distance,
  besoin ou non d'une ligne de vue.
- Défense : armures et couverture des obstacles (❓ formule exacte).
- Une unité à 0 PV meurt et lâche son objet.

## Conditions de victoire

Un joueur gagne s'il :

1. **tue le leader adverse**, ou
2. **amène son propre leader sur la case de départ du leader adverse**.

❓ Égalité possible (ex. limite de tours, aucun coup légal) ?

## Information et hasard

- **Information parfaite** : les cartes choisies sont visibles et les objets au sol aussi.
  ❓ À confirmer : la nature des objets au sol est-elle visible avant ramassage ?
- **Le seul hasard est la génération initiale du plateau.** Ensuite, la partie est entièrement
  déterministe (dégâts fixes). Conséquences techniques :
  - une partie se rejoue à l'identique à partir de `graine + draft + liste des actions` ;
  - l'IA peut utiliser une recherche classique de type minimax / alpha-beta.

## Récapitulatif des questions ouvertes

1. Dimensions exactes du plateau (16 × 8 ?) et nombre d'unités par joueur.
2. Vue 2D : de dessus ou isométrique ?
3. Obstacles : franchissables ? Bloquent la ligne de vue ? Effet de la couverture ? Placement ?
4. Disposition des objets : symétrique ou non ?
5. Format du draft.
6. Le leader peut-il recevoir une carte de classe ? Ses caractéristiques ?
7. Placement de départ : libre ou fixe ?
8. Actions possibles pendant un tour.
9. Attaque de base sans arme ?
10. Règles de ramassage et d'échange d'objets ; utilisation des consommables ; munitions.
11. Tir ami (dispersion).
12. Formule de défense (armure + couverture).
13. Égalité / limite de tours.
14. Liste des classes et des objets avec leurs valeurs.
