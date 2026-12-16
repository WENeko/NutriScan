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
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.MediaStore
import androidx.activity.result.ActivityResult
import com.getcapacitor.annotation.ActivityCallback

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
        val statements = call.getArray("statements") ?: JSArray()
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
        val values = call.getArray("values") ?: JSArray()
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
        val values = call.getArray("values") ?: JSArray()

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
        Thread {
            try {
                val db = getDb(databaseName)
                db.rawQuery("PRAGMA wal_checkpoint(PASSIVE);", null).use { it.moveToFirst() }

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
        }.start()
    }

    @PluginMethod
    fun restoreDatabase(call: PluginCall) {
        val databaseName = call.getString("database") ?: "nutriscan_local.db"
        val base64Data = call.getString("data")
        if (base64Data.isNullOrBlank()) {
            call.reject("Données de la base manquantes")
            return
        }

        try {
            // 1. Fermer la base active pour libérer les verrous
            databases.remove(databaseName)?.close()

            val dbFile = context.getDatabasePath(databaseName)
            val backupFile = java.io.File(dbFile.parentFile, "$databaseName.bak")
            val tempFile = java.io.File(dbFile.parentFile, "$databaseName.tmp")

            // 2. Écrire le contenu importé dans un fichier temporaire
            val bytes = android.util.Base64.decode(base64Data, android.util.Base64.DEFAULT)
            tempFile.outputStream().use { it.write(bytes) }

            // 3. Valider l'intégrité SQLite du fichier temporaire avant de l'adopter
            val testDb = SQLiteDatabase.openDatabase(tempFile.absolutePath, null, SQLiteDatabase.OPEN_READONLY)
            var isValid = false
            testDb.rawQuery("PRAGMA integrity_check;", null).use { cursor ->
                if (cursor.moveToFirst() && cursor.getString(0).equals("ok", ignoreCase = true)) {
                    isValid = true
                }
            }
            testDb.close()

            if (!isValid) {
                tempFile.delete()
                call.reject("Fichier corrompu : échec du test d'intégrité SQLite")
                return
            }

            // 4. Substitution atomique (avec backup de sécurité de l'ancienne)
            if (dbFile.exists()) {
                dbFile.copyTo(backupFile, overwrite = true)
                // Supprimer les journaux WAL résiduels
                java.io.File(dbFile.parentFile, "$databaseName-wal").delete()
                java.io.File(dbFile.parentFile, "$databaseName-shm").delete()
            }
            tempFile.copyTo(dbFile, overwrite = true)
            tempFile.delete()
            backupFile.delete()

            // 5. Réouvrir la base
            getDb(databaseName)

            call.resolve(JSObject().put("success", true))
        } catch (e: Exception) {
            call.reject("Échec de la restauration : ${e.message}", e)
        }
    }
        @PluginMethod
    fun chooseBackupFolder(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(
                Intent.FLAG_GRANT_READ_URI_PERMISSION or
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
            )
        }
        startActivityForResult(call, intent, "chooseFolderResult")
    }

    @ActivityCallback
    fun chooseFolderResult(call: PluginCall, result: ActivityResult) {
        if (result.resultCode != android.app.Activity.RESULT_OK || result.data == null) {
            call.reject("Sélection de dossier annulée")
            return
        }
        val uri: Uri? = result.data?.data
        if (uri == null) {
            call.reject("URI de dossier invalide")
            return
        }

        try {
            val takeFlags = (result.data?.flags ?: 0) and (
                Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            )
            context.contentResolver.takePersistableUriPermission(uri, takeFlags)
        } catch (_: Exception) {}

        var folderName: String? = null
        try {
            val docId = DocumentsContract.getTreeDocumentId(uri)
            val docUri = DocumentsContract.buildDocumentUriUsingTree(uri, docId)
            context.contentResolver.query(
                docUri,
                arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
                null, null, null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                    if (idx != -1) {
                        folderName = cursor.getString(idx)
                    }
                }
            }
        } catch (_: Exception) {}

        if (folderName.isNullOrBlank()) {
            val segment = uri.lastPathSegment?.substringAfterLast(":")
            folderName = if (!segment.isNullOrBlank() && !segment.contains("acc=") && !segment.contains("encoded=")) {
                segment
            } else if (uri.authority?.contains("docs") == true) {
                "Google Drive"
            } else {
                "Dossier sélectionné"
            }
        }

        val ret = JSObject()
        ret.put("uri", uri.toString())
        ret.put("folderName", folderName)
        call.resolve(ret)
    }


    @PluginMethod
    fun writeBackupToFolder(call: PluginCall) {
        val databaseName = call.getString("database") ?: "nutriscan_local.db"
        val treeUriString = call.getString("treeUri")

        Thread {
            try {
                val db = getDb(databaseName)
                db.rawQuery("PRAGMA wal_checkpoint(PASSIVE);", null).use { it.moveToFirst() }

                val dbFile = context.getDatabasePath(databaseName)
                if (!dbFile.exists()) {
                    call.reject("Base de données introuvable")
                } else if (!treeUriString.isNullOrBlank()) {
                    val treeUri = Uri.parse(treeUriString)
                    val docId = DocumentsContract.getTreeDocumentId(treeUri)
                    val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)

                    try {
                        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, docId)
                        context.contentResolver.query(
                            childrenUri,
                            arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME),
                            null, null, null
                        )?.use { cursor ->
                            while (cursor.moveToNext()) {
                                if (cursor.getString(1) == "nutriscan-backup.sqlite") {
                                    val childDocId = cursor.getString(0)
                                    val childUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childDocId)
                                    DocumentsContract.deleteDocument(context.contentResolver, childUri)
                                }
                            }
                        }
                    } catch (_: Exception) {}

                    val fileUri = DocumentsContract.createDocument(
                        context.contentResolver,
                        docUri,
                        "application/x-sqlite3",
                        "nutriscan-backup.sqlite"
                    ) ?: throw Exception("Échec de création du fichier")

                    context.contentResolver.openOutputStream(fileUri, "wt")?.use { out ->
                        dbFile.inputStream().use { it.copyTo(out) }
                    } ?: throw Exception("Échec d'écriture dans le fichier")

                    call.resolve(JSObject().put("success", true).put("path", treeUriString))
                } else {
                    val values = ContentValues().apply {
                        put(MediaStore.MediaColumns.DISPLAY_NAME, "nutriscan-backup.sqlite")
                        put(MediaStore.MediaColumns.MIME_TYPE, "application/x-sqlite3")
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            put(MediaStore.MediaColumns.RELATIVE_PATH, "Documents/NutriScan")
                        }
                    }
                    val uri = context.contentResolver.insert(MediaStore.Files.getContentUri("external"), values)
                        ?: throw Exception("Impossible de créer le fichier dans Documents/NutriScan")

                    context.contentResolver.openOutputStream(uri, "wt")?.use { out ->
                        dbFile.inputStream().use { it.copyTo(out) }
                    } ?: throw Exception("Impossible d'écrire dans Documents/NutriScan")

                    call.resolve(JSObject().put("success", true).put("path", "Documents/NutriScan/nutriscan-backup.sqlite"))
                }
            } catch (e: Exception) {
                call.reject("Erreur sauvegarde dossier: ${e.message}", e)
            }
        }.start()
    }
}
