package com.nutriscan.app.widgets

import android.content.Context
import android.graphics.Color
import org.json.JSONArray
import org.json.JSONObject

/**
 * Lecture des données partagées écrites par le web via Capacitor Preferences
 * (group = "NutriScanWidget", key = "widget_data").
 */
object WidgetDataStore {
  private const val PREFS = "NutriScanWidget"
  private const val KEY = "widget_data"

  /**
   * Miroir persistant écrit avec commit() : garantit que les widgets
   * retrouvent les dernières données même après un redémarrage du téléphone
   * lorsque l'application n'a pas encore été relancée.
   */
  private const val MIRROR_PREFS = "NutriScanWidgetMirror"

  data class DailySummary(
    val caloriesConsumed: Int = 0,
    val caloriesTarget: Int = 0,
    val proteinConsumed: Int = 0,
    val proteinTarget: Int = 0,
    val carbsConsumed: Int = 0,
    val carbsTarget: Int = 0,
    val fatConsumed: Int = 0,
    val fatTarget: Int = 0,
  )

  data class Favorite(val id: String, val name: String, val calories: Int, val icon: String)

  /** Couleurs issues des tokens CSS de l'app (source unique de vérité). */
  data class Theme(
    val background: Int = Color.parseColor("#111A14"),
    val surface: Int = Color.parseColor("#1D3227"),
    val foreground: Int = Color.parseColor("#F1F6F2"),
    val mutedForeground: Int = Color.parseColor("#9FB8A8"),
    val primary: Int = Color.parseColor("#33B37E"),
    val primaryGlow: Int = Color.parseColor("#40BF8C"),
    val secondary: Int = Color.parseColor("#E6A21A"),
    val protein: Int = Color.parseColor("#3E8FD9"),
    val carb: Int = Color.parseColor("#F59E1F"),
    val fat: Int = Color.parseColor("#D9426B"),
    val accent: Int = Color.parseColor("#1D3227"),
    val accentForeground: Int = Color.parseColor("#A8D6BE"),
    val destructive: Int = Color.parseColor("#E0524F"),
  )

  data class Auth(
    val apiUrl: String,
    val anonKey: String,
    val accessToken: String,
    val refreshToken: String? = null,
    val expiresAt: Long = 0L,
  )

  private fun prefs(context: Context) =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun mirror(context: Context) =
    context.getSharedPreferences(MIRROR_PREFS, Context.MODE_PRIVATE)

  private fun root(context: Context): JSONObject? {
    // 1. Source primaire : écrite par le web via Capacitor Preferences.
    val live = try {
      prefs(context).getString(KEY, null)
    } catch (t: Throwable) {
      null
    }
    if (!live.isNullOrBlank()) {
      // Recopie synchrone dans le miroir persistant (survit au reboot).
      try {
        if (mirror(context).getString(KEY, null) != live) {
          mirror(context).edit().putString(KEY, live).commit()
        }
      } catch (t: Throwable) {
        /* ignore */
      }
      return try { JSONObject(live) } catch (t: Throwable) { null }
    }
    // 2. Repli : dernières données persistées.
    return try {
      val cached = mirror(context).getString(KEY, null)
      if (cached.isNullOrBlank()) null else JSONObject(cached)
    } catch (t: Throwable) {
      null
    }
  }

  private fun save(context: Context, root: JSONObject) {
    try {
      val raw = root.toString()
      prefs(context).edit().putString(KEY, raw).commit()
      mirror(context).edit().putString(KEY, raw).commit()
    } catch (t: Throwable) {
      /* ignore */
    }
  }

  /** Persiste le jeton renouvelé pour que les widgets restent utilisables. */
  fun updateAuth(context: Context, accessToken: String, refreshToken: String?, expiresAt: Long) {
    val r = root(context) ?: return
    val a = r.optJSONObject("auth") ?: JSONObject()
    a.put("access_token", accessToken)
    if (!refreshToken.isNullOrBlank()) a.put("refresh_token", refreshToken)
    if (expiresAt > 0) a.put("expires_at", expiresAt)
    r.put("auth", a)
    save(context, r)
  }

  /** Met à jour les totaux consommés du jour (rafraîchissement live des widgets). */
  fun updateConsumed(context: Context, calories: Int, proteins: Int, carbs: Int, fats: Int) {
    val r = root(context) ?: return
    val s = r.optJSONObject("daily_summary") ?: JSONObject()
    s.put("calories_consumed", calories)
    s.put("protein_consumed", proteins)
    s.put("carbs_consumed", carbs)
    s.put("fat_consumed", fats)
    r.put("daily_summary", s)
    save(context, r)
  }


  fun dailySummary(context: Context): DailySummary {
    val o = root(context)?.optJSONObject("daily_summary") ?: return DailySummary()
    return DailySummary(
      o.optInt("calories_consumed"), o.optInt("calories_target"),
      o.optInt("protein_consumed"), o.optInt("protein_target"),
      o.optInt("carbs_consumed"), o.optInt("carbs_target"),
      o.optInt("fat_consumed"), o.optInt("fat_target"),
    )
  }

  /** Identité locale explicite : aucun jeton réseau n'est nécessaire à la duplication. */
  fun userId(context: Context): String? = root(context)?.optString("user_id")?.takeIf { it.isNotBlank() }

  fun theme(context: Context): Theme {
    val d = Theme()
    val o = root(context)?.optJSONObject("theme") ?: return d
    fun c(key: String, fallback: Int): Int = try {
      val hex = o.optString(key, "")
      if (hex.startsWith("#") && (hex.length == 7 || hex.length == 9)) Color.parseColor(hex) else fallback
    } catch (t: Throwable) {
      fallback
    }
    return Theme(
      background = c("background", d.background),
      surface = c("surface", d.surface),
      foreground = c("foreground", d.foreground),
      mutedForeground = c("muted_foreground", d.mutedForeground),
      primary = c("primary", d.primary),
      primaryGlow = c("primary_glow", d.primaryGlow),
      secondary = c("secondary", d.secondary),
      protein = c("protein", d.protein),
      carb = c("carb", d.carb),
      fat = c("fat", d.fat),
      accent = c("accent", d.accent),
      accentForeground = c("accent_foreground", d.accentForeground),
      destructive = c("destructive", d.destructive),
    )
  }

  fun auth(context: Context): Auth? {
    val o = root(context)?.optJSONObject("auth") ?: return null
    val url = o.optString("api_url")
    val key = o.optString("anon_key")
    val token = o.optString("access_token")
    if (url.isBlank() || key.isBlank() || token.isBlank()) return null
    return Auth(
      url.trimEnd('/'),
      key,
      token,
      o.optString("refresh_token", "").ifBlank { null },
      o.optLong("expires_at", 0L),
    )
  }

  fun favorites(context: Context): List<Favorite> {
    val arr: JSONArray = root(context)?.optJSONArray("favorite_meals") ?: return emptyList()
    val out = mutableListOf<Favorite>()
    for (i in 0 until minOf(arr.length(), 6)) {
      val o = arr.optJSONObject(i) ?: continue
      out.add(
        Favorite(
          o.optString("id"),
          o.optString("name"),
          o.optInt("calories"),
          o.optString("icon", "🍽️"),
        )
      )
    }
    return out
  }
}
