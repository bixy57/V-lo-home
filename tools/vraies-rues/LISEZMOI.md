# Rues livrées avec l'appli
Fabrique `public/real/<parcours>.json` pour chaque tracé de `public/routes`, depuis Overture Maps (données OpenStreetMap).

    pip install pyarrow shapely
    for t in buildings/type=building transportation/type=segment base/type=infrastructure base/type=land_use base/type=land base/type=water places/type=place divisions/type=division; do
      python idx.py theme=$t && python get.py ${t##*=}
    done
    python emit.py

Dans `idx.py` : la zone couverte (`B`) et la version d'Overture (`release/…`), à mettre à jour : les anciennes sont retirées au bout de quelques mois.
`tools/apercu.html` (avec `npm run dev`) affiche n'importe quel point d'un parcours et vérifie que rien ne recouvre la route.

## Démo Michael : hauteurs, toits et monuments
`python ign.py` (après `emit.py`, demande aussi Pillow) complète `demo-michael.json` avec les services ouverts de l'IGN (data.geopf.fr, Licence Ouverte) : hauteurs et étages de la BD TOPO, couleurs de toits relevées sur la BD ORTHO, emprises des monuments (`m`), dessinés à la main dans `src/landmarks.ts`.
Les arrêts de la démo (points sur la route, survols) sont dans `src/demo.ts`.
