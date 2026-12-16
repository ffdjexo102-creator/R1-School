# Les muscles du corps humain

Présentation 3D interactive en français. Une seule scène Three.js : la caméra voyage dans un
atlas anatomique réel, du corps entier jusqu'au sarcomère, sans jamais changer de scène.

11 chapitres · modèle de 218 muscles · transitions caméra réversibles · interface minimale.

## Ouvrir le deck

Le modèle `.glb` est chargé par `fetch` : il faut un petit serveur local, pas un double-clic sur
`index.html`.

```powershell
cd "sultan-ps\muscles-du-corps"
python -m http.server 8000
```

Puis ouvrir <http://localhost:8000>. Aucune installation, aucun build. Une connexion internet est
nécessaire pour Three.js, GSAP et les polices (CDN) ; le modèle est local.

## Commandes

| Action | Commande |
|---|---|
| Chapitre suivant | clic sur le fond, `→`, `Espace`, bouton `›` |
| Chapitre précédent | `←`, bouton `‹` |
| Premier / dernier | `Origine` / `Fin` (Home / End) |
| Plein écran | `F` ou le bouton plein écran |
| Aide | `?` ou le bouton `?` |
| Fermer l'aide | `Échap` |
| Lien direct | `#1` à `#11` (le numéro du chapitre) |

La barre de progression, le compteur et le lien `#` se mettent à jour à chaque passage. Le retour
en arrière rejoue exactement l'état précédent : la position de caméra, la rotation du modèle,
l'opacité du corps et le niveau d'exploration (faisceau → fibre → sarcomère → coupe) sont des
valeurs de chapitre, pas des animations cumulatives.

## Chapitres

1. Le système musculaire — le corps entier, six repères.
2. Le haut du corps — épaules, poitrine, bras.
3. La poussée — pectoraux, deltoïdes, triceps.
4. La traction — le dos, de profil arrière.
5. Muscle par muscle — arrêt sur le pectoral, le deltoïde, le biceps, le triceps.
6. Le bas du corps — quadriceps, mollets, tibial antérieur.
7. À l'intérieur d'un muscle — faisceau et fibres.
8. L'échelle — une fibre, ses myofibrilles.
9. La contraction — le sarcomère, actine et myosine.
10. Hypertrophie et atrophie — la coupe d'une fibre qui grossit ou fond.
11. De quoi un muscle a besoin — protéines, glucides, eau, repos.

Les chapitres 7 à 10 sont des **schémas** procéduraux, imbriqués dans le biceps réel et étiquetés
`schéma`. Ils expliquent un mécanisme ; ils ne prétendent pas être des coupes histologiques.

## Structure

```
muscles-du-corps/
  index.html            # coquille, données des chapitres (#deck-data), aide, dock
  deck.css              # identité, mise en page, annotations, responsive
  deck.js               # scène, modèle, micro-schémas, caméra, navigation
  assets/models/        # GLB, carte des muscles, notice d'attribution
  SOURCES.md            # sources des affirmations, chapitre par chapitre
  ASSETS.md             # inventaire, licences, crédits
  README.md
```

## Crédits et licence

Le modèle anatomique est dérivé de **Z-Anatomy** et de **BodyParts3D**, distribué sous
**CC BY-SA 4.0**. Les crédits complets et les modifications à signaler sont dans
`assets/models/ATTRIBUTION.txt` et `ASSETS.md`. Toute redistribution du modèle doit rester en
CC BY-SA 4.0, avec les mêmes crédits.

Three.js (MIT), GSAP (licence standard), Newsreader / Archivo / IBM Plex Mono (SIL OFL).

## Plein écran

Le navigateur n'autorise le plein écran que si la page est bien au premier plan. Si vous
regardez le deck dans un aperçu intégré (iframe), le bouton ouvre automatiquement la
présentation dans un nouvel onglet : appuyez ensuite sur `F`. Si le navigateur refuse la
commande, un message en français l'indique en bas de l'écran.

## Limites connues

- Modèle masculin adulte uniquement ; pas de variante féminine ni de variation morphologique.
- L'écorché laisse apparaître le crâne, les dents et les tendons à courte distance : c'est
  volontaire, ce n'est pas un rendu médical.
- Les schémas du monde micro sont approximatifs et non validés par un anatomiste.
- Contenu pédagogique, pas un avis médical.
- Testé sur Chromium à 1440 × 900 ; le rendu 3D demande WebGL.
