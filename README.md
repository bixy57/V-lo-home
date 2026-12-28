# Vélo Maison

Appli web perso pour rouler sur home trainer connecté (testée pour un Van Rysel D900), depuis Chrome sur Android, Windows ou Mac.

## Fonctions (étape 1)
- Connexion Bluetooth FTMS au home trainer, ceinture cardio Bluetooth en option
- Puissance, cadence, vitesse, fréquence cardiaque, durée, distance
- Sortie libre (aucune puissance visée, la pente de la boucle règle la résistance), mode ERG (puissance imposée) et mode pente (simulation)
- Séances structurées calculées sur ta FTP
- Historique des sorties stocké sur le téléphone
- Simulateur pour tester sans matériel

## Fonctions (étape 2)
- Import d'une trace GPX (Strava, Komoot, Garmin Connect…)
- Pente du parcours envoyée au home trainer, avec un réglage de difficulté
- Vitesse virtuelle calculée à partir de ta puissance, ton poids et la pente
- Mini-carte OpenStreetMap, profil d'altitude, et Street View si tu fournis une clé Google Maps
- Cycliste animé vu de dos par-dessus Street View (pédale à ta cadence), avec les autres joueurs devant toi

### Accueil et parcours

L'accueil montre mon cycliste sur la dernière route roulée (décors dans `public/lieux`, vus par la même caméra que `src/hero.ts`), puis « Rouler seul » et « Rouler ensemble ». Par-dessus, un film muet (sept lieux dessinés et calculés avec Blender) tourne en boucle derrière les boutons (`src/film.ts`, fichiers dans `public/film`) : il se charge après l'accueil, s'arrête dès qu'on roule et se coupe dans Réglages. La musique originale (`src/music.ts`) part au premier toucher et se coupe avec le bouton de l'accueil. La page Parcours cherche par mot ou par distance, garde les derniers parcours en tête et range le reste par région. La règle « facile, moyen, dur » est dans `src/places.ts`.

### Prêt à rouler
Le gros bouton de l'accueil enchaîne tout (`src/ready.ts`) : choix du home trainer, micro et caméra, puis la sortie libre, qui part au
premier coup de pédale. Le navigateur impose ses propres fenêtres, et Chrome redemande le home trainer à chaque ouverture de l'appli.
Au premier lancement, deux questions seulement : poids et habitude du vélo (la FTP est estimée, à affiner par le test).

### Plusieurs personnes sur le même appareil
Mon profil > « Changer de personne » (`src/quiroule.ts`). Chacun a sa FTP, son personnage, ses plans et ses sorties ; dès qu'il y a deux
profils, l'appli demande « Qui roule ? » à l'ouverture. La première personne garde les noms de stockage d'origine, les autres sont rangées
à part (`src/profils.ts`, avec la liste des réglages communs à l'appareil : tout nouveau réglage est personnel, sauf s'il y est ajouté).

### Écran de roulage sur téléphone
Seuls restent la vitesse, le cardio, les watts, la cadence et la pente (et ta place en course). Touche ces compteurs ou l'icône
en bas à droite pour tout afficher (modes, carte, profil, détails) ; l'écran se replie seul après 12 secondes, ou en touchant la route.
« … » > Tous les compteurs les garde ouverts. La télé et les messages du groupe sont aussi dans « … ».

### Changer d'appli pendant une séance (Android)
Android endort Chrome peu après qu'on l'a quitté. L'appli joue un son de fond inaudible pour l'éviter (menu « … » > Rester actif
en arrière-plan) et propose une fenêtre flottante. Si le téléphone coupe quand même, tout se rebranche au retour, et une séance
interrompue est proposée à la réouverture (copie toutes les 10 s, base IndexedDB `velo-maison-en-cours`).

### Obtenir une clé Google Maps (pour Street View)
1. Va sur https://console.cloud.google.com/ et crée un projet.
2. Active « Maps JavaScript API » (APIs & Services > Library).
3. Crée une clé (APIs & Services > Credentials > Create credentials > API key).
4. Restreins-la : « Websites » avec `https://bixy57.github.io/*`, et « Maps JavaScript API » uniquement.
5. Colle-la dans l'appli : menu « … » > Clé Google (ou Réglages > Street View, carte et thème).

## Fonctions (étape 3)
- Export de chaque sortie en fichier .fit (bouton « ⇪ Garmin » dans l'historique)
- Sur Android, le bouton ouvre le menu de partage : choisis Garmin Connect, sinon le fichier est téléchargé
  et s'importe sur https://connect.garmin.com/modern/import-data

## Vraies rues en 3D
- Sur un parcours, le monde 3D reprend les vrais bâtiments, rues, passages piétons, feux, lampadaires, bois, champs et cours d'eau de la carte, et le vrai relief
- Mairies, gares, casernes, gendarmeries, stations-service, écoles et commerces sont placés au bon endroit avec leur enseigne ; panneau d'entrée au nom de la commune
- Repères : plaques des rues, églises avec clocher et horloge, nom et altitude des cols à leur passage. Si ton point de départ est enregistré (« Depuis chez moi »), ta maison porte un panneau « Chez moi » : sa position reste dans le navigateur, elle n'est ni publiée ni envoyée au groupe ou à la télé
- La carte ne donne ni les façades ni les couleurs : leur style est inventé, selon la région et la taille du bâtiment
- Les rues des parcours livrés sont dans `public/real` ; pour les autres (GPX, « Depuis chez moi »), elles viennent d'OpenStreetMap par Overpass pendant que tu roules, puis restent en cache
- Menu « … » > Décor des parcours : « Vraies rues » ou « Paysage inventé »
- Données © contributeurs OpenStreetMap (ODbL) et Overture Maps ; IGN (BD TOPO, RGE ALTI, BD ORTHO, Licence Ouverte) pour « Démo Michael » ; relief Mapzen, EU-DEM

## Bibliothèque et plans
- Parcours tout prêts en Lorraine et dans les Vosges (Ballon d'Alsace, Schlucht, Donon, Planche des Belles Filles, Nancy–Toul, 10 km de Nancy, Metz–Pont-à-Mousson, Côtes de Meuse…), uniquement sur routes revêtues : Cuvry et les Vosges sont livrés avec l'appli, les autres sont calculés à la demande par BRouter puis gardés en cache
- 16 séances (récup, endurance, tempo, sweet spot, seuil, over-under, VO2max, sprints, force/vélocité, test FTP)
- « Mon plan » en quatre questions (but, jours, temps, durée), `src/planfacile.ts` : trois semaines qui montent, une semaine légère avec test FTP, deux séances dures au plus par semaine et jamais deux jours de suite
- Le plan s'adapte : ressenti après la séance (−4 % / +2 % sur les efforts à venir), version douce, changement de jour, et il attend après une absence (les plans sur épreuve gardent leur date et peuvent être refaits)
- 4 plans tout faits ; une séance du plan est cochée automatiquement quand tu la termines à 80 % ou plus, sinon l'appli demande si elle compte

## Plans sur objectif
Inspirés de la logique de TriCoach : formats triathlon S / M / 70.3 / Ironman (partie vélo) et cyclosportives 100 / 150 / 180 km.
- Tu donnes la date, le temps vélo visé, la distance et le dénivelé, tes séances par semaine et ton volume au pic
- L'appli calcule la puissance moyenne nécessaire (modèle physique), la compare à ce que ta FTP permet de tenir sur cette durée
  et affiche un verdict : Déjà à portée, Atteignable, Ambitieux ou Hors de portée
- Le plan suit une périodisation à la Friel : Fondamentale 1-3, Spécifique 1-2, Pré-compétition, Affûtage, semaine de course,
  avec une semaine allégée toutes les 4 semaines ; les blocs « allure course » sont calés sur la puissance visée

## Rouler ensemble
- « Rouler maintenant » crée un groupe : lien, QR code ou code à 6 caractères à envoyer, salon d'attente. Chacun touche « Je suis prêt » : quand tout le monde l'a fait, ça part tout seul. L'organisateur peut partir sans attendre les autres
- « Prévoir une sortie » fixe un jour et une heure : le départ est automatique, et l'organisateur peut l'avancer
- Un invité ouvre le lien, donne son prénom, son poids, sa taille et son âge, associe son home trainer et touche « Je suis prêt » ; un retardataire arrive à hauteur du groupe. Sur Android, un lien ouvert ailleurs que dans Chrome propose d'y passer
- « Inviter un proche » : on remplit sa fiche à sa place, il ouvre le lien et touche « C'est moi ». La fiche voyage après le « # » du lien, que le navigateur n'envoie à aucun serveur (`src/pals.ts`)
- « Mon personnage » (`src/character.ts`) : une tenue complète en un toucher (maillot, vélo, lunettes, gants, cheveux) ou pièce par pièce, et un portrait choisi dans la galerie. Le portrait est réduit sur le téléphone et passe aux membres du groupe par le canal du moment ; rien n'est enregistré en ligne (`src/faces.ts`)
- Un groupe est privé : la base ne donne aucune liste, il faut le lien ou le code (`event_by_code`). Elle est effacée 24 h après le départ, trace et résultats compris. Une trace personnelle, ou une boucle « Depuis chez moi », part en ligne sans ses 300 premiers et derniers mètres
- Quand quelqu'un avec qui on a déjà roulé ouvre un groupe « Rouler maintenant », l'appli propose « Rejoindre » d'elle-même, sans lien : chaque appareil donne une clé aux membres de ses groupes, la base n'en a que l'empreinte (`my_events`)
- Pendant une sortie de groupe, les modes, les séances et les autres parcours sont verrouillés : on reste tous sur la même route jusqu'à « Terminer »
- On supprime une sortie depuis la liste, seulement sur l'appareil qui l'a créée : sans compte, il garde une clé secrète et la base n'en a que l'empreinte (`supabase/migrations/`)
- En groupe, la caméra recule pour garder à l'image celui qui roule à côté ou juste derrière, chacun a un maillot différent, et le bandeau donne la distance (« Marie est 40 m derrière »)
- « Rester groupés » rapproche les cyclistes à l'écran sans toucher à la puissance ni à la résistance
- « Faire une séance » : les mêmes blocs au même moment pour tout le monde, chacun à ses watts selon sa FTP ; un retardataire prend la séance en cours
- Appel entre les membres du groupe : une fois prêt, l'appli demande « Veux-tu appeler ? », puis avec ou sans visio, sans sonnerie. Les visages sont dans le salon, sous les compteurs sur la route, et sur la page télé ; la caméra se coupe d'un bouton. La voix et l'image vont directement d'un appareil à l'autre ; si le réseau bloque cette liaison, elles passent après 4 s par le canal Supabase du groupe, en plus léger et sans rien stocker (`src/relay.ts`)
- Son de l'appel : un seul micro ouvert à la fois ; un micro qui ne capte rien est relancé tout seul, puis signalé des deux côtés ; « Je n'entends pas » relance le son sur les deux téléphones. Le Diagnostic dit ce que chacun capte et reçoit (`src/call.ts`)
- Le départ se cale sur l'heure du site, pas sur l'horloge du téléphone (`src/clock.ts`). Un seul onglet à la fois peut être dans un groupe
- En cas de coupure réseau, la sortie continue et la connexion se rétablit seule

## Course
- « Faire une course », sur l'accueil : circuit (tes dernières boucles, ceux de l'appli, ou n'importe quel parcours avec « Autre parcours »), 3, 8 ou 19 coureurs virtuels, trois niveaux par rapport à ta FTP, départ en grille, peloton groupé jusqu'au dernier kilomètre puis chacun à son vrai niveau (à « Serré », le meilleur est 10 % plus fort que toi), classement à l'arrivée
- Le peloton se lâche à la pédale : chacun tient environ 10 % au-dessus de son niveau, puis craque ; le meilleur part en dernier, et ils reviennent quand tu relâches
- Avec le home trainer ou en simulation (boutons moins et plus, ou flèches du clavier, pour l'effort)
- En sortie libre, séance ou ERG, des compagnons roulent avec toi (nombre réglé dans Parcours › Partenaires virtuels)

## Météo en direct
- Sur un vrai parcours, le ciel, la pluie, la neige, le brouillard et la hauteur du soleil sont ceux du lieu, au moment où tu roules ; la neige au sol dépend de l'altitude
- Hors parcours : météo de ton point de départ, sinon du dernier vrai parcours, sinon de Cuvry
- Le vrai vent et la vraie température comptent dans la vitesse, pour toi et pour les coureurs virtuels (à couper dans Réglages › Vent et météo)
- Menu « … » > Météo pour choisir un temps à la main
- Données : [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0), gratuit pour un usage non commercial, sans clé ; positions arrondies à environ 1 km

## Mode histoire
« D'Iron Bar à Ironman » (`src/histoire.ts`, images dans `public/histoire`) : une cinématique, un chapitre de 20 minutes en % de la FTP sur la boucle de Cuvry, une scène de fin et un maillot à gagner. Le chapitre 2 est un combat de boss (`src/boss.ts`) de Völklingen à Saarlouis : quatre attaques à tenir et un sprint, réglés sur la FTP ; chaque défaite rend la revanche un peu plus facile. Un chapitre s'ouvre quand le précédent est réussi. Le héros porte le prénom enregistré sur l'appareil : aucun nom dans le code.

## Lièvre
- Sur un parcours, « Suivre un lièvre » place devant toi un coureur en jaune qui tient une allure fixe en W/kg, réglable pendant la sortie
- Il peut t'attendre quand tu décroches

## Strava
- Envoi automatique en fin de sortie : Appareils › Strava. Strava demande un abonnement et une application à ton nom (https://www.strava.com/settings/api, domaine du rappel : `bixy57.github.io`)
- L'identifiant et le code secret restent dans le navigateur ; ne les mets jamais dans ce dépôt
- Sans abonnement, « Envoyer sur Strava » enregistre le .fit et ouvre la page d'import de Strava
- Strava changera l'adresse de son API le 1er juin 2027 : à mettre à jour dans `src/strava.ts`

## Sur la télé
- Ouvre `https://bixy57.github.io/V-lo-home/tv` dans le navigateur de la télé, ou d'un ordinateur branché en HDMI
- Dans l'appli, touche l'icône télé et tape le code affiché (ou vise le QR code)
- La télé dessine le parcours et les compteurs ; le téléphone garde le Bluetooth et peut couper sa 3D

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

## Essais automatiques
`npm run build && npm test` (Playwright, dossier `tests/`) : home trainer, tapis et ceinture simulés, deux téléphones, télé et faux serveur,
sans rien demander à Internet. GitHub les lance sur chaque modification proposée et avant chaque mise en ligne : si l'un échoue, rien n'est publié.
