package com.nutriscan.app

import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject

/**
 * Moteur SQLite natif Android pour NutriScan Local-First.
 * Utilise android.database.sqlite officiel — zéro dépendance externe.
 */
@CapacitorPlugin(name = "CapacitorSQLite")
class SqliteDatabasePlugin : Plugin() {

    private val databases = mutableMapOf<String, SQLiteDatabase>()

    private fun getDb(name: String): SQLiteDatabase {
        return databases.getOrPut(name) {
            val dbFile = context.getDatabasePath(name)
            dbFile.parentFile?.mkdirs()
            SQLiteDatabase.openOrCreateDatabase(dbFile, null).apply {
                setForeignKeyConstraintsEnabled(true)
                enableWriteAheadLogging()
            }
        }
    }

    @PluginMethod
    fun open(call: PluginCall) {
        val databaseName = call.getString("database") ?: "nutriscan_local.db"
        try {
            getDb(databaseName)
            call.resolve()
        } catch (e: Exception) {
            call.reject("Erreur ouverture DB: ${e.message}", e)
        }
    }

    @PluginMethod
    fun execute(call: PluginCall) {
        val databaseName = call.getString("database") ?: "nutriscan_local.db"
        val statements = call.getString("statements")
        if (statements.isNullOrBlank()) {
            call.resolve()
            return
        }
        try {
            val db = getDb(databaseName)
            db.beginTransaction()
            try {
                statements.split(";")
                    .map { it.trim() }
                    .filter { it.isNotEmpty() }
                    .forEach { sql -> db.execSQL(sql) }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
            call.resolve()
        } catch (e: Exception) {
            call.reject("Erreur execute: ${e.message}", e)
        }
    }

    @PluginMethod
    fun batch(call: PluginCall) {
        val databaseName = call.getString("database") ?: "nutriscan_local.db"
        val statements = call.getArray("statements", JSArray())
        try {
            val db = getDb(databaseName)
            db.beginTransaction()
            try {
                for (i in 0 until statements.length()) {
                    val entry = statements.getJSONObject(i)
                    val values = entry.optJSONArray("values") ?: JSArray()
                    val args = Array<Any?>(values.length()) { index ->
                        if (values.isNull(index)) null else values.get(index)
                    }
                    db.execSQL(entry.getString("sql"), args)
                }
                db.setTransactionSuccessful()
            } finally {
                db.endTransaction()
            }
            call.resolve()
        } catch (e: Exception) {
            call.reject("Erreur écriture locale atomique", e)
        }
    }

    @PluginMethod
    fun query(call: PluginCall) {
        val databaseName = call.getString("database") ?: "nutriscan_local.db"
        val statement = call.getString("statement")
        if (statement.isNullOrBlank()) {
            call.reject("Statement requis")
            return
        }
        val values = call.getArray("values", JSArray())
        val args = Array(values.length()) { i ->
            if (values.isNull(i)) null else values.get(i).toString()
        }

        try {
            val db = getDb(databaseName)
            val cursor: Cursor = db.rawQuery(statement, if (args.isEmpty()) null else args)
            val resultList = JSArray()

            cursor.use { c ->
                val columnNames = c.columnNames
                while (c.moveToNext()) {
                    val row = JSObject()
                    for (i in columnNames.indices) {
                        val colName = columnNames[i]
                        when (c.getType(i)) {
                            Cursor.FIELD_TYPE_NULL -> row.put(colName, null)
                            Cursor.FIELD_TYPE_INTEGER -> row.put(colName, c.getLong(i))
                            Cursor.FIELD_TYPE_FLOAT -> row.put(colName, c.getDouble(i))
                            Cursor.FIELD_TYPE_STRING -> row.put(colName, c.getString(i))
                            Cursor.FIELD_TYPE_BLOB -> row.put(colName, c.getBlob(i))
                        }
                    }
                    resultList.put(row)
                }
            }
            val ret = JSObject()
            ret.put("values", resultList)
            call.resolve(ret)
        } catch (e: Exception) {
            call.reject("Erreur query: ${e.message}", e)
        }
    }

    @PluginMethod
    fun run(call: PluginCall) {
        val databaseName = call.getString("database") ?: "nutriscan_local.db"
        val statement = call.getString("statement")
        if (statement.isNullOrBlank()) {
            call.reject("Statement requis")
            return
        }
        val values = call.getArray("values", JSArray())

        try {
            val db = getDb(databaseName)
            val stmt = db.compileStatement(statement)
            stmt.use { s ->
                for (i in 0 until values.length()) {
                    val idx = i + 1
                    if (values.isNull(i)) {
                        s.bindNull(idx)
                    } else {
                        val v = values.get(i)
                        when (v) {
                            is Long, is Int, is Short, is Byte -> s.bindLong(idx, (v as Number).toLong())
                            is Double, is Float -> s.bindDouble(idx, (v as Number).toDouble())
                            is Boolean -> s.bindLong(idx, if (v) 1L else 0L)
                            else -> s.bindString(idx, v.toString())
                        }
                    }
                }
                val isInsert = statement.trim().startsWith("INSERT", ignoreCase = true)
                val ret = JSObject()
                if (isInsert) {
                    val lastId = s.executeInsert()
                    ret.put("lastId", lastId)
                    ret.put("changes", if (lastId != -1L) 1 else 0)
                } else {
                    val changes = s.executeUpdateDelete()
                    ret.put("changes", changes)
                }
                call.resolve(ret)
            }
        } catch (e: Exception) {
            call.reject("Erreur run: ${e.message}", e)
        }
    }

    @PluginMethod
    fun close(call: PluginCall) {
        val databaseName = call.getString("database") ?: "nutriscan_local.db"
        try {
            databases.remove(databaseName)?.close()
            call.resolve()
        } catch (e: Exception) {
            call.reject("Erreur close: ${e.message}", e)
        }
    }
    @PluginMethod
    fun exportDatabase(call: PluginCall) {
        val databaseName = call.getString("database") ?: "nutriscan_local.db"
        try {
            val db = getDb(databaseName)
            // 1. Forcer la consolidation des transactions WAL dans le fichier principal
            db.rawQuery("PRAGMA wal_checkpoint(FULL);", null).use { it.moveToFirst() }

            // 2. Copier vers le cache de l'application pour partage externe
            val dbFile = context.getDatabasePath(databaseName)
            val cacheFile = java.io.File(context.cacheDir, "nutriscan-backup.sqlite")
            dbFile.inputStream().use { input ->
                cacheFile.outputStream().use { output ->
                    input.copyTo(output)
                }
            }

            val ret = JSObject()
            ret.put("path", cacheFile.absolutePath)
            call.resolve(ret)
        } catch (e: Exception) {
            call.reject("Erreur export SQLite: ${e.message}", e)
        }
    }
    
}
