package com.nutriscan.app

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.os.Environment
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Android owns the download; installation is always initiated by the user. */
@CapacitorPlugin(name = "ApkUpdater")
class ApkUpdaterPlugin : Plugin() {

  @PluginMethod
  fun canInstall(call: PluginCall) {
    val allowed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      context.packageManager.canRequestPackageInstalls()
    } else true
    call.resolve(JSObject().put("allowed", allowed))
  }

  @PluginMethod
  fun openInstallSettings(call: PluginCall) {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        context.startActivity(Intent(
          Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          Uri.parse("package:${context.packageName}")
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      call.resolve()
    } catch (t: Exception) {
      call.reject(t.message ?: "Impossible d'ouvrir les réglages")
    }
  }

  @PluginMethod
  fun downloadAndInstall(call: PluginCall) {
    val url = call.getString("url")
    val uri = url?.let { Uri.parse(it) }
    if (uri == null || uri.scheme != "https" || uri.host.isNullOrBlank()) {
      call.reject("Une URL HTTPS valide est requise")
      return
    }
    try {
      val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      val prefs = context.getSharedPreferences("apk-updater", Context.MODE_PRIVATE)
      val previous = prefs.getLong("download-id", -1L)
      if (previous != -1L && prefs.getString("url", null) == url) {
        manager.query(DownloadManager.Query().setFilterById(previous))?.use { cursor ->
          if (cursor.moveToFirst()) {
            val status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
            if (status == DownloadManager.STATUS_SUCCESSFUL) {
              val downloaded = manager.getUriForDownloadedFile(previous)
              if (downloaded != null) {
                context.startActivity(Intent(Intent.ACTION_VIEW).apply {
                  setDataAndType(downloaded, "application/vnd.android.package-archive")
                  addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                })
                call.resolve(JSObject().put("queued", false))
                return
              }
            } else if (status == DownloadManager.STATUS_PENDING ||
                       status == DownloadManager.STATUS_RUNNING ||
                       status == DownloadManager.STATUS_PAUSED) {
              call.resolve(JSObject().put("queued", true).put("downloadId", previous))
              return
            }
          }
        }
      }
      val name = (call.getString("fileName") ?: "NutriScan-update.apk")
        .replace(Regex("[^A-Za-z0-9._-]"), "_")
      // Unique destination: never remove an APK or interrupt another system download.
      val destination = "${System.currentTimeMillis()}-$name"
      val request = DownloadManager.Request(uri).apply {
        setTitle(name)
        setDescription("Mise à jour NutriScan")
        setMimeType("application/vnd.android.package-archive")
        setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
        setAllowedOverMetered(true)
        setAllowedOverRoaming(false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, destination)
        } else {
          // No broad storage permission needed on older Android versions.
          setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, destination)
        }
      }
      val id = manager.enqueue(request)
      prefs.edit().putLong("download-id", id).putString("url", url).apply()
      // Resolve on enqueue, not completion: no WebView/thread must remain alive.
      call.resolve(JSObject().put("queued", true).put("downloadId", id))
    } catch (t: Exception) {
      call.reject(t.message ?: "Impossible de lancer le téléchargement Android")
    }
  }
}
