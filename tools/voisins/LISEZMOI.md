# Décor des pays voisins
Fabrique `public/zones/<zone>/` : le décor de l'autre côté de la frontière, là où l'IGN s'arrête. Aujourd'hui, la Sarre de la frontière à Sarrelouis et Sarrebruck.
Les cases couvrent toute la région : ne jamais y découper un parcours personnel, le dépôt est public.

    pip install pyarrow shapely
    for t in buildings/type=building transportation/type=segment base/type=infrastructure base/type=land_use base/type=land base/type=water places/type=place divisions/type=division divisions/type=division_area; do
      python idx.py theme=$t && python get.py ${t##*=}
    done
    python emit.py

Zone et version d'Overture : dans `idx.py`. Autre pays : `ZONE` et `COUNTRY` dans `emit.py`, puis `ZONES` dans `src/voisins.ts`.
`FIX` et `EXTRA` dans `emit.py` : bâtiments repris un par un. Lieux dessinés à la main : `src/sarre.ts`.
Photos du sol : service gratuit du LVGL (geoportal.saarland.de), chargées en direct par l'appli.
