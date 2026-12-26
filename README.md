# Tank∞

Petit jeu d'arcade : un tank en 2D vu du dessus dans un monde généré à l'infini, qui avance et
esquive d'autres tanks. Zéro dépendance, un seul fichier de code, jouable en double-clic.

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

| Action             | Clavier / souris                    | Tactile                                |
| ------------------ | ----------------------------------- | -------------------------------------- |
| Piloter le tank    | `ZQSD`, `WASD`, flèches             | stick virtuel, moitié gauche de l'écran |
| Viser              | souris                              | stick virtuel, moitié droite           |
| Tirer              | clic gauche maintenu, `Espace`, `J` | stick droit maintenu                   |
| Pause              | `P`                                 | —                                      |
| Son on/off         | `M`                                 | —                                      |
| Recommencer        | `R`                                 | toucher l'écran après la mort          |

La tourelle suit la visée indépendamment de la caisse : on peut fuir dans une direction en tirant
dans une autre.

## Le monde

- **Infini et déterministe.** L'espace est découpé en chunks de 512 px. Chaque chunk (terrain,
  rochers, décor) est généré à la demande à partir d'un hash de ses coordonnées : revenir sur un lieu
  redonne exactement le même décor, sans stocker la carte. Un cache LRU de 72 chunks limite la
  mémoire, et un chunk évincé se régénère à l'identique.
- **Quatre biomes** (sable, steppe, cendre, toxique) répartis par bruit de valeur, plus un relief qui
  module la teinte des tuiles et la densité de rochers. Les rochers sont des obstacles solides : ils
  bloquent les tanks et absorbent les obus.
- **Le danger monte avec la distance.** Chaque tranche de 380 m parcourus augmente le niveau de
  danger : plafond d'ennemis simultanés (5 → 24), points de vie et dégâts des ennemis, et nouvelles
  classes débloquées (sniper, bélier, lourd). Le monde se repeuple en continu autour de
  toi, donc aucun coin n'est jamais « fini ».

## Ennemis

| Classe   | Comportement                                                        |
| -------- | ------------------------------------------------------------------- |
| `grunt`  | approche et arrose à moyenne portée                                 |
| `sniper` | garde ses distances, tir tendu et précis, dégâts élevés             |
| `ram`    | fonce au contact et percute                                         |
| `heavy`  | lent, très résistant, rafale de trois obus                          |

Ils apparaissent hors écran, te poursuivent, se séparent entre eux et se désengagent au-delà de
3 400 px.

## Boucle de jeu

Détruire un tank rapporte des points selon le niveau de danger, et lâche parfois une caisse de soin.
Le meilleur score est conservé en `localStorage`. Le HUD affiche la vie, le score, le danger, la
distance et un radar qui montre les ennemis dans un rayon de 1 900 px.

## Code

```
index.html      page + styles (canvas plein écran)
game.js         tout le jeu : génération, entités, IA, collisions, rendu, audio, entrées
test/smoke.mjs  test de fumée headless (stub de canvas, aucune dépendance)
```

`game.js` est une IIFE sans dépendance externe. Le rendu du terrain passe par des canvas hors écran
mis en cache par chunk, et tous les sons sont synthétisés en WebAudio (aucun asset).

## Tests

```bash
node test/smoke.mjs
```

Le test charge `game.js` dans un DOM simulé et vérifie : démarrage, génération déterministe des
chunks, pause qui fige la simulation, tir à la souris, sticks tactiles, déplacement clavier, dégâts
infligés aux ennemis, mort et redémarrage, bornes du cache et des particules après 40 s de jeu, et
absence de coordonnées NaN envoyées au canvas.

Le rendu visuel et le son ne sont pas couverts par ces tests (ils demandent un navigateur réel).
