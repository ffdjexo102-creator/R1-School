# Assets

Deck : `sultan-ps/muscles-du-corps/`
Inventaire arrêté le 18 novembre 2026.

## Fichiers téléchargés

| Fichier | Rôle | Auteur | Licence | Source | Modifications |
|---|---|---|---|---|---|
| `assets/models/full-body-male-mobile.glb` (2,43 Mo) | Atlas anatomique : 218 muscles nommés, squelette, tissu conjonctif, muscles de la tête, des mains et des pieds | Kousaku Okubo (géométrie BodyParts3D), Gauthier Kervyn (Z-Anatomy), Marcin Zielinski et contributeurs | **CC BY-SA 4.0** | Dépôt `slfresh/fitmitwith-anatomy-atlas`, dérivé de `Z-Anatomy/Models-of-human-anatomy` | Aucune modification géométrique. Les matériaux sont remplacés à l'exécution par la palette du deck ; aucune texture n'est utilisée. |
| `assets/models/full-body-map.json` (70 Ko) | Carte des 218 régions : identifiant, côté, groupe, couche, nom source | idem | **CC BY-SA 4.0** | idem | Aucune. Sert de documentation ; le deck lit les métadonnées inscrites dans le GLB. |
| `assets/models/ATTRIBUTION.txt` | Notice d'attribution et de modifications du modèle, copiée telle quelle | idem | **CC BY-SA 4.0** | idem | Aucune. |

Liens :

- Modèle et carte : <https://github.com/slfresh/fitmitwith-anatomy-atlas>
- Z-Anatomy : <https://github.com/Z-Anatomy/Models-of-human-anatomy>
- Licence du modèle : <https://creativecommons.org/licenses/by-sa/4.0/>
- Géométrie d'origine BodyParts3D : <https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html>
- Licence d'origine : <https://creativecommons.org/licenses/by-sa/2.1/jp/>

### Crédits à conserver (texte demandé par les ayants droit)

> « Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0 »
> Auteurs : Kousaku Okubo (modèle original BodyParts3D), Gauthier Kervyn (design, 3D, anatomie),
> Marcin Zielinski (extension Blender) et les contributeurs nommés dans la licence amont.

> « BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan »

Le texte complet, y compris la ligne de crédit actuelle de la DBCLS, se trouve dans
`assets/models/ATTRIBUTION.txt`.

**Partage à l'identique.** Le modèle, sa carte et la notice sont sous CC BY-SA 4.0. Si vous
redistribuez ces fichiers — modifiés ou non — vous devez conserver la même licence, créditer les
auteurs ci-dessus et signaler les modifications. Le code du deck, les textes et la mise en page ne
sont pas couverts par cette licence.

## Construit dans le code (aucun fichier externe)

| Élément | Où | Nature | Étiquette affichée |
|---|---|---|---|
| Faisceau, gaine, fibres | `deck.js`, `buildMicro()` | Schéma en primitives Three.js ; proportions approximatives | `schéma` |
| Fibre, myofibrilles, striations | `deck.js`, `buildMicro()` + `striationTexture()` | Schéma ; la striation est une texture procédurale canvas | `schéma` |
| Sarcomère : disques Z, actine, myosine, titine, têtes, ligne M | `deck.js`, `buildMicro()` | Schéma mécanique, pas un modèle moléculaire | `schéma` |
| Coupe de fibre : myofibrilles, noyaux, cercle de référence | `deck.js`, `buildMicro()` | Schéma d'hypertrophie/atrophie | `schéma` |
| Lumière, ombre de contact, palette | `deck.js` | Rendu temps réel | — |

Les schémas ne sont pas issus d'un microscope ni d'une reconstruction 3D : ils illustrent un
mécanisme. Le mot `schéma` est visible sur chaque chapitre concerné.

## Bibliothèques et polices

| Élément | Version | Licence | Chargement |
|---|---|---|---|
| Three.js | 0.187.0 | MIT | jsDelivr, import map |
| GSAP | 3.15.1 | Licence standard GSAP (gratuite pour cet usage) | jsDelivr, UMD |
| Newsreader | variable | SIL Open Font License | Google Fonts |
| Archivo | variable | SIL Open Font License | Google Fonts |
| IBM Plex Mono | 400/500 | SIL Open Font License | Google Fonts |

Aucune image bitmap, vidéo, texture téléchargée, HDRI ou modèle supplémentaire n'est utilisé.

## Vérifications

- GLB chargé dans Chromium via le serveur local : `deck.muscles.size === 218`.
- 256 maillages au total (218 muscles + squelette + tissu conjonctif + muscles de la tête,
  des mains et des pieds), 133 125 triangles, aucun skin ni animation.
- Aucune erreur console ni requête 404 au chargement.
- Le modèle est un **écorché masculin adulte**, sans variante féminine dans ce deck.
