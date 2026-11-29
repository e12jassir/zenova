package com.zenova.app;

import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.annotation.OptIn;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.Tracks;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

@OptIn(markerClass = UnstableApi.class)
public class ExoPlayerActivity extends AppCompatActivity {

    private static final String DEFAULT_USER_AGENT =
        "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36";
    private static final Pattern LAT_TOKEN_PATTERN = Pattern.compile("(^|[^a-z0-9])lat([^a-z0-9]|$)");
    private static final Pattern ES_TOKEN_PATTERN = Pattern.compile("(^|[^a-z0-9])(es|spa)([^a-z0-9]|$)");
    private static final Pattern EN_TOKEN_PATTERN = Pattern.compile("(^|[^a-z0-9])(en|eng)([^a-z0-9]|$)");

    private ExoPlayer player;
    private PlayerView playerView;
    private LinearLayout topBar;
    private View loadingOverlay;
    private TextView loadingText;

    private final Handler statusHandler = new Handler(Looper.getMainLooper());
    private ExecutorService statusExecutor;
    private boolean statusPolling = false;
    private final Runnable statusPollRunnable = new Runnable() {
        @Override
        public void run() {
            if (!statusPolling || isDestroyed() || isFinishing()) return;
            if (loadingOverlay != null && loadingOverlay.getVisibility() == View.VISIBLE) {
                pollTorrServerStatusOnce();
                statusHandler.postDelayed(this, 1200L);
            }
        }
    };

    private String playbackUrl;
    private String playbackKind;
    private String preferredAudio = "latino";
    private String preferredSubtitle = "es";
    private int accentColor = 0xFFF0A640;
    private List<MediaItem.SubtitleConfiguration> subtitleConfigs;
    private boolean retriedAsHls = false;
    private double initialTimeSec = 0.0;

    private boolean hasAutoSelectedAudio = false;
    private boolean userSelectedAudioTrack = false;
    private boolean hasAutoSelectedText = false;
    private boolean userSelectedTextTrack = false;

    private boolean finished = false;
    private boolean completed = false;
    private boolean hadError = false;
    private String errorMessage = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        setupFullscreen();
        setContentView(R.layout.activity_exoplayer);

        Intent intent = getIntent();
        playbackUrl = intent.getStringExtra("url");
        String title = intent.getStringExtra("title");
        String subtitleText = intent.getStringExtra("subtitleText");
        playbackKind = intent.getStringExtra("kind");
        preferredAudio = normalizePreference(intent.getStringExtra("preferredAudio"), "latino");
        preferredSubtitle = normalizePreference(intent.getStringExtra("preferredSubtitle"), "es");
        String rawAccent = intent.getStringExtra("accentColor");
        if (!TextUtils.isEmpty(rawAccent)) {
            try {
                accentColor = Color.parseColor(rawAccent);
            } catch (IllegalArgumentException ignored) {
                accentColor = 0xFFF0A640;
            }
        }
        String headersJson = intent.getStringExtra("headersJson");
        String subtitlesJson = intent.getStringExtra("subtitlesJson");
        initialTimeSec = intent.getDoubleExtra("initialTimeSec", 0.0);

        FrameLayout root = findViewById(R.id.exo_root);
        playerView = findViewById(R.id.exo_player_view);
        loadingOverlay = findViewById(R.id.exo_loading_overlay);
        loadingText = findViewById(R.id.exo_loading_text);

        playerView.setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER);
        View internalBuffering = playerView.findViewById(androidx.media3.ui.R.id.exo_buffering);
        if (internalBuffering != null) {
            internalBuffering.setVisibility(View.GONE);
        }
        playerView.setShowSubtitleButton(true);
        playerView.setUseController(false);
        playerView.hideController();

        topBar = buildTopOverlay(title, subtitleText);
        topBar.setVisibility(View.VISIBLE);
        root.addView(topBar);

        playerView.setControllerVisibilityListener(
            (PlayerView.ControllerVisibilityListener) visibility -> topBar.setVisibility(visibility)
        );

        if (TextUtils.isEmpty(playbackUrl)) {
            hadError = true;
            errorMessage = "Missing playback URL";
            finishWithResult();
            return;
        }

        DefaultHttpDataSource.Factory dataSourceFactory = new DefaultHttpDataSource.Factory()
            .setUserAgent(DEFAULT_USER_AGENT)
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(25_000)
            .setReadTimeoutMs(30_000);

        Map<String, String> headers = parseHeaders(headersJson);
        if (!headers.isEmpty()) {
            dataSourceFactory.setDefaultRequestProperties(headers);
        }

        subtitleConfigs = parseSubtitles(subtitlesJson);

        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(15_000, 50_000, 1_200, 2_500)
            .build();

        player = new ExoPlayer.Builder(this)
            .setLoadControl(loadControl)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory))
            .build();
        applyTrackSelectionPreferences();

        player.addListener(new Player.Listener() {
            @Override
            public void onTracksChanged(Tracks tracks) {
                autoSelectPreferredAudioIfNeeded(tracks);
                autoSelectPreferredSubtitleIfNeeded(tracks);
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                if (!retriedAsHls
                    && "hls".equalsIgnoreCase(playbackKind)
                    && !playbackUrl.toLowerCase(Locale.US).contains(".m3u8")) {
                    retriedAsHls = true;
                    player.setMediaItem(buildMediaItem(playbackUrl, true, subtitleConfigs));
                    if (initialTimeSec > 10.0) {
                        player.seekTo((long) (initialTimeSec * 1000.0));
                    }
                    player.prepare();
                    player.setPlayWhenReady(true);
                    return;
                }
                hadError = true;
                errorMessage = error.getMessage();
                finishWithResult();
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                boolean buffering = playbackState == Player.STATE_BUFFERING;
                loadingOverlay.setVisibility(buffering ? View.VISIBLE : View.GONE);
                if (buffering) {
                    startStatusPollingIfLocal();
                } else {
                    stopStatusPolling();
                }
                if (playbackState == Player.STATE_READY) {
                    playerView.setUseController(true);
                }
                if (playbackState == Player.STATE_ENDED) {
                    completed = true;
                    finishWithResult();
                }
            }

            @Override
            public void onRenderedFirstFrame() {
                stopStatusPolling();
                loadingOverlay.setVisibility(View.GONE);
                playerView.setUseController(true);
            }
        });

        playerView.setPlayer(player);
        if (playbackUrl.startsWith("http://127.0.0.1:8090") && loadingText != null) {
            loadingText.setText("Conectando P2P…");
            startStatusPollingIfLocal();
        }
        player.setMediaItem(buildMediaItem(playbackUrl, false, subtitleConfigs));

        if (initialTimeSec > 10.0) {
            player.seekTo((long) (initialTimeSec * 1000.0));
        }

        player.prepare();
        player.setPlayWhenReady(true);
    }

    private MediaItem buildMediaItem(
        String url,
        boolean forceHls,
        List<MediaItem.SubtitleConfiguration> subtitleConfigs
    ) {
        MediaItem.Builder builder = new MediaItem.Builder().setUri(url);
        if (forceHls || url.toLowerCase(Locale.US).contains(".m3u8")) {
            builder.setMimeType(MimeTypes.APPLICATION_M3U8);
        }
        if (subtitleConfigs != null && !subtitleConfigs.isEmpty()) {
            builder.setSubtitleConfigurations(subtitleConfigs);
        }
        return builder.build();
    }

    private void setupFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(
            getWindow(),
            getWindow().getDecorView()
        );
        if (controller != null) {
            controller.hide(WindowInsetsCompat.Type.systemBars());
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
        }
    }

    private LinearLayout buildTopOverlay(String title, String subtitleText) {
        LinearLayout bar = new LinearLayout(this);
        FrameLayout.LayoutParams barParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.TOP
        );
        bar.setLayoutParams(barParams);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(16), dp(18), dp(20), dp(28));

        GradientDrawable gradient = new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[] { 0xCC000000, 0x66000000, 0x00000000 }
        );
        bar.setBackground(gradient);

        ImageButton backButton = new ImageButton(this);
        LinearLayout.LayoutParams backParams = new LinearLayout.LayoutParams(dp(44), dp(44));
        backParams.setMarginEnd(dp(12));
        backButton.setLayoutParams(backParams);
        backButton.setImageResource(androidx.appcompat.R.drawable.abc_ic_ab_back_material);
        backButton.setColorFilter(Color.WHITE);
        TypedValue outValue = new TypedValue();
        if (getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, outValue, true)) {
            backButton.setBackgroundResource(outValue.resourceId);
        } else {
            backButton.setBackgroundColor(Color.TRANSPARENT);
        }
        backButton.setContentDescription("Back");
        backButton.setFocusable(true);
        backButton.setOnClickListener(v -> finishWithResult());
        bar.addView(backButton);

        LinearLayout textContainer = new LinearLayout(this);
        textContainer.setLayoutParams(new LinearLayout.LayoutParams(
            0,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            1f
        ));
        textContainer.setOrientation(LinearLayout.VERTICAL);

        TextView titleView = new TextView(this);
        titleView.setText(!TextUtils.isEmpty(title) ? title : "");
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setMaxLines(1);
        titleView.setEllipsize(TextUtils.TruncateAt.END);
        textContainer.addView(titleView);

        if (!TextUtils.isEmpty(subtitleText)) {
            TextView subtitleView = new TextView(this);
            subtitleView.setText(subtitleText);
            subtitleView.setTextColor(0xFFB3B3B3);
            subtitleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            subtitleView.setMaxLines(1);
            subtitleView.setEllipsize(TextUtils.TruncateAt.END);
            textContainer.addView(subtitleView);
        }

        bar.addView(textContainer);

        bar.setClipChildren(false);
        bar.setClipToPadding(false);

        bar.addView(createTopActionButton("Audio", v -> showAudioTrackDialog()));
        bar.addView(createTopActionButton("Subs", v -> showSubtitleTrackDialog()));
        bar.addView(createTopActionButton("Fuentes", v -> finishWithResult(false, null, true)));
        return bar;
    }

    private TextView createTopActionButton(String label, View.OnClickListener onClick) {
        TextView btn = new TextView(this);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        params.setMarginStart(dp(8));
        btn.setLayoutParams(params);
        btn.setText(label);
        btn.setTextColor(Color.WHITE);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setGravity(Gravity.CENTER);
        btn.setMinHeight(dp(44));
        btn.setPadding(dp(14), dp(8), dp(14), dp(8));
        btn.setBackground(createTopButtonBackground());
        btn.setFocusable(true);
        btn.setFocusableInTouchMode(true);
        btn.setClickable(true);
        btn.setOnClickListener(onClick);
        return btn;
    }

    private StateListDrawable createTopButtonBackground() {
        int focusFill = (accentColor & 0x00FFFFFF) | 0x33000000;
        GradientDrawable focused = new GradientDrawable();
        focused.setColor(focusFill);
        focused.setCornerRadius(dp(22));
        focused.setStroke(dp(2), accentColor);

        GradientDrawable pressed = new GradientDrawable();
        pressed.setColor(0x66FFFFFF);
        pressed.setCornerRadius(dp(22));
        pressed.setStroke(dp(1), Color.WHITE);

        GradientDrawable normal = new GradientDrawable();
        normal.setColor(0x88090807);
        normal.setCornerRadius(dp(22));
        normal.setStroke(dp(1), 0x4DFFFFFF);

        StateListDrawable states = new StateListDrawable();
        states.addState(new int[] { android.R.attr.state_focused }, focused);
        states.addState(new int[] { android.R.attr.state_pressed }, pressed);
        states.addState(new int[] {}, normal);
        return states;
    }

    private Map<String, String> parseHeaders(String headersJson) {
        Map<String, String> map = new HashMap<>();
        if (TextUtils.isEmpty(headersJson)) {
            return map;
        }
        try {
            JSONObject obj = new JSONObject(headersJson);
            Iterator<String> keys = obj.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                if (!TextUtils.isEmpty(key) && !obj.isNull(key)) {
                    String val = obj.optString(key, "");
                    if (!val.isEmpty()) {
                        map.put(key, val);
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return map;
    }

    private List<MediaItem.SubtitleConfiguration> parseSubtitles(String subtitlesJson) {
        List<MediaItem.SubtitleConfiguration> list = new ArrayList<>();
        if (TextUtils.isEmpty(subtitlesJson)) {
            return list;
        }
        try {
            JSONArray array = new JSONArray(subtitlesJson);
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item == null) continue;
                String subUrl = item.optString("url", "").trim();
                if (subUrl.isEmpty()) continue;

                String label = item.optString("label", "Subtitles");
                String lang = item.optString("lang", "und");
                String lower = subUrl.toLowerCase(Locale.US);
                int qIdx = lower.indexOf('?');
                String pathOnly = qIdx >= 0 ? lower.substring(0, qIdx) : lower;
                String mimeType = pathOnly.endsWith(".srt")
                    ? MimeTypes.APPLICATION_SUBRIP
                    : MimeTypes.TEXT_VTT;

                MediaItem.SubtitleConfiguration config =
                    new MediaItem.SubtitleConfiguration.Builder(Uri.parse(subUrl))
                        .setMimeType(mimeType)
                        .setLabel(label)
                        .setLanguage(lang)
                        .build();
                list.add(config);
            }
        } catch (Exception ignored) {
        }
        return list;
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int keyCode = event.getKeyCode();
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            if (keyCode == KeyEvent.KEYCODE_BACK) {
                finishWithResult();
                return true;
            }
            if (player != null && playerView != null && !playerView.isControllerFullyVisible()) {
                if (keyCode == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                    || keyCode == KeyEvent.KEYCODE_DPAD_CENTER
                    || keyCode == KeyEvent.KEYCODE_ENTER) {
                    if (player.isPlaying()) {
                        player.pause();
                    } else {
                        player.play();
                    }
                    playerView.showController();
                    return true;
                }
                if (keyCode == KeyEvent.KEYCODE_DPAD_LEFT) {
                    player.seekTo(Math.max(0L, player.getCurrentPosition() - 10_000L));
                    playerView.showController();
                    return true;
                }
                if (keyCode == KeyEvent.KEYCODE_DPAD_RIGHT) {
                    player.seekTo(player.getCurrentPosition() + 10_000L);
                    playerView.showController();
                    return true;
                }
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private void finishWithResult() {
        finishWithResult(this.completed, this.errorMessage, false);
    }

    private void finishWithResult(boolean completed, String errorMessage) {
        finishWithResult(completed, errorMessage, false);
    }

    private void finishWithResult(boolean completed, String errorMessage, boolean switchSource) {
        if (finished) {
            return;
        }
        finished = true;
        this.completed = completed;
        this.errorMessage = errorMessage;

        double currentTimeSec = 0.0;
        double durationSec = 0.0;
        if (player != null) {
            long posMs = Math.max(0L, player.getCurrentPosition());
            long rawDurMs = player.getDuration();
            long durMs = (rawDurMs == C.TIME_UNSET || rawDurMs < 0L) ? 0L : rawDurMs;
            currentTimeSec = posMs / 1000.0;
            durationSec = durMs / 1000.0;
        }

        Intent data = new Intent();
        data.putExtra("currentTimeSec", currentTimeSec);
        data.putExtra("durationSec", durationSec);
        data.putExtra("completed", completed);
        data.putExtra("hadError", hadError);
        data.putExtra("switchSource", switchSource);
        data.putExtra("errorMessage", errorMessage);

        setResult(RESULT_OK, data);
        finish();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (player != null) {
            player.pause();
        }
    }

    @Override
    protected void onDestroy() {
        stopStatusPolling();
        if (statusExecutor != null) {
            statusExecutor.shutdownNow();
            statusExecutor = null;
        }
        super.onDestroy();
        if (player != null) {
            player.release();
            player = null;
        }
    }

    private void startStatusPollingIfLocal() {
        if (playbackUrl == null || !playbackUrl.startsWith("http://127.0.0.1:8090")) return;
        if (statusPolling) return;
        if (statusExecutor == null) {
            statusExecutor = Executors.newSingleThreadExecutor();
        }
        statusPolling = true;
        statusHandler.removeCallbacks(statusPollRunnable);
        statusHandler.postDelayed(statusPollRunnable, 500L);
    }

    private void stopStatusPolling() {
        statusPolling = false;
        statusHandler.removeCallbacks(statusPollRunnable);
    }

    private void pollTorrServerStatusOnce() {
        if (statusExecutor == null || statusExecutor.isShutdown()) return;
        statusExecutor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL("http://127.0.0.1:8090/torrents");
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setDoOutput(true);
                conn.setConnectTimeout(800);
                conn.setReadTimeout(800);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write("{\"action\":\"list\"}".getBytes(StandardCharsets.UTF_8));
                }
                if (conn.getResponseCode() != 200) return;
                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream()))) {
                    String line;
                    while ((line = br.readLine()) != null) {
                        sb.append(line);
                    }
                }
                JSONArray list = new JSONArray(sb.toString());
                if (list.length() == 0) return;
                JSONObject active = null;
                for (int i = 0; i < list.length(); i++) {
                    JSONObject obj = list.optJSONObject(i);
                    if (obj == null) continue;
                    int stat = obj.optInt("stat", 0);
                    if (stat >= 2 && stat <= 4) {
                        active = obj;
                        break;
                    }
                }
                if (active == null) active = list.optJSONObject(0);
                if (active == null) return;

                int seeds = active.optInt("connected_seeders", 0);
                int peers = active.optInt("active_peers", 0);
                double speedBytes = active.optDouble("download_speed", 0.0);
                String speedLabel = speedBytes >= 1048576.0
                    ? String.format(Locale.US, "%.1f MB/s", speedBytes / 1048576.0)
                    : String.format(Locale.US, "%d KB/s", Math.round(speedBytes / 1024.0));
                int shownPeers = seeds > 0 ? seeds : peers;
                String label = shownPeers > 0
                    ? String.format(Locale.US, "Cargando video… %d seeds · %s", shownPeers, speedLabel)
                    : "Buscando peers P2P…";
                runOnUiThread(() -> {
                    if (loadingText != null && loadingOverlay.getVisibility() == View.VISIBLE) {
                        loadingText.setText(label);
                    }
                });
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private void applyTrackSelectionPreferences() {
        if (player == null) return;
        TrackSelectionParameters.Builder builder = player.getTrackSelectionParameters().buildUpon();

        if ("latino".equals(preferredAudio)) {
            builder.setPreferredAudioLanguages("es-419", "es-MX", "es", "spa", "lat");
        } else if ("castellano".equals(preferredAudio)) {
            builder.setPreferredAudioLanguages("es-ES", "es", "spa");
        } else if ("original".equals(preferredAudio)) {
            builder.setPreferredAudioLanguages("en", "eng");
        }

        if ("es".equals(preferredSubtitle)) {
            builder.setPreferredTextLanguages("es-419", "es-MX", "es-ES", "es", "spa");
            builder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false);
        } else if ("en".equals(preferredSubtitle)) {
            builder.setPreferredTextLanguages("en", "eng");
            builder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false);
        } else if ("off".equals(preferredSubtitle)) {
            builder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true);
        }

        player.setTrackSelectionParameters(builder.build());
    }

    private void autoSelectPreferredAudioIfNeeded(Tracks tracks) {
        if (player == null || userSelectedAudioTrack || hasAutoSelectedAudio) return;
        if (!"latino".equals(preferredAudio) && !"castellano".equals(preferredAudio)) {
            return;
        }

        boolean anySupportedAudio = false;
        int selectedScore = -1;
        int bestScore = 0;
        Tracks.Group bestGroup = null;
        int bestTrackIndex = -1;

        for (Tracks.Group group : tracks.getGroups()) {
            if (group.getType() != C.TRACK_TYPE_AUDIO) continue;
            for (int i = 0; i < group.length; i++) {
                if (!group.isTrackSupported(i)) continue;
                anySupportedAudio = true;
                int score = scoreAudioTrack(group.getTrackFormat(i), preferredAudio);
                if (group.isTrackSelected(i)) {
                    selectedScore = Math.max(selectedScore, score);
                }
                if (score > bestScore) {
                    bestScore = score;
                    bestGroup = group;
                    bestTrackIndex = i;
                }
            }
        }

        if (!anySupportedAudio) return;
        hasAutoSelectedAudio = true;

        if (bestGroup != null && bestScore > selectedScore && bestScore > 0) {
            player.setTrackSelectionParameters(
                player.getTrackSelectionParameters()
                    .buildUpon()
                    .setOverrideForType(new TrackSelectionOverride(bestGroup.getMediaTrackGroup(), bestTrackIndex))
                    .build()
            );
        }
    }

    private void autoSelectPreferredSubtitleIfNeeded(Tracks tracks) {
        if (player == null || userSelectedTextTrack || hasAutoSelectedText) return;
        if ("off".equals(preferredSubtitle)) return;
        if (!"es".equals(preferredSubtitle) && !"en".equals(preferredSubtitle)) return;

        boolean anySupportedText = false;
        int selectedScore = -1;
        int bestScore = 0;
        Tracks.Group bestGroup = null;
        int bestTrackIndex = -1;

        for (Tracks.Group group : tracks.getGroups()) {
            if (group.getType() != C.TRACK_TYPE_TEXT) continue;
            for (int i = 0; i < group.length; i++) {
                if (!group.isTrackSupported(i)) continue;
                anySupportedText = true;
                int score = scoreSubtitleTrack(group.getTrackFormat(i), preferredSubtitle);
                if (group.isTrackSelected(i)) {
                    selectedScore = Math.max(selectedScore, score);
                }
                if (score > bestScore) {
                    bestScore = score;
                    bestGroup = group;
                    bestTrackIndex = i;
                }
            }
        }

        if (!anySupportedText) return;
        hasAutoSelectedText = true;

        if (bestGroup != null && bestScore > selectedScore && bestScore > 0) {
            player.setTrackSelectionParameters(
                player.getTrackSelectionParameters()
                    .buildUpon()
                    .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                    .setOverrideForType(new TrackSelectionOverride(bestGroup.getMediaTrackGroup(), bestTrackIndex))
                    .build()
            );
        }
    }

    private int scoreAudioTrack(Format format, String audioPref) {
        String lang = safeLower(format.language);
        String label = safeLower(format.label);

        boolean isLatino =
            "lat".equals(lang)
                || "es-419".equals(lang)
                || "es-mx".equals(lang)
                || "es-la".equals(lang)
                || label.contains("latino")
                || label.contains("latina")
                || label.contains("latam")
                || label.contains("latin")
                || label.contains("es-419")
                || label.contains("es-mx")
                || LAT_TOKEN_PATTERN.matcher(label).find();

        boolean isCastellano =
            "es-es".equals(lang)
                || label.contains("castellano")
                || label.contains("es-es")
                || label.contains("españa")
                || label.contains("espana")
                || label.contains("spain");

        boolean isGenericSpanish =
            "es".equals(lang)
                || "spa".equals(lang)
                || lang.startsWith("es-")
                || label.contains("español")
                || label.contains("espanol")
                || label.contains("spanish")
                || ES_TOKEN_PATTERN.matcher(label).find();

        boolean isDual = label.contains("dual");

        if ("latino".equals(audioPref)) {
            if (isLatino) return 100;
            if (isGenericSpanish && !isCastellano) return 70;
            if (isCastellano) return 40;
            if (isDual) return 20;
            return 0;
        }

        if ("castellano".equals(audioPref)) {
            if (isCastellano) return 100;
            if (isGenericSpanish && !isLatino) return 70;
            if (isLatino) return 40;
            if (isDual) return 20;
            return 0;
        }

        return 0;
    }

    private int scoreSubtitleTrack(Format format, String subPref) {
        String lang = safeLower(format.language);
        String label = safeLower(format.label);
        boolean isForced = label.contains("forced") || label.contains("forzado")
            || (format.selectionFlags & C.SELECTION_FLAG_FORCED) != 0;

        int score = 0;
        if ("es".equals(subPref)) {
            boolean isLatino =
                "lat".equals(lang)
                    || "es-419".equals(lang)
                    || "es-mx".equals(lang)
                    || "es-la".equals(lang)
                    || label.contains("latino")
                    || label.contains("latina")
                    || label.contains("latam")
                    || label.contains("es-419")
                    || label.contains("es-mx")
                    || LAT_TOKEN_PATTERN.matcher(label).find();
            boolean isCastellano =
                "es-es".equals(lang)
                    || label.contains("castellano")
                    || label.contains("es-es")
                    || label.contains("españa")
                    || label.contains("espana");
            boolean isSpanish =
                "es".equals(lang)
                    || "spa".equals(lang)
                    || lang.startsWith("es-")
                    || label.contains("español")
                    || label.contains("espanol")
                    || label.contains("spanish")
                    || ES_TOKEN_PATTERN.matcher(label).find();

            if (isLatino) score = 100;
            else if (isSpanish && !isCastellano) score = 80;
            else if (isCastellano) score = 70;
        } else if ("en".equals(subPref)) {
            boolean isEnglish =
                "en".equals(lang)
                    || "eng".equals(lang)
                    || lang.startsWith("en-")
                    || label.contains("english")
                    || label.contains("inglés")
                    || label.contains("ingles")
                    || EN_TOKEN_PATTERN.matcher(label).find();
            if (isEnglish) score = 100;
        }

        if (score > 0 && isForced) {
            score -= 10;
        }
        return score;
    }

    private void showAudioTrackDialog() {
        if (player == null) return;
        List<TrackChoice> choices = collectTrackChoices(player.getCurrentTracks(), C.TRACK_TYPE_AUDIO, true);

        AlertDialog.Builder builder =
            new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert);
        builder.setTitle("Pista de audio");

        if (choices.isEmpty()) {
            builder.setMessage("No hay pistas de audio disponibles para esta fuente.");
            builder.setNeutralButton("Cambiar fuente", (dialog, which) -> finishWithResult(false, null, true));
            builder.setPositiveButton("Cerrar", null);
            builder.show();
            return;
        }

        CharSequence[] items = new CharSequence[choices.size()];
        int checkedIndex = -1;
        for (int i = 0; i < choices.size(); i++) {
            TrackChoice c = choices.get(i);
            items[i] = c.selected ? "✓ " + c.displayLabel : c.displayLabel;
            if (c.selected && checkedIndex < 0) {
                checkedIndex = i;
            }
        }

        builder.setSingleChoiceItems(items, checkedIndex, (dialog, which) -> {
            TrackChoice chosen = choices.get(which);
            userSelectedAudioTrack = true;
            hasAutoSelectedAudio = true;
            player.setTrackSelectionParameters(
                player.getTrackSelectionParameters()
                    .buildUpon()
                    .setOverrideForType(new TrackSelectionOverride(chosen.group.getMediaTrackGroup(), chosen.trackIndex))
                    .build()
            );
            dialog.dismiss();
        });
        builder.setNeutralButton("Cambiar fuente", (dialog, which) -> finishWithResult(false, null, true));
        builder.setNegativeButton("Cerrar", null);
        builder.show();
    }

    private void showSubtitleTrackDialog() {
        if (player == null) return;
        List<TrackChoice> choices = collectTrackChoices(player.getCurrentTracks(), C.TRACK_TYPE_TEXT, false);
        boolean textDisabled =
            player.getTrackSelectionParameters().disabledTrackTypes.contains(C.TRACK_TYPE_TEXT);

        CharSequence[] items = new CharSequence[choices.size() + 1];
        int checkedIndex = 0;
        for (int i = 0; i < choices.size(); i++) {
            TrackChoice c = choices.get(i);
            boolean active = !textDisabled && c.selected;
            items[i + 1] = active ? "✓ " + c.displayLabel : c.displayLabel;
            if (active && checkedIndex == 0) {
                checkedIndex = i + 1;
            }
        }
        items[0] = checkedIndex == 0 ? "✓ Desactivados" : "Desactivados";

        AlertDialog.Builder builder =
            new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert);
        builder.setTitle("Subtítulos");
        builder.setSingleChoiceItems(items, checkedIndex, (dialog, which) -> {
            userSelectedTextTrack = true;
            hasAutoSelectedText = true;
            TrackSelectionParameters.Builder paramsBuilder =
                player.getTrackSelectionParameters().buildUpon();
            if (which == 0) {
                paramsBuilder.clearOverridesOfType(C.TRACK_TYPE_TEXT);
                paramsBuilder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true);
            } else {
                TrackChoice chosen = choices.get(which - 1);
                paramsBuilder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false);
                paramsBuilder.setOverrideForType(
                    new TrackSelectionOverride(chosen.group.getMediaTrackGroup(), chosen.trackIndex)
                );
            }
            player.setTrackSelectionParameters(paramsBuilder.build());
            dialog.dismiss();
        });
        builder.setNegativeButton("Cerrar", null);
        builder.show();
    }

    private List<TrackChoice> collectTrackChoices(
        Tracks tracks,
        @C.TrackType int trackType,
        boolean isAudio
    ) {
        List<TrackChoice> list = new ArrayList<>();
        int index = 1;
        for (Tracks.Group group : tracks.getGroups()) {
            if (group.getType() != trackType) continue;
            for (int i = 0; i < group.length; i++) {
                if (!group.isTrackSupported(i)) continue;
                String displayLabel = formatTrackLabel(group.getTrackFormat(i), index, isAudio);
                list.add(new TrackChoice(group, i, displayLabel, group.isTrackSelected(i)));
                index++;
            }
        }
        return list;
    }

    private String formatTrackLabel(Format format, int fallbackIndex, boolean isAudio) {
        String rawLabel = format.label != null ? format.label.trim() : "";
        String langName = normalizeLanguageName(format.language);

        StringBuilder sb = new StringBuilder();
        if (!rawLabel.isEmpty() && !langName.isEmpty()) {
            String lowerLabel = rawLabel.toLowerCase(Locale.ROOT);
            String lowerLang = langName.toLowerCase(Locale.ROOT);
            if (lowerLabel.contains(lowerLang) || lowerLang.contains(lowerLabel)) {
                sb.append(rawLabel.length() >= langName.length() ? rawLabel : langName);
            } else {
                sb.append(rawLabel).append(" · ").append(langName);
            }
        } else if (!rawLabel.isEmpty()) {
            sb.append(rawLabel);
        } else if (!langName.isEmpty()) {
            sb.append(langName);
        } else {
            sb.append(isAudio ? "Pista " : "Subtítulo ").append(fallbackIndex);
        }

        if (isAudio) {
            String channels = formatChannelLayout(format.channelCount);
            String codec = formatShortCodec(format.sampleMimeType, format.codecs);
            if (!channels.isEmpty() || !codec.isEmpty()) {
                sb.append(" (");
                if (!channels.isEmpty()) {
                    sb.append(channels);
                }
                if (!channels.isEmpty() && !codec.isEmpty()) {
                    sb.append(" · ");
                }
                if (!codec.isEmpty()) {
                    sb.append(codec);
                }
                sb.append(")");
            }
        }
        return sb.toString();
    }

    private String normalizeLanguageName(String language) {
        if (TextUtils.isEmpty(language)) return "";
        String norm = language.trim().replace('_', '-').toLowerCase(Locale.ROOT);
        if (norm.isEmpty() || "und".equals(norm) || "unk".equals(norm)) return "";
        if ("es-419".equals(norm) || "es-mx".equals(norm) || "es-la".equals(norm) || "lat".equals(norm)) {
            return "Español Latino";
        }
        if ("es-es".equals(norm)) {
            return "Español (España)";
        }
        if ("es".equals(norm) || "spa".equals(norm) || norm.startsWith("es-")) {
            return "Español";
        }
        if ("en".equals(norm) || "eng".equals(norm) || norm.startsWith("en-")) {
            return "Inglés";
        }
        if ("pt-br".equals(norm)) {
            return "Portugués (Brasil)";
        }
        if ("pt".equals(norm) || "por".equals(norm) || norm.startsWith("pt-")) {
            return "Portugués";
        }
        if ("fr".equals(norm) || "fre".equals(norm) || "fra".equals(norm)) {
            return "Francés";
        }
        if ("de".equals(norm) || "ger".equals(norm) || "deu".equals(norm)) {
            return "Alemán";
        }
        if ("it".equals(norm) || "ita".equals(norm)) {
            return "Italiano";
        }
        if ("ja".equals(norm) || "jpn".equals(norm)) {
            return "Japonés";
        }
        if ("ko".equals(norm) || "kor".equals(norm)) {
            return "Coreano";
        }
        if ("zh".equals(norm) || "zho".equals(norm) || "chi".equals(norm) || norm.startsWith("zh-")) {
            return "Chino";
        }
        String base = norm.contains("-") ? norm.substring(0, norm.indexOf('-')) : norm;
        String display = new Locale(base).getDisplayLanguage(new Locale("es"));
        if (!TextUtils.isEmpty(display) && !display.equalsIgnoreCase(base)) {
            return display.substring(0, 1).toUpperCase(Locale.ROOT) + display.substring(1);
        }
        return language.trim().toUpperCase(Locale.ROOT);
    }

    private String formatChannelLayout(int channelCount) {
        if (channelCount <= 0) return "";
        if (channelCount == 1) return "Mono";
        if (channelCount == 2) return "2.0";
        if (channelCount == 6) return "5.1";
        if (channelCount == 8) return "7.1";
        return channelCount + " ch";
    }

    private String formatShortCodec(String mimeType, String codecs) {
        String source = !TextUtils.isEmpty(mimeType) ? mimeType : (codecs != null ? codecs : "");
        String lower = source.toLowerCase(Locale.ROOT);
        if (lower.contains("eac3") || lower.contains("ec-3")) return "EAC3";
        if (lower.contains("ac3") || lower.contains("ac-3")) return "AC3";
        if (lower.contains("dts")) return "DTS";
        if (lower.contains("truehd")) return "TrueHD";
        if (lower.contains("opus")) return "Opus";
        if (lower.contains("vorbis")) return "Vorbis";
        if (lower.contains("flac")) return "FLAC";
        if (lower.contains("aac") || lower.contains("mp4a")) return "AAC";
        if (lower.contains("mpeg") || lower.contains("mp3")) return "MP3";
        return "";
    }

    private String normalizePreference(String value, String fallback) {
        if (TextUtils.isEmpty(value)) return fallback;
        String trimmed = value.trim().toLowerCase(Locale.ROOT);
        return trimmed.isEmpty() ? fallback : trimmed;
    }

    private String safeLower(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }

    private static final class TrackChoice {
        final Tracks.Group group;
        final int trackIndex;
        final String displayLabel;
        final boolean selected;

        TrackChoice(Tracks.Group group, int trackIndex, String displayLabel, boolean selected) {
            this.group = group;
            this.trackIndex = trackIndex;
            this.displayLabel = displayLabel;
            this.selected = selected;
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
