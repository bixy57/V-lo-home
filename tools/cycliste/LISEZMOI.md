# Sculpter le cycliste

`sculpte.ts` décrit le corps par des volumes fondus (muscles, maillot, casque, chaussures…), le maille en deux
finesses et écrit `src/riderbody.ts`. À relancer après un changement de forme, ou de cotes et de pose de repos
dans `src/riderpose.ts` :

    npm i --no-save meshoptimizer
    npx esbuild tools/cycliste/sculpte.ts --bundle --platform=node --format=esm --external:meshoptimizer --outfile=node_modules/.sculpte.mjs
    node node_modules/.sculpte.mjs

Les couleurs et motifs de la tenue se peignent dans l'appli (`paintKit`, `src/rider3d.ts`) : pas besoin de relancer l'outil.
