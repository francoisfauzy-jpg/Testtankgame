# Tank∞

Petit jeu d'arcade : un tank en 2D vu du dessus dans un monde généré à l'infini, qui avance et
esquive d'autres tanks. Armes à ramasser, véhicules à trouver, trois difficultés. Zéro dépendance,
un seul fichier de code, jouable en double-clic.

## Jouer en ligne

<https://francoisfauzy-jpg.github.io/Testtankgame/>

## Lancer

Double-clique sur `index.html` (aucun serveur requis, aucune dépendance).

Ou, si tu préfères passer par un serveur local :

```bash
python3 -m http.server 8000
# puis http://localhost:8000
```

## Commandes

| Action              | Clavier / souris                    | Tactile                                 |
| ------------------- | ----------------------------------- | --------------------------------------- |
| Piloter le véhicule | `ZQSD`, `WASD`, flèches             | stick virtuel, moitié gauche de l'écran |
| Viser               | souris                              | stick virtuel, moitié droite            |
| Tirer               | clic gauche maintenu, `Espace`, `J` | stick droit maintenu                    |
| Prendre / quitter un véhicule | `E`                        | bouton `E` en bas à droite              |
| Choisir la difficulté | `1` `2` `3` (écran titre)         | boutons du menu                         |
| Pause               | `P`                                 | —                                       |
| Son on/off          | `M`                                 | —                                       |
| Recommencer         | `R`                                 | toucher l'écran après la mort           |

La tourelle suit la visée indépendamment de la caisse : on peut fuir dans une direction en tirant
dans une autre.

## Difficultés

| Mode      | PV joueur | PV ennemis | Dégâts ennemis | Ennemis max | Apparitions |
| --------- | --------- | ---------- | -------------- | ----------- | ----------- |
| Facile    | 140       | ×0,72      | ×0,55          | −2          | plus lentes |
| Normal    | 100       | ×1         | ×1             | référence   | référence   |
| Difficile | 80        | ×1,35      | ×1,45          | +4          | plus rapides |

Le choix est mémorisé en `localStorage` et rappelé à chaque partie.

## Armes

Le canon de base est illimité. Les autres armes se ramassent sur les ennemis détruits ou dans les
caisses de ravitaillement qui apparaissent en explorant ; elles ont des munitions limitées et le
canon reprend la main une fois celles-ci épuisées.

| Arme          | Cadence | Dégâts | Munitions | Particularité                        |
| ------------- | ------- | ------ | --------- | ------------------------------------ |
| Canon         | 6,4/s   | 15     | ∞         | arme par défaut                      |
| Mitrailleuse  | 14/s    | 7      | 80        | très dense, précision moyenne        |
| Fusil         | 1,7/s   | 9×6    | 20        | gerbe de six plombs, courte portée   |
| Roquette      | 1,6/s   | 28     | 14        | explosion de zone (54 px)            |
| Rail          | 1,05/s  | 52     | 12        | traverse jusqu'à 4 ennemis alignés   |

## Véhicules

Des emplacements apparaissent dans le monde (environ un chunk sur quatre, dès 900 px du départ).
On s'en approche et on appuie sur `E` pour embarquer, `E` à nouveau pour revenir au tank. Un
emplacement se réarme après 45 s.

| Véhicule | Vitesse        | Arme                | Encaisse | Notes                                          |
| -------- | -------------- | ------------------- | -------- | ---------------------------------------------- |
| Tank     | 214 px/s       | celle ramassée      | ×1       | seul véhicule qui peut utiliser toutes les armes |
| Jeep     | 322 px/s       | mitrailleuse fixe   | ×1,3     | rapide mais fragile, ignore les caisses d'armes |
| Bateau   | 208 px/s (eau) | celle ramassée      | ×1,1     | 118 px/s sur terre, seul à franchir l'eau      |
| Avion    | 545 px/s       | mitrailleuse fixe   | ×0,55    | 9 s de vol, survole tout, retour auto au tank  |

Les emplacements de bateaux sont posés sur la rive (à moins de 92 px de l'eau) : un tank ne pouvant
pas rouler sur l'eau, un quai flottant serait inatteignable.

## Le monde

- **Infini et déterministe.** L'espace est découpé en chunks de 512 px. Chaque chunk (terrain, eau,
  rochers, décor, emplacements de véhicules) est généré à la demande à partir d'un hash de ses
  coordonnées : revenir sur un lieu redonne exactement le même décor, sans stocker la carte. Un cache
  LRU de 72 chunks limite la mémoire, et un chunk évincé se régénère à l'identique.
- **Quatre biomes** (sable, steppe, cendre, toxique) répartis par bruit de valeur, plus un relief qui
  module la teinte des tuiles et la densité de rochers.
- **~14 % d'eau** sous forme de mares et de bras morts, avec trois profondeurs de teinte. L'eau
  arrête les tanks (joueur comme ennemis) et les obus la traversent : un bateau est à l'abri des
  chenilles mais pas des tirs de la berge.
- **Le danger monte avec la distance.** Chaque tranche de 380 m parcourus augmente le niveau de
  danger : plafond d'ennemis simultanés (5 → 26), points de vie et dégâts des ennemis, et nouvelles
  classes débloquées. Le monde se repeuple en continu autour de toi, donc aucun coin n'est jamais
  « fini ».

## Rendu

Tout est dessiné à la main sur canvas, sans image externe.

- **Terrain** : tuiles de biome, berges sableuses le long de l'eau, grandes taches de relief pour
  casser la grille, touffes d'herbe, cailloux et fissures générés par chunk, rochers facettés en
  trois plans avec ombre portée et contour.
- **Eau** : trois profondeurs de teinte et reflets animés qui suivent la caméra.
- **Engins** : contours sombres, chenilles crantées, rivets, tourelle ombrée et cerclée, sillage du
  bateau, ombre décalée de l'avion, hélice en rotation.
- **Effets** : traînées lumineuses sur les obus, éclair de bouche, fumée des roquettes, halos pulsés
  sur les caisses, anneaux animés sur les quais.
- **Interface** : panneaux translucides, ombres portées sur les textes, jauge de vie avec reflet,
  radar avec balayage et échos par classe d'ennemi, flash rouge à l'impact, étalonnage
  colorimétrique et vignettage.

## Ennemis

| Classe   | Comportement                                                        |
| -------- | ------------------------------------------------------------------- |
| `grunt`  | approche et arrose à moyenne portée                                 |
| `sniper` | garde ses distances, tir tendu et précis, dégâts élevés             |
| `ram`    | fonce au contact et percute                                         |
| `heavy`  | lent, très résistant, rafale de trois obus                          |

Ils apparaissent hors écran, te poursuivent, se séparent entre eux, contournent l'eau et se
désengagent au-delà de 3 400 px.

## Boucle de jeu

Détruire un tank rapporte des points selon le niveau de danger, et lâche parfois une caisse de soin
ou une arme. Le meilleur score est conservé en `localStorage`. Le HUD affiche la vie, le score, le
danger, la distance, l'arme et ses munitions, le véhicule en cours, et un radar qui montre les
ennemis dans un rayon de 1 900 px.

## Code

```
index.html        page + styles (canvas plein écran)
game.js           tout le jeu : génération, entités, IA, collisions, rendu, audio, entrées
test/harness.mjs  DOM simulé (canvas, clavier, pointeur, localStorage) pour les tests headless
test/smoke.mjs    test de fumée : boucle de jeu, entrées, bornes mémoire, absence de NaN
test/features.mjs test des nouveautés : difficultés, armes, véhicules, quais, eau, ravitaillement
```

`game.js` est une IIFE sans dépendance externe. Le rendu du terrain passe par des canvas hors écran
mis en cache par chunk, et tous les sons sont synthétisés en WebAudio (aucun asset).

## Tests

```bash
node test/smoke.mjs
node test/features.mjs
```

Les tests chargent `game.js` dans un DOM simulé et vérifient : démarrage, génération déterministe des
chunks et des quais, pause qui fige la simulation, visée et tir, sticks tactiles, déplacement clavier,
dégâts, mort et redémarrage, bornes du cache et des particules, absence de coordonnées NaN, sélection
et effet des trois difficultés, ramassage et épuisement des armes, explosion de zone, perforation du
rail, vitesse et robustesse de la jeep, retour automatique de l'avion, emplacements atteignables et
couverture d'eau.

Le rendu visuel et le son ne sont pas couverts par ces tests (ils demandent un navigateur réel).
