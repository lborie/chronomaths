# Divisions posées — design

**Date** : 2026-12-07
**Statut** : design validé dans la conversation (« oui ça me va »), à planifier

## 1. Objectif

La fille de l'utilisateur veut **s'entraîner aux divisions posées « à la potence »**, depuis l'écran ➗ Divisions, comme elle le fait déjà pour les additions, soustractions et multiplications posées. Aujourd'hui le bouton des posées est masqué sur cet écran, et le design des niveaux du 2026-10-02 rangeait la division posée hors périmètre : ce document le remplace sur ce point.

**Critères de réussite**
- depuis ➗ Divisions, un bouton « Divisions posées » mène aux trois difficultés, puis à une potence que l'enfant remplit case par case ;
- la disposition est celle de sa classe : soustractions écrites (forme A, choisie par l'utilisateur) ;
- une erreur est localisable : après vérification, l'enfant voit où le calcul a dérapé ;
- la potence la plus large tient sans défilement horizontal sur un téléphone de 320 px.

## 2. Ce que dit le programme

[Programme de mathématiques du cycle 3](https://cafepedagogique.net/wp-content/uploads/2025/04/Programme-de-mathematiques-pour-le-cycle-3-2025.pdf) (BO n° 16 du 17 avril 2025, en vigueur en CM1 depuis 2025 et en CM2 depuis 2026), lu en texte intégral :
- **CM1** : « Poser et effectuer des divisions euclidiennes avec un diviseur à un chiffre » ;
- **CM2** : les divisions euclidiennes posées « sont régulièrement utilisées » ; les objectifs nouveaux ne portent que sur des **divisions décimales**, avec un diviseur à un chiffre ;
- **6e** : « Effectuer la division euclidienne d'un nombre entier par un nombre entier inférieur à 100 » — le diviseur à deux chiffres n'arrive qu'au collège.

Conséquence : à l'école primaire, **le diviseur va de 2 à 9**. Le programme ne fixe pas la taille du dividende.

## 3. Périmètre

**Dans le périmètre** : division euclidienne posée (quotient et reste) d'un entier de 2 à 4 chiffres par un diviseur de 2 à 9, sur l'écran des posées existant, avec ses trois difficultés et leurs niveaux d'entrée.

**Hors périmètre** : divisions décimales (le second chantier « décimaux » les couvrira) ; diviseur à deux chiffres (collège) ; forme B « restes seulement » ; mode pas à pas ; course et modes chronométrés, inchangés.

## 4. Approches

| Approche | Ce qu'elle coûte | Verdict |
|---|---|---|
| **Réutiliser l'écran des posées** (difficultés, compteurs ✅/❌, Vérifier/Suivant, résultats) et lui ajouter un rendu, une saisie et une correction propres à la division | un rendu de grille nouveau ; le reste existe | **retenue** |
| Un écran dédié | une entrée de plus dans `screens`, `LEVEL_SCREENS`, le nettoyage et l'historique, pour dupliquer ce qui existe | écartée |
| Un mode pas à pas, chaque étape vérifiée avant la suivante | guide mieux, mais change le geste par rapport aux trois autres posées, où l'on remplit tout puis on vérifie | écartée |
| Un moteur de posées générique pour les quatre opérations | refonte des trois posées qui marchent, sans bénéfice pour l'enfant | écartée (sur-ingénierie) |

## 5. Design

### 5.1 Disposition (forme A, choisie par l'utilisateur)

```
  6 1 8 │ 6
− 6     ├──────
  0 1 8 │ 1 0 3
  − 1 8 │
      0 │
```

- À gauche : le dividende, puis pour chaque étape le **produit** (précédé d'un « − » affiché) et le **reste**, suivi du **chiffre abaissé**. À droite : le diviseur, souligné, et le **quotient** dessous.
- **Une case par chiffre que l'enfant écrirait sur son cahier** : chiffres du quotient, chiffres des produits, restes, chiffres abaissés. Le dividende, le diviseur, les « − » et les traits de la potence sont affichés, pas saisis. *(choix de Claude)*
- Le premier nombre partagé est le premier chiffre du dividende s'il est au moins égal au diviseur, sinon les deux premiers : le quotient ne commence jamais par 0.
- Chaque produit (au plus 81) est aligné à droite sous le nombre partagé ; chaque reste (toujours un seul chiffre, puisqu'il est inférieur au diviseur) est écrit sous le dernier chiffre du produit, **0 compris** ; le chiffre abaissé se place à sa droite.
- **Chiffre 0 au quotient** : quand le nombre partagé est plus petit que le diviseur, on écrit 0 au quotient et on abaisse le chiffre suivant **sur la même ligne**, sans ligne « − 0 » (ci-dessus : « 0 1 », puis 0 au quotient, puis le 8 abaissé : « 0 1 8 »). C'est la pratique française courante, et l'endroit où les habitudes de classe varient le plus.
- Le **reste final** est le nombre formé par la dernière ligne. Quand le quotient finit par 0 (61 ÷ 6 = 10 reste 1), il n'y a pas de ligne de plus : la dernière ligne est « 0 1 ».

### 5.2 Saisie

- Le curseur avance **dans l'ordre du calcul** : chiffre du quotient, chiffres du produit (de gauche à droite, c'est un résultat de table), reste, chiffre abaissé, puis chiffre suivant du quotient. Pour 618 ÷ 6 : 1, 6, 0, 1, 0, 8, 3, 1, 8, 0.
- Retour arrière sur une case vide ramène à la case précédente de cette séquence ; les flèches parcourent la séquence ; Entrée vérifie, puis passe à la suivante, comme dans les autres posées.
- Le premier chiffre du quotient a le focus au départ.

### 5.3 Vérification et correction

- « Vérifier » colore chaque case : verte si juste, rouge si fausse ou vide. **Une case fausse garde ce que l'enfant a tapé, et le bon chiffre s'affiche en pastille dans son coin** : sans le bon chiffre, une erreur sur le premier chiffre du quotient rendrait toutes les cases suivantes rouges sans montrer où le calcul a dérapé ; sans le chiffre tapé, une case rouge portant le bon chiffre semble juste et marquée fausse. *(révisé après essai, voir §9)*
- Une division compte comme réussie si toutes ses cases sont justes.
- Le corrigé s'écrit « La bonne réponse est 157 ÷ 6 = 26, reste 1 », et la liste des erreurs de l'écran de résultats « 157 ÷ 6 = 26, reste 1 ». Le reste est écrit même quand il vaut 0 : c'est la dernière ligne que l'enfant a remplie.
- Les nombres de ce corrigé et de la liste des erreurs passent par `formatNumber`, comme le veut la règle du dépôt. Les trois autres posées partageant ces deux lignes, elles s'y alignent aussi (« 2 345 + 1 678 = 4 023 »). *(choix de Claude)*

### 5.4 Difficultés et niveaux d'entrée

| Difficulté | Dividende | Diviseur | Exemple affiché | Ouverte dès |
|---|---|---|---|---|
| facile | 2 chiffres, premier chiffre ≥ diviseur (deux étapes) | 2 à 9 | ex : 87 ÷ 4 | CM1 |
| moyen | 3 chiffres | 2 à 9 | ex : 157 ÷ 6 | CM1 |
| difficile | 4 chiffres | 2 à 9 | ex : 7 452 ÷ 6 | CM2 |

- Les niveaux d'entrée sont **un choix de Claude** : le programme fixe le diviseur à un chiffre au CM1 sans taille de dividende ; les 4 chiffres attendent le CM2, comme la multiplication posée garde ses 3 chiffres pour le CM1.
- En moyen et en difficile, **au moins une division sur quatre**, en moyenne, contient un 0 au quotient : sans ce plancher, le cas le plus délicat de la disposition sortirait trop rarement pour être travaillé.
- La division n'existe qu'à partir du CE2 : au CE2, le bouton « Divisions posées » est grisé « dès le CM1 ». Une enfant de CE2 qui veut s'y essayer choisit CM1 sur l'accueil.
- Comme pour les trois autres posées, **les plages sont codées dans `generatePosee`** et `levels.json` ne porte que les niveaux d'entrée. C'est le précédent existant, et non une entorse à la règle « `levels.json` est la seule source des plages » : celle-ci vise les modes chronométrés et la course, qui partagent leurs tirages avec le serveur.

### 5.5 Écrans étroits

- Une division à 4 chiffres dont le quotient en a 4 (9 999 ÷ 2 = 4 999) occupe **9 colonnes** : une pour les « − », quatre pour le dividende, quatre pour le quotient. À la taille actuelle des cases (42 px sous 400 px), il en faudrait plus de 400 : aucune potence difficile ne tient en portrait sur téléphone.
- Les cases de la potence se dimensionnent donc sur la largeur disponible et le nombre de colonnes, **plafonnées à 48 px** : la facile et la moyenne gardent de grandes cases, la difficile rétrécit, et les cases grandissent régulièrement avec l'écran jusqu'à 600 px, où le conteneur s'élargit. La règle des 44 px ne peut pas tenir pour 9 colonnes à 320 px ; l'écart est assumé et documenté, comme pour la bataille navale.
- **Mesure dans le navigateur avant de figer** la taille des cases, à 320, 375 et 390 px et sur ordinateur. Leviers si le résultat est illisible : rendre aux cases les marges du conteneur sous 400 px ; loger les « − » dans la marge plutôt que dans une colonne.
- La hauteur n'est pas bornée : une difficile compte jusqu'à neuf lignes, et l'écran défile verticalement.

### 5.6 Aide « Comment poser ? » *(ajoutée après essai, voir §9)*

- Un bouton « ❓ Comment poser ? » sous la potence, en division seulement, déplie les étapes **appliquées à la division en cours** : je partage (« En 7, combien de fois 3 ? »), je multiplie (le résultat va sur la ligne du −), je soustrais, j'abaisse, la règle du 0 au quotient, et le reste final.
- L'aide ne donne **aucun chiffre de la réponse** : seulement le premier nombre partagé et le diviseur, déjà à l'écran.
- Le panneau reste ouvert d'une division à l'autre tant qu'on ne le referme pas ; le bouton porte `aria-expanded` et `aria-controls`.

## 6. Ce qui change

- **`static/levels.json`** : `posee.division = {easy: cm1, medium: cm1, hard: cm2}`.
- **`levels.go`** : la division rejoint les opérations posées exigées. Nouveau contrôle : un niveau d'entrée de posée doit être un niveau où l'opération existe (une posée de division ouverte au CE1 serait inatteignable, la carte ➗ y étant grisée).
- **`static/app.js`** : le bouton des posées n'est plus masqué en division ; libellés et détails des difficultés ; tirage ; une fonction pure qui calcule la disposition d'une division ; son rendu, sa saisie et sa vérification ; corrigé et liste des erreurs avec le reste.
- **`static/style.css`** : la potence (trait vertical, soulignement du diviseur, cases dimensionnées sur la largeur, case corrigée).
- **`static/sw.js`** : bump de `CACHE_NAME`.
- **`README.md`, `CLAUDE.md`** : la division posée, ses règles d'écriture, ses mesures d'écran.

## 7. Tests

- **Go** (`levels_test.go`) : la table livrée exige la division posée ; une posée inconnue, une posée sans division et une posée ouverte avant son opération sont refusées ; les niveaux d'entrée de la division posée sont épinglés.
- **Front**, vérifié par script dans le navigateur, faute d'outillage de test JS (zéro dépendance) :
  - la disposition calculée est contrôlée **pour tous les dividendes de 10 à 9 999 et tous les diviseurs de 2 à 9**, contre une arithmétique indépendante : quotient et reste justes, chaque produit égal au chiffre du quotient fois le diviseur, chaque reste égal au nombre partagé moins le produit, aucune ligne pour un chiffre 0 du quotient, deux cases jamais au même endroit ;
  - le tirage respecte ses plages et son plancher de 0 au quotient ;
  - parcours complet : bonne réponse, mauvaise réponse avec cases corrigées, écran de résultats ;
  - grisage aux niveaux CE2, CM1 et CM2 ;
  - mesures de largeur aux quatre tailles d'écran.

## 8. Laissé au constructeur

La structure de données de la disposition, le dimensionnement exact des cases (CSS ou calcul), l'ordre des éléments dans le DOM, et les libellés secondaires, dans le respect des règles ci-dessus.

## 9. Révisions après essai (2026-12-07)

L'utilisateur a essayé la potence avant le merge : sur 739 ÷ 3, les cases des produits 12 et 18 étaient marquées fausses et affichaient, en rouge, le bon chiffre. Il ne comprenait ni pourquoi c'était faux, ni ce qu'on attendait sur les lignes du −. Deux décisions de l'utilisateur en découlent :
- **le bouton « Comment poser ? »** (§5.6) explique les lignes du − et les autres étapes ;
- **une case fausse garde le chiffre tapé**, le bon chiffre passant en pastille (§5.3).

La revue finale a confirmé trois défauts, corrigés dans la même passe : le premier chiffre du quotient n'avait pas le focus au premier affichage d'une série (§5.2) ; le bouton Retour du navigateur pouvait ramener une grille d'une autre opération, où « Vérifier » plantait en division, et ramène désormais au choix de la difficulté ; les cases rétrécissaient juste au-dessus de 400 px, les marges n'étant rendues à la potence que sous ce seuil, et le sont maintenant jusqu'à 599 px.
