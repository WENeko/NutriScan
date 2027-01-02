# Roadmap

## Journal des pesées et séances — 2 janvier
- [x] Tiroir à deux onglets, provenance des pesées, édition et suppression avec actualisation des graphiques
- [ ] Tests ciblés, compilation et vérification du parcours mobile
- [ ] Valider les écritures SQLite et la lecture native des séances sur Android — nouvel APK et téléphone nécessaires

## Mise en avant hybride cloud
- [x] Ajouter la carte d’accueil, accès aux catalogues et activation conservant les modèles/cascades
- [x] Vérifier les états, erreurs et sauvegarde : 15 tests ciblés ; carte unique et masquage dans l’aperçu mobile avec profil simulé
- [ ] Valider sur téléphone — prochain APK manuel et appareil nécessaires

## OFF — catalogue mondial par pays
- [x] Dériver les pays et codes ISO-2 depuis les fiches qualifiées du dump mondial
- [x] Publier un manifeste pays avec nom, compte, révision et packs téléchargeables par pays
- [x] Sélectionner et rechercher les pays disponibles dans l’application, avec compte de fiches
- [x] Vérifier les tests du parseur, du pack pays et de la publication du manifeste
- [ ] Exécuter le workflow planifié et vérifier la publication réelle des packs mondiaux

## Hybride cloud — 20 décembre
- [x] Décomposer les ingrédients identifiables uniquement dans le prompt hybride, sans inventer ni compter deux fois
- [x] Résoudre repas et choix depuis les fiches locales, sans sélection ni complétion distante
- [x] Vérifier les tests et la compilation
- [ ] Valider décomposition et délais réels sur Android — nouvel APK et téléphone nécessaires

## Rappels de compléments et médicaments
- [x] Ajouter validation dans le journal depuis les notifications et report unique de 15 minutes
- [x] Vérifier les actions, apports, doublons et écriture atomique ; tests ciblés et compilation validés
- [ ] Valider les actions écran verrouillé et après démarrage à froid — nouvel APK manuel et téléphone nécessaires
- [ ] Ajouter les prises multi-horaires avec dosage individuel, jours ciblés et sauvegarde locale
- [ ] Planifier les notifications Android, pause/suppression et raccourci bibliothèque
- [ ] Tests ciblés et vérification de l’interface
- [ ] Valider réception et redémarrage sur téléphone — nouvel APK et appareil nécessaires

## Ouverture instantanée — demande actuelle
- [x] Afficher immédiatement les données locales, sans attendre Santé Connect ni l’enregistrement de l’objectif du jour
- [x] Accepter les résultats SQLite vides et lire les ingrédients, cartes hebdomadaires et TDEE en local
- [x] Afficher les photos depuis `local_media` avec repli sur leur URL distante
- [x] 53 tests ciblés, compilation et nouveautés validés
- [ ] Vérifier le démarrage et les photos sur Android — nouvel APK et appareil nécessaires

## Notifications de pesée
- [ ] Planifier les rappels Android et actualiser les autorisations ; tests ciblés
- [ ] Vérifier la réception écran verrouillé et après redémarrage — nouvel APK et téléphone nécessaires

## Administration IA — demande actuelle
- [ ] Accordéons fermés, titres épurés et crayon global avec dossiers
- [ ] Crayon local et déplacement tactile des cascades
- [ ] Formats de clés audités, en-têtes personnels sauvegardés et transmis, nouveaux fournisseurs
- [ ] Tests ciblés et vérification sur compte jetable

## Personnalisation de l’accueil — étape 1
- [ ] Ajouter le mode crayon : déplacement tactile/clavier, visibilité, largeur des modules compacts et réinitialisation ; sauvegarde locale par compte, sans dépendance ajoutée
- [ ] Tester la sauvegarde et vérifier le parcours connecté sur mobile ; actualiser les nouveautés et enregistrer les modifications
- [x] Dossiers de cartes (accueil et Évolution) ; vérification tactile sur APK à faire

## Demande actuelle
- [x] Corriger les sorties Gemini tronquées sans inventer de données ; 25 tests ciblés réussis, changelog actualisé ; analyse réelle avec clé personnelle non vérifiée
- [x] Actualiser les cascades conseillées depuis les catalogues officiels gratuits, sans modifier les choix enregistrés
- [x] Corriger le démarrage, les nouveaux doublons Santé Connect et la conversion des nutriments ; changelog actualisé, 208 tests réussis et accueil connecté sans exception
- [ ] Valider le parcours complet d’un repas — compte de test sans IA configurée et caméra absente ; conversion/envoi testés automatiquement, aliment décimal sauvegardé et relu
- [ ] Valider envoi et dédoublonnage réels Santé Connect — appareil Android et nouvel APK nécessaires
- [ ] Corriger les cibles par date dans Évolution/calendrier et la somme hebdomadaire, avec exceptions sans double cyclage des snapshots
- [ ] Ajouter la courbe sportive et l’import historique des sources approuvées, avec permission Android et pagination
- [ ] Mettre à jour le changelog et vérifier calculs/parcours ; validation native sur appareil à réaliser
- [x] Aligner les jauges IQM sur les sommes mesurées partielles, avec couverture par nutriment et score provisoire ; préserver les totaux inconnus dans les bilans et le coach
- [x] Automatiser les descriptions des releases APK et embarquer l’historique cumulé des nouveautés ; 12 tests couvrent versions sautées, fonctionnement hors ligne, acquittement et déclenchement manuel
- [ ] Valider la publication de l’archive et les nouveautés sur APK installé — prochain lancement manuel GitHub Actions et appareil Android nécessaires ; historique précis initialisé à partir de ce premier APK
- [x] Classer les repas éligibles après lecture des séances approuvées avec compte à rebours de 5 secondes, validation et annulation ; préserver les choix manuels
- [x] Remplacer la fenêtre de mise à jour au démarrage par les préférences et un récapitulatif après installation
- [x] Renforcer le coach IQM avec mesures partielles explicites et conseils qualitatifs sans valeurs inventées
- [x] Tests et parcours connecté : repas sauvegardés, classement automatique et annulation relus, réglages sur mobile/ordinateur sans erreur ; séances simulées
- [ ] Valider séances réelles, téléchargement/installation et réponses du coach sur Android — appareil absent et IA non configurée sur le compte de test ; APK manuel nécessaire
- [x] Recomposer le PDF en tableaux paginés avec synthèse et pieds de page ; séparer Télécharger et Partager pour PDF/CSV
- [x] Vérifier téléchargement navigateur PDF/CSV, pagination (3 pages/28 jours), mobile sans débordement, 14 tests et vérification TypeScript
- [ ] Valider le téléchargement natif Android et les bilans connectés — bloqué : aucun appareil/SDK Java disponible, aucun compte correspondant pour la connexion automatique ; nouvel APK manuel nécessaire
- [x] Terminer PDF téléchargeable/partage natif et corriger les tests des bilans ; brancher les pesées antérieures par mesure
- [x] Enrichir le coach existant : arbitrages IQM, classement de portions connues, gain calculé sans nutriments inventés
- [x] Vérifier tests, PDF téléchargé et classement avec données simulées
- [ ] Vérifier le coach connecté et le partage Android — bloqué : aucun compte correspondant au demandeur et aucun appareil Android
- [x] Ajouter bilans Évolution : adhérence par type de jour, corrélations hebdomadaires IQM/composition, CSV et impression
- [x] Tester les calculs et le parcours export avec données simulées ; données absentes laissées vides
- [ ] Vérifier les bilans avec votre compte et vos séances Android — bloqué : connexion automatique sans compte correspondant, aucun appareil Android
- [x] Masquer la distance hors photo et importer l’heure originale de la galerie
- [x] Enregistrer les fenêtres pré/post-effort personnalisables par profil et filtrer les suggestions sur les séances natives approuvées
- [x] Tester les fenêtres et les dates photo : 45 tests ciblés, Paris/Los Angeles ; ouverture publique sans erreur
- [ ] Vérifier sauvegarde IQM et import galerie avec votre compte et séances Android — bloqué : aucun compte correspondant à la connexion automatique, aucun appareil Android
- [x] Aligner les dates et la fenêtre visible de tous les graphiques d’Évolution, sans inventer de pesées
- [x] Afficher les séances sur calories et composition, y compris les jours sans mesure
- [x] Vérifier calendrier, navigation et détail du jour sur mobile/ordinateur avec données simulées ; 138 tests passent, dates Paris/Los Angeles vérifiées
- [x] Fiabiliser le calendrier : pagination repas, état de chargement/erreur et détail actualisé
- [ ] Valider le plan entraînements avec données réelles — bloqué : connexion automatique sans compte correspondant au demandeur et aucun appareil Android disponible
- [x] Étape 3 : bandeau Lun→Dim sur l’accueil, un tap inverse un jour à venir, re-tap revient à la routine
- [x] Étape 2 : bannière « Séance détectée » un jour de repos, confirmation en un tap ou « Garder Repos » (mémorisé pour la journée)
- [ ] Étape 2 sur appareil — bloqué : nouvel APK nécessaire
- [x] Étape 1 : choix ponctuel Entraînement/Repos aujourd’hui, sauvegardé par date locale sans modifier la routine ; recalcul des cibles et retour à la routine (implémentation présente)
- [ ] Tester les dérogations et leur sauvegarde dans l’interface — bloqué : pas de session correspondant au demandeur
- [x] Détecter les jours habituels à partir des séances réelles des sources approuvées, sans compter les pas ni les calories quotidiennes
- [x] Regrouper les réglages : corps, budget/nutrition, santé connectée, préférences, administration IA
- [x] Tester la détection et vérifier les réglages avec des séances simulées (120 tests, dates Paris/Los Angeles, panneaux accessibles sans erreur)
- [ ] Valider la lecture réelle des séances et la sauvegarde connectée — bloqué : aucun appareil Android, SDK/Java ni compte correspondant au demandeur disponible ici ; nouvel APK nécessaire

- [x] Priorité IQM — Option A : moteur pur de qualité nutritionnelle et tests (ratios, profils, contexte sportif, données manquantes)
- [x] Option A : import santé au démarrage et à chaque reprise, délai de 60 s, aucun import concurrent ; lissage sur J-7 à J-1 en dates locales (40 tests ciblés, contrôle Paris/Los Angeles)
- [ ] Validation de l'import réel sur Android — bloqué : aucun appareil Android disponible ; validation connectée indisponible sans compte utilisateur identifié

## Phase suivante
- [x] Persistance des profils IQM et des contextes pré/intra/post-effort (profil indépendant des objectifs caloriques)
- [x] Suggestions sportives confirmables sans modifier les choix manuels (pré 60 min / post 120 min)
- [x] Badges IQM repas/journée et jauges sucres/fibres/saturés avec données partielles explicites ; fibres séparées pour éviter de mélanger les conventions UE/US
- [x] Recalcul à la création et après modification ; conserver les zéros mesurés sans créer de valeurs manquantes
- [ ] Parcours connecté création/modification/profil — bloqué : aucune session ; la connexion automatique ne trouve pas de compte correspondant au demandeur
- [x] Cibles qualitatives par profil (calcul + tests)
- [x] Objectifs du profil affichés sur le tableau de bord ; glucides prioritaires les jours d’entraînement du cyclage

## Travaux précédents

- [x] Désactiver la génération automatique d’APK à chaque commit ; conserver le lancement manuel GitHub Actions et vérifier les déclencheurs
- [ ] Finaliser le plan nutrition hybride cloud : recherche OFF actuelle, catalogue USDA Survey, références uniquement vérifiées et contrôle gnocchi/plats composés

- [x] Résolveur cloud : sélection tolérante (index/ID), cuisson générique acceptée
- [x] Cyclage : puces jours d'entraînement, détection multi-sources, curseurs verrouillables
- [x] Choix rapides pour aliments incertains (ex. viande) + saisie libre, re-résolution officielle
- [x] Réorganiser les réglages (déficit/surplus près du budget)
- [ ] Vérifier ces trois points dans l'appli connectée — bloqué : aucune session utilisateur ici


- [x] Préserver les repas hybrides cloud partiellement résolus et afficher les aliments non résolus et le total partiel
- [x] Améliorer les recherches OFF/USDA sans perdre la cuisson ; fiches vérifiées cloud-only : citron, lentilles, gnocchis (FDC 2708722), endive (SR 168412), Schupfnudeln (provisoire)
- [x] Tester et déployer le correctif hybride cloud

- [x] Remplacer l’appariement hybride cloud par une sélection sémantique de fiches existantes, sans modifier noms/portions ni le cloud classique
- [x] Tester et déployer la sélection et la complétion sans chiffres générés (sélection IA réelle vérifiée ; parcours connecté bloqué sans compte identifié)

- [x] Terminer le switch hybride cloud indépendant et réutiliser la cascade cloud existante
- [x] Ajouter USDA après bibliothèque / CIQUAL / OFF et conserver les listes de micros dynamiques
- [x] Déployer analyze-meal, resolve-usda et complete-micros ; tests de routage/résolution/complétion réussis
- [ ] Vérifier la persistance du switch et une analyse cloud réelle dans l’interface — bloqué : aucune session utilisateur disponible ; connexion dans l’aperçu nécessaire

- [x] Finaliser les tests FoodSeg103 et vérifier le modèle réel sur la photo du plateau (détections incorrectes constatées)
- [x] Intégrer le décodeur ONNX YOLO26l FoodSeg103 et ses masques dans le processus :laya
- [x] Relier les classes, portions estimatives et sélection du détecteur au mode hybride
- [x] Tester les contrats de détection et résolution ; documenter les limites de validation Android
- [ ] Valider l’import et l’analyse dans l’application Android sur Xiaomi 13T Pro — bloqué : aucun appareil Android disponible ici

- [x] Capture en direct via Camera2 natif (LENS_FOCUS_DISTANCE au déclenchement)
- [x] Badge distance sur la photo (caméra + galerie) avec affichage au clic
- [x] Correction manuelle de la distance par l'utilisateur
- [x] Normalisation optique (recadrage vers ~40 cm Nutrition5k) avant inférence ONNX
- [x] Distance Camera2 transmise même sur capteur « uncalibrated » ; masse ≤ 2 g traitée comme inconnue
- [x] MiniCPM-V 4.6 natif (llama.cpp, process :vlm) comme détecteur du mode hybride
- [x] Complétion micronutriments : sources supplémentaires (USDA FoodData Central, Fichier canadien CNF) puis passe IA ciblée sur les seules cases vides
- [x] Badge de source par micronutriment dans le détail du repas (colonne micro_sources, badge dans Détails Santé)
- [x] Accélération GPU Vulkan avec détection de compatibilité et repli CPU automatique
- [x] Prompts de détection compressés : expert (GPU) et court (CPU)

- [x] Étape 4 : calendrier mensuel dans Évolution (routine/exceptions, séances approuvées, calories, pesées, fiche du jour)
- [x] Marqueurs de séances sur calories/macros/poids/masse grasse/masse musculaire, même sans pesée ; axes et zoom communs

## Prochaines étapes
- [x] Confier les APK au gestionnaire Android, notification système et réutilisation du téléchargement ; tests du relais applicatif
- [ ] Vérifier téléchargement écran verrouillé et installation — appareil Android absent ; nouvel APK manuel nécessaire
- [x] Budget hebdomadaire : double repère heure actuelle/fin de journée, horaires de repas et report optionnel ; tests ciblés et vérification visuelle
- [x] Cibles par repas dans les repas du jour, réglages accueil/profil et protéines réunies en g et g/kg ; tests et sauvegarde connectée vérifiés sur téléphone/ordinateur
- [x] File hors-ligne locale photos/textes, reprise manuelle après reconnexion et conservation jusqu’à validation
- [x] Reprise automatique de la file hors-ligne sans écraser un repas en cours ; 10 tests, parcours mobile connecté avec analyse simulée et sauvegarde réelle vérifiés
- [x] Raccourcis applicatifs Android (photo, code-barres, +250 ml), sans dépendance supplémentaire
- [ ] Vérifier les raccourcis par appui long, caméra/scanner et ajout d’eau sur appareil Android — nouvel APK manuel et appareil nécessaires

## Migration SQLite — phase 1 actuelle
- [x] Empêcher la relance du seed réussi au redémarrage/reprise et sur drapeau de réparation ; validation uniquement après succès, 41 tests ciblés réussis
- [ ] Vérifier deux redémarrages après seed réussi sur Android — nouvel APK et appareil nécessaires
- [ ] Couvrir toutes les créations/modifications/suppressions utilisateur par un adaptateur commun, conserver les lectures cloud
- [ ] Rapatrier les lignes complètes et images avec pagination, migration versionnée et erreurs explicites
- [ ] Tests des écritures, suppression, échec cloud/local, concurrence et compilation
- [ ] Valider moteur SQLite et double écriture sur Android — appareil et nouvel APK nécessaires
- [ ] Valider export/restauration SQLite avec images et destination externe avant phase 2

## Regroupement des autorisations Santé Connect
- [x] Réunir lecture, écriture des repas et sources ; conserver les permissions appareil séparées et un renvoi santé
- [ ] Tests ciblés et vérification de l’affichage
- [ ] Valider les demandes natives sur Android — nouvel APK et appareil nécessaires

## Widgets locaux et recherches — demande du 17 décembre
- [ ] Duplication widget SQLite, totaux locaux et file durable indépendante du réseau
- [ ] Recherche tolérante jours précédents et recherche de réglages du profil
- [ ] Tests ciblés et vérification du parcours sur compte jetable
- [ ] Validation native hors ligne sur Android — nouvel APK et téléphone nécessaires

## Catalogues ouverts — automatisation dans le dépôt de l’application
- [ ] Préparer les importateurs CIQUAL, FSVO, USDA, TFDA, NIH DSLD et Open Food Facts, avec provenance et unités explicites
- [ ] Ajouter le workflow planifié, packs versionnés et publication isolée des releases APK
- [ ] Tester normalisation, intégrité et reprise après erreur ; vérifier des sources réelles
- [ ] Publier les premiers packs — nécessite le lancement GitHub Actions et une distribution publiquement accessible
- [ ] Brancher ensuite le gestionnaire mobile multi-sources sur le manifeste publié, sans dépendance Cloud

## Corrections analyse — 26 décembre
- [x] Repli cloud standard sans catalogue, y compris les étapes imposées
- [x] Étapes cloud séparées de Laya et horodatage photo préservé
- [x] Tests ciblés (26 réussis) et contrôle navigateur cloud/local/standard
- [ ] Vérification caméra/galerie native — nouvel APK et téléphone nécessaires

## Biofeedback après repas — 27 décembre
- [x] Saisie 1–5, symptômes et contexte depuis la carte du repas, stockage local
- [x] Associations et badges à partir de 5 repas comparables, rappel facultatif
- [ ] Tests ciblés et vérification du parcours avec un compte simulé
- [ ] Valider SQLite, notification et ouverture du repas sur Android — nouvel APK et téléphone nécessaires

## Partage de repas hors ligne — 29 décembre
- [x] Format compressé, garde-fous et tests ; partage QR, texte et fichier ; import scanner, collage, lien et fichier
- [ ] Caméra, WhatsApp et ouverture de fichier sur Android — nouvel APK et téléphone nécessaires

## Sommeil Santé Connect — 30 décembre
- [x] Import des nuits, stockage local, carte d’accueil, Évolution (poids, calories) et contexte du ressenti
- [ ] Autorisation et lecture réelle du sommeil sur Android — nouvel APK et téléphone nécessaires

## Pilulier — 31 décembre
- [x] Compléments du jour, validation/annulation, lien avec la bibliothèque, forme chimique
- [ ] Validation depuis l’accueil et une notification sur Android — nouvel APK et téléphone nécessaires

## Graphiques corporels — 1 janvier
- [x] Gestionnaire dédié : ordre tactile/clavier, couleurs, courbe/barres et visibilité ; préférences locales par compte
- [x] 11 tests ciblés, compilation et parcours mobile/ordinateur avec mesures simulées ; ordre, masquage, barres, rechargement et réinitialisation vérifiés
- [ ] Vérifier glisser-déposer tactile et persistance native sur Android — nouvel APK et téléphone nécessaires
