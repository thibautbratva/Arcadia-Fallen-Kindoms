# Arcadia FK : accès mixte, même lobby et mêmes équipes

Décision : joueurs Java officiels et joueurs avec compte invité Arcadia dans le même match. Première recette cible : client Java 1.8.9, Lisière, sur une copie de la 141 en boucle locale. Ne pas modifier, arrêter ou ouvrir le serveur existant. Ne pas déployer sur Internet.

## État observé

Le garde privé Lisière exige une session officielle, le protocole 47 et un UUID du roster. ArcadiaProxy conditionne aussi son initialisation et ses transferts au mode en ligne. Basculer simplement online-mode=false fermerait les transferts existants en plus de supprimer la vérification globale d'identité.

AuthMe actuel ne s'installe pas sur Panda 1.8.8/Java 8. Piste à tester : authentification dans un lobby moderne en amont et translation du protocole 47 ; le serveur de jeu historique reste privé. Source : https://github.com/AuthMe/AuthMeReloaded ; https://docs.papermc.io/velocity/security/

## Contrat de la copie de test

- Le proxy doit établir si le joueur arrive par vérification de session Mojang ou par compte invité Arcadia authentifié. En cas d'échec ou d'incertitude sur un compte officiel réservé, refuser la connexion et ne jamais retomber en invité.
- Préinscrire les invités pour la recette ; pseudo et identité stables propres à Arcadia, jamais automatiquement liés par pseudo à un UUID officiel. Refuser les collisions sans tenir compte de la casse. Comptes staff et hôte de la recette : officiels uniquement. Les invités participent, sans héritage de droits, inventaire ou statistiques d'un compte existant.
- Le lobby d'authentification est une étape avant le lobby de jeu commun. Bloquer les transferts sans identité vérifiée et sans autorisation de match. Le service de roster utilise l'identité authentifiée et non un simple nom client.
- Conserver les protections backend : boucle locale, forwarding compatible avec Panda et secret de la copie, aucun accès direct. Ne pas relâcher le garde de la recette officielle pour ajouter un mode invité : créer une recette distincte et désactivée par défaut.
- Pas de demande d'identifiants Microsoft ou de distribution de client modifié. Pas de secrets dans les journaux.

## Critères à mesurer avant toute ouverture

1. Une vraie session officielle garde son UUID et rejoint Lisière depuis le lobby commun.
2. Deux invités distincts, dûment authentifiés, entrent dans le même match, reconnectent avec leur propre identité, puis la partie arrive à une victoire.
3. Vérifier les refus : compte non inscrit, authentification absente, pseudo officiel réservé (y compris casse différente), accès direct au backend et droits hôte/admin pour un invité.
4. Si proxy ou service d'authentification est indisponible : pas de transfert et aucune réutilisation de la session d'un autre joueur.
5. Le profil de recette d'origine et son intégrité restent inchangés.

État : inspection et conception uniquement. Aucun composant ajouté et aucune partie mixte lancée.
