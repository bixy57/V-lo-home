# Rues livrées avec l'appli
Fabrique `public/real/<parcours>.json` pour chaque tracé de `public/routes`, depuis Overture Maps (données OpenStreetMap).

    pip install pyarrow shapely
    for t in buildings/type=building transportation/type=segment base/type=infrastructure base/type=land_use base/type=land base/type=water places/type=place divisions/type=division; do
      python idx.py theme=$t && python get.py ${t##*=}
    done
    python emit.py

Dans `idx.py` : la zone couverte (`B`) et la version d'Overture (`release/…`), à mettre à jour : les anciennes sont retirées au bout de quelques mois.
`tools/apercu.html` (avec `npm run dev`) affiche n'importe quel point d'un parcours et vérifie que rien ne recouvre la route.
