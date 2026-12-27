import { matchesSearch } from "./tolerant-search";

export type SettingsPage = "identity" | "goals" | "health" | "settings" | "admin";
export const SETTINGS_SEARCH = [
  { page: "identity", label: "Informations corporelles", terms: "taille date naissance âge genre sexe" },
  { page: "identity", label: "Composition corporelle", terms: "poids masse grasse musculaire muscle" },
  { page: "identity", label: "Morphotype", terms: "ecto meso endo" },
  { page: "identity", label: "Objectifs corporels", terms: "poids cible gras muscle" },
  { page: "goals", label: "Mode de calcul des objectifs", terms: "scientifique manuel coach calories budget nutrition" },
  { page: "goals", label: "Métabolisme de Base", terms: "mb bmr mifflin katch tdee" },
  { page: "goals", label: "Objectif corporel", terms: "perte gras maintien maintenance prise muscle" },
  { page: "goals", label: "Niveau d'activité", terms: "sedentaire actif sportif" },
  { page: "goals", label: "Ajustement de phase", terms: "deficit surplus pourcentage calories seche" },
  { page: "goals", label: "Réglages manuels", terms: "proteines glucides lipides macros calories grammes" },
  { page: "goals", label: "Coach nutrition IA", terms: "prompt intelligence artificielle objectifs" },
  { page: "goals", label: "Répartition par repas", terms: "horaires report cibles petit dejeuner dejeuner diner" },
  { page: "goals", label: "Cyclage calorique", terms: "entrainement repos routine semaine coefficients jours" },
  { page: "goals", label: "Profil de qualité nutritionnelle", terms: "iqm hypertrophie force seche endurance sante recomposition fenetres pre post effort" },
  { page: "goals", label: "Nutriments personnalisés", terms: "ajouter modifier supprimer vitamines mineraux" },
  { page: "goals", label: "Mode expert micronutriments", terms: "vitamines mineraux nutriments micro" },
  { page: "health", label: "Synchronisation Santé", terms: "sport calories import activite" },
  { page: "health", label: "Objectif d'hydratation", terms: "eau ml boire" },
  { page: "health", label: "Santé & Mode de vie", terms: "grossesse menopause fumeur athlete" },
  { page: "health", label: "Santé Connect & Sources de données", terms: "autorisations permissions lecture ecriture applications approuvees historique sportif" },
  { page: "settings", label: "Mises à jour", terms: "version apk installation nouveautes" },
  { page: "settings", label: "Rappels de prises", terms: "complements medicaments gelules dosage notifications horaires" },
  { page: "settings", label: "Rappel de ressenti", terms: "biofeedback energie digestion satiete notification repas" },
  { page: "settings", label: "Rappel de pesée", terms: "poids frequence jour heure notification" },
  { page: "settings", label: "Thème d'affichage", terms: "clair sombre systeme mode nuit" },
  { page: "settings", label: "Couleurs de l'application", terms: "personnalisation palette theme" },
  { page: "settings", label: "Autorisations de l’appareil", terms: "camera galerie photos notifications permissions" },
  { page: "settings", label: "Sauvegarde de la base SQLite", terms: "backup export restauration dossier local donnees" },
  { page: "settings", label: "Personnalisation de la carte repas", terms: "boutons actions affichage" },
  { page: "admin", label: "Administration IA", terms: "fournisseurs modeles gemini cle api cascade laya local vlm onnx" },
] satisfies { page: SettingsPage; label: string; terms: string }[];

export const searchSettings = (query: string) => SETTINGS_SEARCH.filter((item) => matchesSearch(`${item.label} ${item.terms}`, query));