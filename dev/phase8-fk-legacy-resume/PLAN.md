# Reprise legacy : plan et preuve
1. Exécuter un joueur synthétique sur PandaSpigot/Velocity isolés. Le candidat de base doit manquer le contrôle natif.
2. Ajouter un point de commande console validant une autorisation JVM locale, plus le stockage et la lecture PauseStore en Java 8. Conserver tous les contrôles du candidat.
3. Enregistrer et arrêter proprement, sceller le monde et la pause, puis reprendre dans un autre processus.
4. Vérifier la connexion, les données du monde, le même inventaire, l’horloge et le contrôle de replay pour 1.7.10 et 1.8.9.
Ports contrôlés en boucle locale : 30001 et 35972. Dossiers de sortie distincts. Aucune prod et aucun déploiement.
