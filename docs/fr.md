# Jours de chasse

Savoir où et quand on chasse autour de chez vous, pour planifier vos balades en forêt sans mauvaise surprise. L'intégration calcule, pour chacune de vos zones (une commune, une forêt, les bois derrière la maison), s'il y a chasse aujourd'hui, demain, et quel est le prochain jour de chasse. Elle lit aussi le calendrier en ligne des battues quand l'ACCA, la commune ou l'ONF en publie un.

Les règles suivies sont celles de la France (saison fixée par arrêté préfectoral, jours fériés français).

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Jours de chasse** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** de l'intégration.

- **Saison de chasse** : dates d'ouverture et de fermeture générales, au format jour/mois (`15/09`, `28/02`). Elles changent chaque année et selon le département : reportez celles de l'arrêté de votre préfecture. La date de fermeture est le dernier jour de chasse, inclus.
- **Chasse les jours fériés** : cochée, les jours fériés de la saison (1er et 11 novembre, Noël, jour de l'an…) comptent comme jours de chasse dans toutes les zones.
- **Fuseau horaire** : France métropolitaine par défaut ; choisissez votre département d'outre-mer le cas échéant.
- **Zones 1 à 3** : pour chaque zone, un **nom**, les **jours de chasse** de la semaine (mercredi, samedi et dimanche par défaut ; renseignez-vous auprès de l'ACCA ou de la mairie) et, si vous en avez un, le **calendrier des battues**. Laissez le nom vide pour désactiver une zone.
- **Rafraîchissement des calendriers** : intervalle, en heures, entre deux téléchargements des calendriers en ligne (6 h par défaut).

### Calendrier des battues (facultatif)

Collez l'adresse ICS (iCal) d'un calendrier qui annonce les battues : un agenda Google partagé (**Paramètres de l'agenda** → **Adresse publique au format iCal**), Outlook, Nextcloud, ou un lien `webcal://` publié par une société de chasse. Chaque événement du calendrier devient un jour de **battue** dans la zone, même hors saison (battues administratives). Les événements récurrents et annulés sont pris en compte.

Si le calendrier ne répond plus, l'intégration garde les battues du dernier téléchargement, le signale sur l'appareil (pastille orange) et dans l'état de connexion, puis réessaie toutes les 15 minutes.

## Appareils

Cliquez sur **Découvrir** puis ajoutez les zones. Chaque zone (`Chasse – <nom>`) a quatre fonctionnalités :

| Fonctionnalité                  | Valeur                                                 |
| ------------------------------- | ------------------------------------------------------ |
| Chasse aujourd'hui              | Niveau : 0 pas de chasse, 1 jour de chasse, 2 battue   |
| Chasse demain                   | Même niveau, pour demain                               |
| Jours avant la prochaine chasse | 0 si on chasse aujourd'hui (400 : aucune dans l'année) |
| Prochain jour de chasse         | Texte, par exemple « sam. 13/12 – Battue »             |

Les valeurs sont recalculées chaque minute, le changement de jour se fait à minuit.

## Scènes et tableaux de bord

### Déclencheurs

- **Statut de chasse modifié** : le statut d'une zone pour aujourd'hui change (un jour de chasse commence à minuit, se termine, ou une battue est annoncée pour aujourd'hui). Filtres : la zone et le nouveau statut. Variables : `zone`, `level` (`none`, `hunting`, `driven_hunt`), `level_value`, `previous_level`, `reason`, `next_day`.
- **Battue annoncée** : une nouvelle battue apparaît dans le calendrier en ligne d'une zone. Filtre : la zone. Variables : `zone`, `date`, `date_label`, `days_until`, `title`, `location`, `starts_at`. Le premier téléchargement d'un calendrier sert de référence et n'annonce rien.
- **Ouverture ou fermeture de la chasse** : la saison générale vient d'ouvrir ou de fermer. Variables : `state` (`open`, `closed`), `changes_on` (date de fermeture ou de la prochaine ouverture).

### Actions

- **Vérifier un jour de chasse** : pour une zone et un jour (nombre de jours à partir d'aujourd'hui, ou une date `JJ/MM`, `JJ/MM/AAAA`, `AAAA-MM-JJ`), renvoie `hunting`, `driven_hunt`, `level`, `level_label`, `reason`, `driven_hunt_title`, `next_hunting_day`, `days_until_next` et `next_quiet_day`. Exemple : chaque samedi à 8 h, vérifier la forêt et vous envoyer « battue aujourd'hui, prochain jour calme : … ».
- **Actualiser les calendriers de battues** : télécharge les calendriers tout de suite. Renvoie `downloaded`, `failed` et `upcoming_driven_hunts` (battues des 7 prochains jours).

### Widget

**Jours de chasse** : le statut de chaque zone aujourd'hui, la saison, et les jours de chasse des 7 prochains jours (battues en rouge, avec titre, heure et lieu). Choisissez une zone dans les réglages du widget pour ajouter le prochain jour de chasse et le prochain jour calme. Le bouton **Actualiser** télécharge les calendriers.

## Limites

Les informations sont indicatives : elles dépendent des dates et jours que vous saisissez et des calendriers publiés par des tiers. Des battues peuvent être organisées sans être annoncées. En forêt pendant la saison, portez une couleur vive et respectez les panneaux « chasse en cours ».

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-jours-de-chasse/issues).
