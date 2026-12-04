# Vélo Maison

Appli web perso pour rouler sur home trainer connecté (testée pour un Van Rysel D900), depuis Chrome sur Android, Windows ou Mac.

## Fonctions (étape 1)
- Connexion Bluetooth FTMS au home trainer, ceinture cardio Bluetooth en option
- Puissance, cadence, vitesse, fréquence cardiaque, durée, distance
- Mode ERG (puissance imposée) et mode pente (simulation)
- Séances structurées calculées sur ta FTP
- Historique des sorties stocké sur le téléphone
- Simulateur pour tester sans matériel

## Utilisation
Ouvre l'adresse GitHub Pages dans Chrome, puis menu ⋮ > « Ajouter à l'écran d'accueil ».
Le Bluetooth web exige HTTPS (fourni par GitHub Pages) et ne fonctionne pas dans Safari / iOS.

## Développement
```
npm install
npm run dev     # serveur local
npm run build   # build dans dist/
```
Le déploiement se fait automatiquement à chaque push sur `main` (GitHub Actions → Pages).
