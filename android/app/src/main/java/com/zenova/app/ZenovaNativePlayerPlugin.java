package com.zenova.app;

import android.app.Activity;
import android.app.UiModeManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ZenovaNativePlayer")
public class ZenovaNativePlayerPlugin extends Plugin {
    private static final ExecutorService TORRSERVER_EXECUTOR = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void play(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.trim().isEmpty()) {
            call.reject("Missing required parameter: url");
            return;
        }

        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Host activity unavailable");
            return;
        }

        String title = call.getString("title", "");
        String subtitleText = call.getString("subtitleText", "");
        String kind = call.getString("kind", "mp4");
        String preferredAudio = call.getString("preferredAudio", "latino");
        String preferredSubtitle = call.getString("preferredSubtitle", "es");
        String accentColor = call.getString("accentColor", "#f0a640");
        JSObject headers = call.getObject("headers");
        JSArray subtitles = call.getArray("subtitles");
        Double initialTimeSec = call.getDouble("initialTimeSec", 0.0);

        Intent intent = new Intent(activity, ExoPlayerActivity.class);
        intent.putExtra("url", url);
        intent.putExtra("title", title);
        intent.putExtra("subtitleText", subtitleText);
        intent.putExtra("kind", kind);
        intent.putExtra("preferredAudio", preferredAudio != null ? preferredAudio : "latino");
        intent.putExtra("preferredSubtitle", preferredSubtitle != null ? preferredSubtitle : "es");
        intent.putExtra("accentColor", accentColor != null ? accentColor : "#f0a640");
        intent.putExtra("headersJson", headers != null ? headers.toString() : null);
        intent.putExtra("subtitlesJson", subtitles != null ? subtitles.toString() : null);
        intent.putExtra("initialTimeSec", initialTimeSec != null ? initialTimeSec : 0.0);

        startActivityForResult(call, intent, "onPlayerResult");
    }

    @ActivityCallback
    private void onPlayerResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }

        Intent data = result != null ? result.getData() : null;
        double currentTime = data != null ? data.getDoubleExtra("currentTimeSec", 0.0) : 0.0;
        double duration = data != null ? data.getDoubleExtra("durationSec", 0.0) : 0.0;
        boolean completed = data != null && data.getBooleanExtra("completed", false);
        boolean hadError = data != null && data.getBooleanExtra("hadError", false);
        boolean switchSource = data != null && data.getBooleanExtra("switchSource", false);
        String errorMessage = data != null ? data.getStringExtra("errorMessage") : null;

        JSObject ret = new JSObject();
        ret.put("currentTime", currentTime);
        ret.put("duration", duration);
        ret.put("completed", completed);
        ret.put("hadError", hadError);
        ret.put("switchSource", switchSource);
        if (errorMessage != null) {
            ret.put("errorMessage", errorMessage);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void isTv(PluginCall call) {
        UiModeManager uiModeManager =
            (UiModeManager) getContext().getSystemService(Context.UI_MODE_SERVICE);
        boolean isTv =
            uiModeManager != null
                && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;

        JSObject ret = new JSObject();
        ret.put("isTv", isTv);
        call.resolve(ret);
    }

    @PluginMethod
    public void exitApp(PluginCall call) {
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(activity::finish);
        }
        call.resolve();
    }

    @PluginMethod
    public void ensureTorrServer(PluginCall call) {
        final Context context = getContext().getApplicationContext();
        TORRSERVER_EXECUTOR.execute(() -> {
            boolean ok = TorrServerManager.ensureRunning(context);
            JSObject ret = new JSObject();
            ret.put("running", ok);
            ret.put("url", "http://127.0.0.1:8090");
            call.resolve(ret);
        });
    }
}
