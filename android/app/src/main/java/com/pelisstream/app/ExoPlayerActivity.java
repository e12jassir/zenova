package com.pelisstream.app;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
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
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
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
import org.json.JSONArray;
import org.json.JSONObject;

@OptIn(markerClass = UnstableApi.class)
public class ExoPlayerActivity extends AppCompatActivity {

    private static final String DEFAULT_USER_AGENT =
        "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36";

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
    private List<MediaItem.SubtitleConfiguration> subtitleConfigs;
    private boolean retriedAsHls = false;
    private double initialTimeSec = 0.0;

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

        player.addListener(new Player.Listener() {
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
        return bar;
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
        if (finished) {
            return;
        }
        finished = true;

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

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
