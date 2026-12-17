package com.nutriscan.app.widgets

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import com.nutriscan.app.R
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicInteger
import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import org.json.JSONArray
import java.util.UUID

/**
 * Enregistrement d'un favori depuis le widget.
 *
 * Un BroadcastReceiver (même avec goAsync) est tué au bout de quelques secondes :
 * c'était la cause du comportement aléatoire des boutons "Favoris rapides".
 * Le repas et la réplication durable sont écrits dans la même transaction SQLite.
 * Aucune connexion ni session réseau ne conditionne la duplication.
 */
class QuickLogService : Service() {

  companion object {
    const val EXTRA_MEAL_ID = WidgetCommon.EXTRA_MEAL_ID
    const val EXTRA_MEAL_NAME = WidgetCommon.EXTRA_MEAL_NAME
    private const val CHANNEL_ID = "nutriscan_widget_quicklog"
    private const val NOTIF_ID = 4711

    fun intent(context: Context, mealId: String, mealName: String): Intent =
      Intent(context, QuickLogService::class.java).apply {
        putExtra(EXTRA_MEAL_ID, mealId)
        putExtra(EXTRA_MEAL_NAME, mealName)
      }

    /** Démarre le service (compatible avec les restrictions d'arrière-plan). */
    fun start(context: Context, mealId: String, mealName: String) {
      val i = intent(context, mealId, mealName)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startForegroundService(i)
      } else {
        context.startService(i)
      }
    }
  }

  private val running = AtomicInteger(0)

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    promoteToForeground()

    val mealId = intent?.getStringExtra(EXTRA_MEAL_ID)
    val mealName = intent?.getStringExtra(EXTRA_MEAL_NAME) ?: "Repas"
    if (mealId.isNullOrBlank()) {
      stopIfIdle()
      return START_NOT_STICKY
    }

    running.incrementAndGet()
    val app = applicationContext
    WidgetCommon.toast(app, "Ajout de $mealName…")

    Thread {
      val result = runCatching { perform(app, mealId) }
      val error = result.getOrNull() ?: result.exceptionOrNull()?.let {
        it.message ?: it.javaClass.simpleName
      }
      WidgetCommon.toast(app, if (error == null) "$mealName dupliqué ✅" else "Échec : $error")
      if (error == null) WidgetCommon.refreshAll(app)
      running.decrementAndGet()
      stopIfIdle()
    }.start()

    return START_NOT_STICKY
  }

  /** Retourne null en cas de succès, sinon un détail d'erreur lisible. */
  private fun perform(app: Context, mealId: String): String? {
    val body = writeToLocalDb(app, mealId, UUID.randomUUID().toString())
    applyTotals(app, body)
    // La validation et les widgets ne doivent jamais attendre Santé Connect.
    Thread { runCatching { writeToHealthConnect(app, body) } }.start()
    return null
  }

  /**
   * Écrit le repas dupliqué dans Health Connect immédiatement (l'app peut être
   * fermée). La fenêtre écrite est mémorisée pour que l'app la reconnaisse
   * lors de la réconciliation et ne crée pas de doublon.
   */
  private fun writeToHealthConnect(app: Context, body: String?) {
    if (body.isNullOrBlank()) return
    // Respecte le réglage de l'app (stocké dans le localStorage WebView, reflété ici).
    val shared = app.getSharedPreferences("NutriScanWidget", Context.MODE_PRIVATE)
    if (shared.getString("hc_nutrition_sync", "0") != "1") return
    val json = JSONObject(body)
    val mealId = json.optString("meal_id").takeIf { it.isNotBlank() } ?: return
    val meal = json.optJSONObject("meal") ?: return
    if (androidx.health.connect.client.HealthConnectClient.getSdkStatus(app) !=
      androidx.health.connect.client.HealthConnectClient.SDK_AVAILABLE) return
    val client = androidx.health.connect.client.HealthConnectClient.getOrCreate(app)
    val perm = androidx.health.connect.client.permission.HealthPermission
      .getWritePermission(androidx.health.connect.client.records.NutritionRecord::class)
    kotlinx.coroutines.runBlocking {
      if (!client.permissionController.getGrantedPermissions().contains(perm)) return@runBlocking
      val end = java.time.Instant.now()
      val start = end.minusSeconds(60)
      fun g(k: String, div: Double = 1.0): androidx.health.connect.client.units.Mass? {
        val v = meal.optDouble(k, 0.0) / div
        return if (v.isFinite() && v > 0.0) androidx.health.connect.client.units.Mass.grams(v) else null
      }
      val kcal = meal.optDouble("calories", 0.0)
      val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
      val type = when {
        hour < 11 -> androidx.health.connect.client.records.MealType.MEAL_TYPE_BREAKFAST
        hour < 16 -> androidx.health.connect.client.records.MealType.MEAL_TYPE_LUNCH
        hour < 18 -> androidx.health.connect.client.records.MealType.MEAL_TYPE_SNACK
        else -> androidx.health.connect.client.records.MealType.MEAL_TYPE_DINNER
      }
      val record = androidx.health.connect.client.records.NutritionRecord(
        startTime = start, startZoneOffset = null,
        endTime = end, endZoneOffset = null,
        metadata = androidx.health.connect.client.records.metadata.Metadata.manualEntry(
          clientRecordId = "nutriscan_meal_$mealId",
          clientRecordVersion = System.currentTimeMillis(),
        ),
        energy = if (kcal.isFinite() && kcal > 0) androidx.health.connect.client.units.Energy.kilocalories(kcal) else null,
        protein = g("proteins"),
        totalCarbohydrate = g("carbs"),
        totalFat = g("fats"),
        dietaryFiber = g("fiber"),
        sugar = g("sugar"),
        saturatedFat = g("saturated_fat"),
        sodium = g("sodium_mg", 1000.0),
        name = json.optString("name", "Repas NutriScan"),
        mealType = type,
      )
      client.insertRecords(listOf(record))
      val prefs = app.getSharedPreferences("NutriScanWidget", Context.MODE_PRIVATE)
      val map = runCatching { JSONObject(prefs.getString("hc_written_windows", "{}") ?: "{}") }
        .getOrDefault(JSONObject())
      map.put(mealId, JSONObject().put("startTime", start.toString()).put("clientRecordId", "nutriscan_meal_$mealId"))
      prefs.edit().putString("hc_written_windows", map.toString()).apply()
    }
  }

  private fun applyTotals(app: Context, body: String?) {
    if (body.isNullOrBlank()) return
    val totals = runCatching { JSONObject(body).optJSONObject("daily_totals") }.getOrNull() ?: return
    WidgetDataStore.updateConsumed(
      app,
      totals.optInt("calories"),
      totals.optInt("proteins"),
      totals.optInt("carbs"),
      totals.optInt("fats"),
    )
  }

  private fun stopIfIdle() {
    if (running.get() <= 0) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE)
      else @Suppress("DEPRECATION") stopForeground(true)
      stopSelf()
    }
  }

  private fun promoteToForeground() {
    val notification = buildNotification()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    } else {
      startForeground(NOTIF_ID, notification)
    }
  }

  private fun buildNotification(): Notification {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val mgr = getSystemService(NotificationManager::class.java)
      if (mgr?.getNotificationChannel(CHANNEL_ID) == null) {
        mgr?.createNotificationChannel(
          NotificationChannel(CHANNEL_ID, "Favoris rapides", NotificationManager.IMPORTANCE_LOW)
        )
      }
      return Notification.Builder(this, CHANNEL_ID)
        .setSmallIcon(R.mipmap.ic_launcher)
        .setContentTitle("NutriScan")
        .setContentText("Enregistrement du repas favori…")
        .setOngoing(true)
        .build()
    }
    @Suppress("DEPRECATION")
    return Notification.Builder(this)
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle("NutriScan")
      .setContentText("Enregistrement du repas favori…")
      .build()
  }

  /** Bornes ISO du jour courant dans le fuseau local de l'appareil. */
  private fun localDayBounds(): Pair<String, String> {
    val fmt = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US)
    fmt.timeZone = java.util.TimeZone.getTimeZone("UTC")
    val cal = java.util.Calendar.getInstance()
    cal.set(java.util.Calendar.HOUR_OF_DAY, 0)
    cal.set(java.util.Calendar.MINUTE, 0)
    cal.set(java.util.Calendar.SECOND, 0)
    cal.set(java.util.Calendar.MILLISECOND, 0)
    val start = fmt.format(cal.time)
    cal.add(java.util.Calendar.DAY_OF_YEAR, 1)
    return start to fmt.format(cal.time)
  }
  
    /**
   * Écrit le repas et ses ingrédients directement dans SQLite local (nutriscan_local.db)
   * pour un affichage instantané dès l'ouverture de l'application.
   */
  private fun writeToLocalDb(app: Context, favoriteMealId: String, newMealId: String): String {
    val owner = WidgetDataStore.userId(app)
      ?: throw IllegalStateException("Ouvre NutriScan pour actualiser les favoris")
    val dbFile = app.getDatabasePath("nutriscan_local.db")
    if (!dbFile.exists()) throw IllegalStateException("Base locale indisponible")
    val db = SQLiteDatabase.openOrCreateDatabase(dbFile, null).apply { enableWriteAheadLogging() }
    try {
      db.execSQL("CREATE TABLE IF NOT EXISTS local_widget_outbox (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, data_json TEXT NOT NULL)")
      val totals = DoubleArray(4)
      val fields = arrayOf("total_calories", "total_proteins", "total_carbs", "total_fats")
      lateinit var newMeal: JSONObject
      db.beginTransaction()
      try {
        val favorite = db.rawQuery(
          "SELECT data_json FROM local_cloud_rows WHERE source_table = 'meals' AND record_key = ? AND user_id = ?",
          arrayOf(JSONArray().put(favoriteMealId).toString(), owner)
        ).use { cursor ->
          if (!cursor.moveToFirst()) throw IllegalStateException("Favori absent de la base locale")
          JSONObject(cursor.getString(0))
        }
        val now = java.time.Instant.now()
        val nowIso = now.toString()
        newMeal = JSONObject(favorite.toString()).apply {
          put("id", newMealId)
          put("timestamp", nowIso)
          put("parent_meal_id", favoriteMealId)
          put("is_confirmed", true)
          put("is_favorite", false)
          put("source", "widget")
          put("created_at", nowIso)
          put("updated_at", nowIso)
        }
        fun saveRow(table: String, row: JSONObject, parent: String? = null) {
          val values = ContentValues().apply {
            put("source_table", table)
            put("record_key", JSONArray().put(row.getString("id")).toString())
            put("user_id", owner)
            if (parent == null) putNull("parent_id") else put("parent_id", parent)
            put("data_json", row.toString())
          }
          db.insertOrThrow("local_cloud_rows", null, values)
        }
        saveRow("meals", newMeal)
        val items = JSONArray()
        db.rawQuery(
          "SELECT data_json FROM local_cloud_rows WHERE source_table = 'meal_items' AND parent_id = ? AND user_id = ?",
          arrayOf(favoriteMealId, owner)
        ).use { cursor ->
          while (cursor.moveToNext()) {
            val item = JSONObject(cursor.getString(0)).apply {
              put("id", UUID.randomUUID().toString())
              put("meal_id", newMealId)
              if (has("created_at")) put("created_at", nowIso)
            }
            items.put(item)
            saveRow("meal_items", item, newMealId)
          }
        }
        // La file reste dans SQLite jusqu'à confirmation distante ; mêmes UUID à chaque reprise.
        val operations = JSONArray().put(JSONObject().put("table", "meals").put("payload", JSONArray().put(newMeal)))
        if (items.length() > 0) operations.put(JSONObject().put("table", "meal_items").put("payload", items))
        db.insertOrThrow("local_widget_outbox", null, ContentValues().apply {
          put("id", newMealId)
          put("user_id", owner)
          put("data_json", operations.toString())
        })
        // Copier aussi la photo hors ligne sans attendre le Cloud.
        db.execSQL("INSERT OR REPLACE INTO local_media (meal_id, source_url, mime_type, data_base64) SELECT ?, source_url, mime_type, data_base64 FROM local_media WHERE meal_id = ?", arrayOf(newMealId, favoriteMealId))
        val today = java.time.LocalDate.now()
        val zone = java.time.ZoneId.systemDefault()
        db.rawQuery("SELECT data_json FROM local_cloud_rows WHERE source_table = 'meals' AND user_id = ?", arrayOf(owner)).use { cursor ->
          while (cursor.moveToNext()) {
            val meal = JSONObject(cursor.getString(0))
            val date = runCatching { java.time.OffsetDateTime.parse(meal.getString("timestamp")).atZoneSameInstant(zone).toLocalDate() }.getOrNull()
            if (date == today && meal.optBoolean("is_confirmed", true)) {
              fields.forEachIndexed { index, key ->
                val value = meal.optDouble(key, 0.0)
                if (value.isFinite()) totals[index] += value
              }
            }
          }
        }
        db.setTransactionSuccessful()
      } finally { db.endTransaction() }
      val daily = JSONObject().put("calories", kotlin.math.round(totals[0]).toInt())
        .put("proteins", kotlin.math.round(totals[1]).toInt()).put("carbs", kotlin.math.round(totals[2]).toInt())
        .put("fats", kotlin.math.round(totals[3]).toInt())
      val nutrition = JSONObject().put("calories", newMeal.optDouble("total_calories", 0.0))
        .put("proteins", newMeal.optDouble("total_proteins", 0.0)).put("carbs", newMeal.optDouble("total_carbs", 0.0))
        .put("fats", newMeal.optDouble("total_fats", 0.0))
      return JSONObject().put("meal_id", newMealId).put("name", newMeal.optString("meal_name", "Repas"))
        .put("meal", nutrition).put("daily_totals", daily).toString()
    } finally { db.close() }
  }
  
}
