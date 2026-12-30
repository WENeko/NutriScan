package com.nutriscan.app;

import android.os.Bundle;

import app.capgo.plugin.health.HealthPlugin;
import com.getcapacitor.BridgeActivity;
import io.capawesome.capacitorjs.plugins.mlkit.barcodescanning.BarcodeScannerPlugin;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(HealthPlugin.class);
    registerPlugin(com.capacitorjs.plugins.filesystem.FilesystemPlugin.class);
    registerPlugin(com.capacitorjs.plugins.share.SharePlugin.class);
    registerPlugin(ReportDownloadPlugin.class);
    registerPlugin(BoneMassPlugin.class);
    registerPlugin(SportSamplesPlugin.class);
    registerPlugin(LocalAiGalleryPlugin.class);
    registerPlugin(NutriScanWidgetsPlugin.class);
    registerPlugin(AppSettingsPlugin.class);
    registerPlugin(com.capacitorjs.plugins.localnotifications.LocalNotificationsPlugin.class);
    registerPlugin(NutritionWriterPlugin.class);
    registerPlugin(ApkUpdaterPlugin.class);
    registerPlugin(LayaVisionPlugin.class);
    registerPlugin(Camera2Plugin.class);
    registerPlugin(com.nutriscan.app.vlm.LocalVlmPlugin.class);
    registerPlugin(SqliteDatabasePlugin.class);
    registerPlugin(com.capacitorjs.plugins.preferences.PreferencesPlugin.class);
    registerPlugin(BarcodeScannerPlugin.class);
    
    super.onCreate(savedInstanceState);
  }
}
