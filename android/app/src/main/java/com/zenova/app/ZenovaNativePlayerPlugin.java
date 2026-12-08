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
import java.util.ArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ZenovaNativePlayer")
public class ZenovaNativePlayerPlugin extends Plugin {
    private static final ExecutorService TORRSERVER_EXECUTOR = Executors.newSingleThreadExecutor();
    private static final ExecutorService DIRECT_RESOLVER_EXECUTOR = Executors.newCachedThreadPool();
    private boolean playerActive = false;

    @PluginMethod
    public void play(PluginCall call) {
        if (playerActive) {
            call.reject("Player already active");
            return;
        }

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

        String sourceId = call.getString("sourceId");
        String title = call.getString("title", "");
        String subtitleText = call.getString("subtitleText", "");
        String kind = call.getString("kind", "mp4");
        String preferredAudio = call.getString("preferredAudio", "latino");
        String preferredSubtitle = call.getString("preferredSubtitle", "es");
        String accentColor = call.getString("accentColor", "#f0a640");
        JSObject headers = call.getObject("headers");
        JSArray subtitles = call.getArray("subtitles");
        JSArray fallbackSources = call.getArray("fallbackSources");
        Double initialTimeSec = call.getDouble("initialTimeSec", 0.0);
        Boolean hasNextEpisode = call.getBoolean("hasNextEpisode", false);
        String nextEpisodeLabel = call.getString("nextEpisodeLabel", "");
        Boolean hasEpisodes = call.getBoolean("hasEpisodes", false);
        Boolean autoplayNext = call.getBoolean("autoplayNext", true);
        String targetFilename = call.getString("targetFilename");
        String imdbId = call.getString("imdbId");
        Integer season = call.getInt("season", -1);
        Integer episode = call.getInt("episode", -1);
        Boolean isMovie = call.getBoolean("isMovie", false);
        String torrHash = call.getString("torrHash");
        Boolean hasExplicitFileIdx = call.getBoolean("hasExplicitFileIdx", false);

        Intent intent = new Intent(activity, ExoPlayerActivity.class);
        intent.putExtra("sourceId", sourceId);
        intent.putExtra("url", url);
        intent.putExtra("title", title);
        intent.putExtra("subtitleText", subtitleText);
        intent.putExtra("kind", kind);
        intent.putExtra("preferredAudio", preferredAudio != null ? preferredAudio : "latino");
        intent.putExtra("preferredSubtitle", preferredSubtitle != null ? preferredSubtitle : "es");
        intent.putExtra("accentColor", accentColor != null ? accentColor : "#f0a640");
        intent.putExtra("headersJson", headers != null ? headers.toString() : null);
        intent.putExtra("subtitlesJson", subtitles != null ? subtitles.toString() : null);
        intent.putExtra("fallbackSourcesJson", fallbackSources != null ? fallbackSources.toString() : null);
        intent.putExtra("initialTimeSec", initialTimeSec != null ? initialTimeSec : 0.0);
        intent.putExtra("hasNextEpisode", hasNextEpisode != null && hasNextEpisode);
        intent.putExtra("nextEpisodeLabel", nextEpisodeLabel != null ? nextEpisodeLabel : "");
        intent.putExtra("hasEpisodes", hasEpisodes != null && hasEpisodes);
        intent.putExtra("autoplayNext", autoplayNext == null || autoplayNext);
        intent.putExtra("targetFilename", targetFilename);
        intent.putExtra("imdbId", imdbId);
        intent.putExtra("season", season != null ? season : -1);
        intent.putExtra("episode", episode != null ? episode : -1);
        intent.putExtra("isMovie", isMovie != null && isMovie);
        intent.putExtra("torrHash", torrHash);
        intent.putExtra("hasExplicitFileIdx", hasExplicitFileIdx != null && hasExplicitFileIdx);

        playerActive = true;
        try {
            startActivityForResult(call, intent, "onPlayerResult");
        } catch (Exception e) {
            playerActive = false;
            call.reject("Failed to start player activity", e);
        }
    }

    @ActivityCallback
    private void onPlayerResult(PluginCall call, ActivityResult result) {
        playerActive = false;
        if (call == null) {
            return;
        }

        Intent data = result != null ? result.getData() : null;
        double currentTime = data != null ? data.getDoubleExtra("currentTimeSec", 0.0) : 0.0;
        double duration = data != null ? data.getDoubleExtra("durationSec", 0.0) : 0.0;
        boolean completed = data != null && data.getBooleanExtra("completed", false);
        boolean hadError = data != null && data.getBooleanExtra("hadError", false);
        boolean switchSource = data != null && data.getBooleanExtra("switchSource", false);
        boolean openEpisodes = data != null && data.getBooleanExtra("openEpisodes", false);
        boolean nextEpisode = data != null && data.getBooleanExtra("nextEpisode", false);
        String errorMessage = data != null ? data.getStringExtra("errorMessage") : null;
        String activeSourceId = data != null ? data.getStringExtra("activeSourceId") : null;
        ArrayList<String> failedIds =
            data != null ? data.getStringArrayListExtra("failedSourceIds") : null;

        JSObject ret = new JSObject();
        ret.put("currentTime", currentTime);
        ret.put("duration", duration);
        ret.put("completed", completed);
        ret.put("hadError", hadError);
        ret.put("switchSource", switchSource);
        ret.put("openEpisodes", openEpisodes);
        ret.put("nextEpisode", nextEpisode);
        if (errorMessage != null) {
            ret.put("errorMessage", errorMessage);
        }
        if (activeSourceId != null) {
            ret.put("activeSourceId", activeSourceId);
        }
        if (failedIds != null && !failedIds.isEmpty()) {
            JSArray arr = new JSArray();
            for (String id : failedIds) {
                arr.put(id);
            }
            ret.put("failedSourceIds", arr);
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

    @PluginMethod
    public void resolveDirectStreams(PluginCall call) {
        final String imdbId = call.getString("imdbId", "");
        final String type = call.getString("type", "movie");
        final Integer seasonVal = call.getInt("season", 1);
        final Integer episodeVal = call.getInt("episode", 1);
        final String preferredAudio = call.getString("preferredAudio", "latino");
        final int season = seasonVal != null ? seasonVal : 1;
        final int episode = episodeVal != null ? episodeVal : 1;

        DIRECT_RESOLVER_EXECUTOR.execute(() -> {
            try {
                org.json.JSONArray streams = DirectHlsResolver.resolve(
                    imdbId,
                    type,
                    season,
                    episode,
                    preferredAudio
                );
                JSArray arr = new JSArray();
                for (int i = 0; i < streams.length(); i++) {
                    org.json.JSONObject item = streams.optJSONObject(i);
                    if (item != null) {
                        arr.put(JSObject.fromJSONObject(item));
                    }
                }
                JSObject ret = new JSObject();
                ret.put("streams", arr);
                call.resolve(ret);
            } catch (Exception e) {
                JSObject ret = new JSObject();
                ret.put("streams", new JSArray());
                call.resolve(ret);
            }
        });
    }
}
