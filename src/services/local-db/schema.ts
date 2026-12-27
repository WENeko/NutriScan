/**
 * Schéma SQLite initial (Version 1) pour NutriScan local-first.
 * Miroir exact des structures relationnelles pour garantir l'étanchéité hors-ligne.
 */

export const SCHEMA_VERSION = 4;

export const LOCAL_USER_ID = "00000000-0000-0000-0000-000000000001";

export const SQL_INIT_STATEMENTS = `
-- Configuration SQLite
-- Native open configures WAL and foreign keys outside transactions.

-- 1. Profil utilisateur local unique
CREATE TABLE IF NOT EXISTS local_profile (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  email TEXT,
  gender TEXT,
  age INTEGER,
  height_cm REAL,
  date_of_birth TEXT,
  activity_level TEXT,
  bmr REAL,
  bmr_method TEXT,
  morphotype TEXT,
  goals_mode TEXT DEFAULT 'scientific',
  mass_gain_phase TEXT,
  phase_adjust_mode TEXT DEFAULT 'auto',
  phase_adjust_value REAL DEFAULT 0,
  target_weight_kg REAL,
  target_body_fat_percent REAL,
  target_muscle_mass_kg REAL,
  goals TEXT NOT NULL DEFAULT '{}',
  calorie_cycling TEXT NOT NULL DEFAULT '{}',
  meal_targets TEXT,
  sport_preset TEXT DEFAULT 'santé',
  sport_allowed_sources TEXT NOT NULL DEFAULT '[]',
  custom_nutrients TEXT NOT NULL DEFAULT '{}',
  custom_charts TEXT NOT NULL DEFAULT '[]',
  micro_overrides TEXT NOT NULL DEFAULT '{}',
  routing_config TEXT NOT NULL DEFAULT '{}',
  selected_ai_provider_id TEXT,
  selected_ai_model TEXT,
  ai_coach_prompt TEXT,
  is_athlete INTEGER DEFAULT 0,
  is_menopausal INTEGER DEFAULT 0,
  is_pregnant INTEGER DEFAULT 0,
  is_smoker INTEGER DEFAULT 0,
  expert_mode INTEGER DEFAULT 0,
  lovable_ai_enabled INTEGER DEFAULT 1,
  last_weighin_date TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 2. Repas et analyses
CREATE TABLE IF NOT EXISTS local_meals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  meal_name TEXT,
  image_url TEXT,
  total_calories REAL DEFAULT 0,
  total_proteins REAL DEFAULT 0,
  total_carbs REAL DEFAULT 0,
  total_fats REAL DEFAULT 0,
  peri_workout TEXT DEFAULT 'none',
  workout_context_locked INTEGER DEFAULT 0,
  is_confirmed INTEGER DEFAULT 1,
  is_favorite INTEGER DEFAULT 0,
  source TEXT DEFAULT 'manual',
  model_used TEXT,
  confidence_score REAL,
  capture_distance_m REAL,
  parent_meal_id TEXT,
  raw_ai_analysis TEXT,
  raw_text_input TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 3. Ingrédients / aliments des repas
CREATE TABLE IF NOT EXISTS local_meal_items (
  id TEXT PRIMARY KEY,
  meal_id TEXT NOT NULL REFERENCES local_meals(id) ON DELETE CASCADE,
  food_name TEXT NOT NULL,
  grams REAL NOT NULL,
  calories REAL NOT NULL,
  proteins REAL NOT NULL,
  carbs REAL NOT NULL,
  fats REAL NOT NULL,
  fiber REAL DEFAULT 0,
  micronutrients TEXT DEFAULT '{}',
  source TEXT DEFAULT 'manual',
  confidence REAL,
  iqm_score REAL,
  iqm_coverage REAL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 4. Composition corporelle et pesées
CREATE TABLE IF NOT EXISTS local_body_composition (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  weight_kg REAL,
  body_fat_percent REAL,
  muscle_mass_kg REAL,
  lean_mass_kg REAL,
  bone_mass_kg REAL,
  active_calories_kcal REAL,
  source TEXT DEFAULT 'manual',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 5. Historique des cibles nutritionnelles (étanche)
CREATE TABLE IF NOT EXISTS local_goals_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  calories REAL NOT NULL,
  proteins REAL NOT NULL,
  carbs REAL NOT NULL,
  fats REAL NOT NULL,
  goals_mode TEXT DEFAULT 'scientific',
  source TEXT DEFAULT 'auto',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, recorded_at)
);

-- 6. Exceptions de jours d'entraînement
CREATE TABLE IF NOT EXISTS local_training_day_overrides (
  user_id TEXT NOT NULL,
  local_date TEXT NOT NULL,
  day_type TEXT NOT NULL,
  PRIMARY KEY (user_id, local_date)
);

-- 7. Aliments personnalisés et recettes
CREATE TABLE IF NOT EXISTS local_custom_foods (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  brand TEXT,
  calories_100g REAL NOT NULL,
  proteins_100g REAL NOT NULL,
  carbs_100g REAL NOT NULL,
  fats_100g REAL NOT NULL,
  fiber_100g REAL DEFAULT 0,
  serving_size_g REAL,
  serving_unit TEXT,
  micronutrients_100g TEXT DEFAULT '{}',
  barcode TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_recipe_ingredients (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL,
  food_id TEXT,
  food_name TEXT NOT NULL,
  grams REAL NOT NULL,
  calories REAL NOT NULL,
  proteins REAL NOT NULL,
  carbs REAL NOT NULL,
  fats REAL NOT NULL,
  sort_order INTEGER DEFAULT 0
);

-- 8. Eau et sommeil
CREATE TABLE IF NOT EXISTS local_water_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  amount_ml INTEGER NOT NULL,
  timestamp TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS local_sleep_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  date TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  deep_sleep_minutes INTEGER,
  rem_sleep_minutes INTEGER,
  source TEXT DEFAULT 'manual'
);

-- 9. Métadonnées de sauvegarde locale
CREATE TABLE IF NOT EXISTS local_backup_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_backup_at TEXT,
  backup_count INTEGER DEFAULT 0,
  schema_version INTEGER DEFAULT 1,
  last_integrity_check TEXT DEFAULT 'ok'
);

-- Index de performance
CREATE INDEX IF NOT EXISTS idx_meals_timestamp ON local_meals(timestamp);
CREATE INDEX IF NOT EXISTS idx_meal_items_meal_id ON local_meal_items(meal_id);
CREATE INDEX IF NOT EXISTS idx_body_comp_date ON local_body_composition(recorded_at);
CREATE INDEX IF NOT EXISTS idx_goals_history_date ON local_goals_history(recorded_at);
`;

// Version 2 preserves all cloud columns (including IQM/source metadata) without lossy remapping.
export const SQL_MIRROR_STATEMENTS = `
CREATE TABLE IF NOT EXISTS local_cloud_rows (
  source_table TEXT NOT NULL,
  record_key TEXT NOT NULL,
  user_id TEXT,
  parent_id TEXT,
  data_json TEXT NOT NULL,
  PRIMARY KEY (source_table, record_key)
);
CREATE INDEX IF NOT EXISTS idx_cloud_rows_owner ON local_cloud_rows(source_table, user_id);
CREATE INDEX IF NOT EXISTS idx_cloud_rows_parent ON local_cloud_rows(source_table, parent_id);
CREATE TABLE IF NOT EXISTS local_media (
  meal_id TEXT PRIMARY KEY,
  source_url TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  data_base64 TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS food_reference_catalog (
  id TEXT PRIMARY KEY,
  source_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  aliases TEXT,
  energy_kcal REAL NOT NULL DEFAULT 0,
  proteins_g REAL NOT NULL DEFAULT 0,
  carbs_g REAL NOT NULL DEFAULT 0,
  fat_g REAL NOT NULL DEFAULT 0,
  fiber_g REAL,
  sodium_mg REAL,
  extra_blob TEXT
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS food_catalog_country (
  food_id TEXT NOT NULL,
  country TEXT NOT NULL,
  PRIMARY KEY (country, food_id)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_food_catalog_name ON food_reference_catalog(name);
CREATE INDEX IF NOT EXISTS idx_food_catalog_source ON food_reference_catalog(source_id);
CREATE INDEX IF NOT EXISTS idx_food_country_food_id ON food_catalog_country(food_id);

CREATE TABLE IF NOT EXISTS local_meal_feedback (
  meal_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  energy INTEGER,
  digestive_comfort INTEGER,
  satiety INTEGER,
  tags TEXT NOT NULL DEFAULT '[]',
  workout_close INTEGER NOT NULL DEFAULT 0,
  poor_sleep INTEGER NOT NULL DEFAULT 0,
  caffeine INTEGER NOT NULL DEFAULT 0,
  recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meal_feedback_user ON local_meal_feedback(user_id);

`;
