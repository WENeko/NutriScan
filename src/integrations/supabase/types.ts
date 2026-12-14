export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      ai_providers: {
        Row: {
          api_type: string
          base_url: string
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          models_endpoint: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_type?: string
          base_url: string
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          models_endpoint: string
          name: string
          updated_at?: string
        }
        Update: {
          api_type?: string
          base_url?: string
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          models_endpoint?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      body_composition: {
        Row: {
          active_calories_kcal: number | null
          body_fat_percent: number | null
          bone_mass_kg: number | null
          created_at: string
          id: string
          lean_mass_kg: number | null
          muscle_mass_kg: number | null
          recorded_at: string
          source: string
          user_id: string
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          active_calories_kcal?: number | null
          body_fat_percent?: number | null
          bone_mass_kg?: number | null
          created_at?: string
          id?: string
          lean_mass_kg?: number | null
          muscle_mass_kg?: number | null
          recorded_at?: string
          source?: string
          user_id: string
          weight_kg?: number | null
        }
        Update: {
          active_calories_kcal?: number | null
          body_fat_percent?: number | null
          bone_mass_kg?: number | null
          created_at?: string
          id?: string
          lean_mass_kg?: number | null
          muscle_mass_kg?: number | null
          recorded_at?: string
          source?: string
          user_id?: string
          weight_kg?: number | null
        }
        Relationships: []
      }
      coach_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          model_used: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          model_used?: string | null
          role: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          model_used?: string | null
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      custom_foods: {
        Row: {
          barcode: string | null
          brand: string | null
          calories_per_100g: number
          carbs_per_100g: number
          created_at: string
          fats_per_100g: number
          id: string
          name: string
          nutrients_custom: NonNullable<Json>
          nutrients_std: NonNullable<Json>
          proteins_per_100g: number
          serving_size_g: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          brand?: string | null
          calories_per_100g?: number
          carbs_per_100g?: number
          created_at?: string
          fats_per_100g?: number
          id?: string
          name: string
          nutrients_custom?: NonNullable<Json>
          nutrients_std?: NonNullable<Json>
          proteins_per_100g?: number
          serving_size_g?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          barcode?: string | null
          brand?: string | null
          calories_per_100g?: number
          carbs_per_100g?: number
          created_at?: string
          fats_per_100g?: number
          id?: string
          name?: string
          nutrients_custom?: NonNullable<Json>
          nutrients_std?: NonNullable<Json>
          proteins_per_100g?: number
          serving_size_g?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      goals_history: {
        Row: {
          calories: number
          carbs: number
          created_at: string
          fats: number
          goals_mode: string
          id: string
          proteins: number
          recorded_at: string
          source: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calories?: number
          carbs?: number
          created_at?: string
          fats?: number
          goals_mode?: string
          id?: string
          proteins?: number
          recorded_at?: string
          source?: string
          user_id: string
        }
        Update: {
          calories?: number
          carbs?: number
          created_at?: string
          fats?: number
          goals_mode?: string
          id?: string
          proteins?: number
          recorded_at?: string
          source?: string
          user_id?: string
        }
        Relationships: []
      }
      meal_items: {
        Row: {
          calories: number | null
          carbs: number | null
          fats: number | null
          id: string
          meal_id: string
          micro_sources: Json | null
          name: string
          nutrients_custom: NonNullable<Json>
          nutrients_std: NonNullable<Json>
          proteins: number | null
          quantity: string | null
          unit_count: number | null
          unit_label: string | null
          unit_weight_g: number | null
        }
        ComputedFields: never
        Insert: {
          calories?: number | null
          carbs?: number | null
          fats?: number | null
          id?: string
          meal_id: string
          micro_sources?: Json | null
          name: string
          nutrients_custom?: NonNullable<Json>
          nutrients_std?: NonNullable<Json>
          proteins?: number | null
          quantity?: string | null
          unit_count?: number | null
          unit_label?: string | null
          unit_weight_g?: number | null
        }
        Update: {
          calories?: number | null
          carbs?: number | null
          fats?: number | null
          id?: string
          meal_id?: string
          micro_sources?: Json | null
          name?: string
          nutrients_custom?: NonNullable<Json>
          nutrients_std?: NonNullable<Json>
          proteins?: number | null
          quantity?: string | null
          unit_count?: number | null
          unit_label?: string | null
          unit_weight_g?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "meal_items_meal_id_fkey"
            columns: ["meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
        ]
      }
      meals: {
        Row: {
          capture_distance_m: number | null
          confidence_score: number | null
          created_at: string
          id: string
          image_url: string | null
          iqm_snapshot: Json | null
          is_confirmed: boolean
          is_favorite: boolean
          meal_name: string | null
          model_used: string | null
          parent_meal_id: string | null
          peri_workout: string
          raw_ai_analysis: string | null
          raw_text_input: string | null
          source: string
          timestamp: string
          total_calories: number | null
          total_carbs: number | null
          total_fats: number | null
          total_proteins: number | null
          updated_at: string
          user_id: string
          workout_context_locked: boolean
        }
        ComputedFields: never
        Insert: {
          capture_distance_m?: number | null
          confidence_score?: number | null
          created_at?: string
          id?: string
          image_url?: string | null
          iqm_snapshot?: Json | null
          is_confirmed?: boolean
          is_favorite?: boolean
          meal_name?: string | null
          model_used?: string | null
          parent_meal_id?: string | null
          peri_workout?: string
          raw_ai_analysis?: string | null
          raw_text_input?: string | null
          source?: string
          timestamp?: string
          total_calories?: number | null
          total_carbs?: number | null
          total_fats?: number | null
          total_proteins?: number | null
          updated_at?: string
          user_id: string
          workout_context_locked?: boolean
        }
        Update: {
          capture_distance_m?: number | null
          confidence_score?: number | null
          created_at?: string
          id?: string
          image_url?: string | null
          iqm_snapshot?: Json | null
          is_confirmed?: boolean
          is_favorite?: boolean
          meal_name?: string | null
          model_used?: string | null
          parent_meal_id?: string | null
          peri_workout?: string
          raw_ai_analysis?: string | null
          raw_text_input?: string | null
          source?: string
          timestamp?: string
          total_calories?: number | null
          total_carbs?: number | null
          total_fats?: number | null
          total_proteins?: number | null
          updated_at?: string
          user_id?: string
          workout_context_locked?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "meals_parent_meal_id_fkey"
            columns: ["parent_meal_id"]
            isOneToOne: false
            referencedRelation: "meals"
            referencedColumns: ["id"]
          },
        ]
      }
      micronutrient_categories: {
        Row: {
          created_at: string
          display_order: number
          key: string
          label: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          key: string
          label: string
        }
        Update: {
          created_at?: string
          display_order?: number
          key?: string
          label?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          activity_level: string | null
          age: number | null
          ai_coach_prompt: string | null
          bmr: number | null
          bmr_method: string | null
          calorie_cycling: NonNullable<Json>
          created_at: string
          custom_charts: NonNullable<Json>
          custom_nutrients: NonNullable<Json>
          date_of_birth: string | null
          email: string | null
          expert_mode: boolean
          gender: string | null
          goals: NonNullable<Json>
          goals_mode: string
          height_cm: number | null
          id: string
          is_athlete: boolean
          is_menopausal: boolean
          is_pregnant: boolean
          is_smoker: boolean
          last_weighin_date: string | null
          lovable_ai_enabled: boolean
          mass_gain_phase: string | null
          meal_targets: Json | null
          micro_overrides: NonNullable<Json>
          morphotype: string | null
          phase_adjust_mode: string
          phase_adjust_value: number
          routing_config: NonNullable<Json>
          selected_ai_model: string | null
          selected_ai_provider_id: string | null
          sport_allowed_sources: string[]
          sport_preset: string
          target_body_fat_percent: number | null
          target_muscle_mass_kg: number | null
          target_weight_kg: number | null
          updated_at: string
          user_id: string
          water_goal_ml: number | null
          weighin_day: number | null
          weighin_frequency: string | null
          weighin_hour: number | null
          weighin_minute: number | null
          workout_windows: Json | null
        }
        ComputedFields: never
        Insert: {
          activity_level?: string | null
          age?: number | null
          ai_coach_prompt?: string | null
          bmr?: number | null
          bmr_method?: string | null
          calorie_cycling?: NonNullable<Json>
          created_at?: string
          custom_charts?: NonNullable<Json>
          custom_nutrients?: NonNullable<Json>
          date_of_birth?: string | null
          email?: string | null
          expert_mode?: boolean
          gender?: string | null
          goals?: NonNullable<Json>
          goals_mode?: string
          height_cm?: number | null
          id?: string
          is_athlete?: boolean
          is_menopausal?: boolean
          is_pregnant?: boolean
          is_smoker?: boolean
          last_weighin_date?: string | null
          lovable_ai_enabled?: boolean
          mass_gain_phase?: string | null
          meal_targets?: Json | null
          micro_overrides?: NonNullable<Json>
          morphotype?: string | null
          phase_adjust_mode?: string
          phase_adjust_value?: number
          routing_config?: NonNullable<Json>
          selected_ai_model?: string | null
          selected_ai_provider_id?: string | null
          sport_allowed_sources?: string[]
          sport_preset?: string
          target_body_fat_percent?: number | null
          target_muscle_mass_kg?: number | null
          target_weight_kg?: number | null
          updated_at?: string
          user_id: string
          water_goal_ml?: number | null
          weighin_day?: number | null
          weighin_frequency?: string | null
          weighin_hour?: number | null
          weighin_minute?: number | null
          workout_windows?: Json | null
        }
        Update: {
          activity_level?: string | null
          age?: number | null
          ai_coach_prompt?: string | null
          bmr?: number | null
          bmr_method?: string | null
          calorie_cycling?: NonNullable<Json>
          created_at?: string
          custom_charts?: NonNullable<Json>
          custom_nutrients?: NonNullable<Json>
          date_of_birth?: string | null
          email?: string | null
          expert_mode?: boolean
          gender?: string | null
          goals?: NonNullable<Json>
          goals_mode?: string
          height_cm?: number | null
          id?: string
          is_athlete?: boolean
          is_menopausal?: boolean
          is_pregnant?: boolean
          is_smoker?: boolean
          last_weighin_date?: string | null
          lovable_ai_enabled?: boolean
          mass_gain_phase?: string | null
          meal_targets?: Json | null
          micro_overrides?: NonNullable<Json>
          morphotype?: string | null
          phase_adjust_mode?: string
          phase_adjust_value?: number
          routing_config?: NonNullable<Json>
          selected_ai_model?: string | null
          selected_ai_provider_id?: string | null
          sport_allowed_sources?: string[]
          sport_preset?: string
          target_body_fat_percent?: number | null
          target_muscle_mass_kg?: number | null
          target_weight_kg?: number | null
          updated_at?: string
          user_id?: string
          water_goal_ml?: number | null
          weighin_day?: number | null
          weighin_frequency?: string | null
          weighin_hour?: number | null
          weighin_minute?: number | null
          workout_windows?: Json | null
        }
        Relationships: []
      }
      recipe_ingredients: {
        Row: {
          carbs_per_100g: number
          created_at: string
          custom_food_id: string
          fats_per_100g: number
          id: string
          name: string
          nutrients_custom: NonNullable<Json>
          nutrients_std: NonNullable<Json>
          proteins_per_100g: number
          weight_g: number
        }
        ComputedFields: never
        Insert: {
          carbs_per_100g?: number
          created_at?: string
          custom_food_id: string
          fats_per_100g?: number
          id?: string
          name: string
          nutrients_custom?: NonNullable<Json>
          nutrients_std?: NonNullable<Json>
          proteins_per_100g?: number
          weight_g?: number
        }
        Update: {
          carbs_per_100g?: number
          created_at?: string
          custom_food_id?: string
          fats_per_100g?: number
          id?: string
          name?: string
          nutrients_custom?: NonNullable<Json>
          nutrients_std?: NonNullable<Json>
          proteins_per_100g?: number
          weight_g?: number
        }
        Relationships: [
          {
            foreignKeyName: "recipe_ingredients_custom_food_id_fkey"
            columns: ["custom_food_id"]
            isOneToOne: false
            referencedRelation: "custom_foods"
            referencedColumns: ["id"]
          },
        ]
      }
      sleep_logs: {
        Row: {
          created_at: string
          duration_minutes: number | null
          end_time: string | null
          id: string
          recorded_at: string
          source: string
          stages: Json | null
          start_time: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_minutes?: number | null
          end_time?: string | null
          id?: string
          recorded_at?: string
          source?: string
          stages?: Json | null
          start_time?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          duration_minutes?: number | null
          end_time?: string | null
          id?: string
          recorded_at?: string
          source?: string
          stages?: Json | null
          start_time?: string | null
          user_id?: string
        }
        Relationships: []
      }
      sport_activity_samples: {
        Row: {
          created_at: string
          end_time: string
          id: string
          recorded_date: string
          source_name: string | null
          source_package: string
          start_time: string
          user_id: string
          value_kcal: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_time: string
          id?: string
          recorded_date: string
          source_name?: string | null
          source_package: string
          start_time: string
          user_id: string
          value_kcal?: number
        }
        Update: {
          created_at?: string
          end_time?: string
          id?: string
          recorded_date?: string
          source_name?: string | null
          source_package?: string
          start_time?: string
          user_id?: string
          value_kcal?: number
        }
        Relationships: []
      }
      training_day_overrides: {
        Row: {
          day_type: string
          local_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day_type: string
          local_date: string
          user_id: string
        }
        Update: {
          day_type?: string
          local_date?: string
          user_id?: string
        }
        Relationships: []
      }
      user_api_keys: {
        Row: {
          gemini_api_key: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          gemini_api_key?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          gemini_api_key?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_provider_keys: {
        Row: {
          api_key: string | null
          base_url: string | null
          created_at: string
          custom_headers: NonNullable<Json>
          id: string
          provider_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          api_key?: string | null
          base_url?: string | null
          created_at?: string
          custom_headers?: NonNullable<Json>
          id?: string
          provider_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          api_key?: string | null
          base_url?: string | null
          created_at?: string
          custom_headers?: NonNullable<Json>
          id?: string
          provider_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_provider_keys_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "ai_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      water_logs: {
        Row: {
          amount_ml: number
          created_at: string
          id: string
          logged_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_ml?: number
          created_at?: string
          id?: string
          logged_at?: string
          user_id: string
        }
        Update: {
          amount_ml?: number
          created_at?: string
          id?: string
          logged_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
