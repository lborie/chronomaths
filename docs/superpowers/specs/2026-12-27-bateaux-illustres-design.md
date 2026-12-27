# Bataille navale : bateaux illustrés — design

**Date** : 2026-12-27
**Statut** : maquette approuvée par l'utilisateur (« go pour la vue de dessus »)

## 1. Objectif

Remplacer les carrés gris de la bataille navale par des **illustrations de bateaux**, une par type, pour rendre le jeu plus vivant. Quatre dessins : porte-avions (4 cases), croiseur (3), sous-marin jaune (3), torpilleur (2).

**Critères de réussite**
- chaque bateau se reconnaît au premier coup d'œil, à l'horizontale comme à la verticale, y compris sur la mini-carte (cases d'environ 15 px) ;
- l'état du jeu reste aussi lisible qu'avant : à l'eau, touché, coulé ;
- **aucune position adverse encore cachée ne part vers le client** ;
- les animations 💥 et ☠️ restent visibles au-dessus des bateaux.

## 2. Approches

| Choix | Options | Retenu |
|---|---|---|
| Point de vue | dessus ; profil | **dessus**, choisi par l'utilisateur sur maquette : de profil, un bateau vertical tient debout sur son nez |
| Support du dessin | SVG écrit à la main ; emoji ; images | **SVG** : un emoji ne s'étire pas sur 2 à 4 cases, une image ajoute un téléchargement et une licence |
| Où vivent les dessins | `index.html` (`<defs>`) ; fichier à part | **`index.html`** : pas d'entrée de plus dans le precache, aucun clignotement quand la grille est reconstruite |
| Pose sur la grille | un calque par bateau ; une tranche par case | **calque** : des tranches laisseraient les gouttières couper la coque |
| Bateau adverse coulé | nom sur chaque case touchée ; liste de cases ; indices | **nom sur chaque case touchée** (§4) |

## 3. Affichage

- **Placement** : ma flotte est dessinée sur la grande grille.
- **Mini-carte** : ma flotte est dessinée. Une case touchée reste rouge **sous** le bateau et porte une **flamme par-dessus** ; un bateau coulé est dessiné sur fond sombre, sans flammes.
- **Grille adverse** : un bateau n'apparaît qu'**une fois coulé**, sur fond sombre. Avant, ses cases touchées restent rouges : en dessiner un morceau dirait lequel c'est et dans quel sens il est posé.
- Proue à droite à l'horizontale, vers le bas à la verticale.
- Un nom de bateau inconnu du client garde l'ancien carré plein.
- 💥 et ☠️ passent dans un **calque** au-dessus des bateaux. Leur dessin, leur taille et leur durée ne changent pas ; le sursaut reste sur la case. Sans cela, la case d'impact, placée au-dessus de ses voisines, masquerait sa tranche de bateau jusqu'au snapshot suivant.
- Les calques ne prennent aucun clic.

## 4. Protocole et confidentialité

Deux bateaux peuvent se toucher : le client ne peut pas déduire quelles cases touchées forment le bateau coulé. Chaque élément de `enemy.hits` porte donc `sunk` : le nom du bateau **si ce bateau est coulé**, la chaîne vide sinon.

- Le nom voyage **sur une case déjà touchée**. `bsEnemyView` ne gagne aucun champ, et aucun champ ne peut porter une case de bateau intacte : la garantie par le typage tient.
- Ce que le champ révèle de neuf : à quel bateau appartiennent des touches voisines, **une fois ce bateau coulé**. C'est ce que montre la maquette approuvée.
- Ce qu'il ne doit jamais révéler : le nom d'un bateau encore à flot. Un test le vérifie avec deux bateaux qui se touchent.
- Un ancien client en cache ignore le champ ; un nouveau client sans le champ n'affiche pas le bateau, sans erreur.

## 5. Hors périmètre

Vagues ou bateaux animés, dessins différents par joueuse, flotte restante de la gagnante révélée en fin de manche, règles et tailles de bateaux.

## 6. Tests

- **Go** : `sunk` ne nomme que des bateaux coulés, sur toutes leurs cases et elles seules, avec deux bateaux adjacents ; forme de `hits` verrouillée ; chaque bateau de `bsFleetSpec` a son dessin dans le front.
- **Navigateur** : une vraie partie à deux de bout en bout ; aucune case décalée par les calques ; visibilité mesurée à 320, 375, 740×360 et sur ordinateur ; aucun défilement horizontal.
