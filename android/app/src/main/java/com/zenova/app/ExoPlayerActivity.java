package com.zenova.app;

import android.app.AlertDialog;
import android.app.PictureInPictureParams;
import android.app.UiModeManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.Rational;
import android.util.TypedValue;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.WindowManager;
import android.view.animation.PathInterpolator;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.annotation.OptIn;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.AudioAttributes;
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
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.CaptionStyleCompat;
import androidx.media3.ui.PlayerView;
import androidx.media3.ui.SubtitleView;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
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

    private static final String DEFAULT_USER_AGENT = DirectHlsResolver.CHROME_UA;
    private static final String INTRODB_URL_PREFIX = "https://api.introdb.app/intro?imdb_id=";
    private static final int INTRODB_TIMEOUT_MS = 2500;
    private static final Pattern LAT_TOKEN_PATTERN =
        Pattern.compile("(^|[^a-z0-9])(lat|latam|mx|es-419|es-mx|es-la)([^a-z0-9]|$)");
    private static final Pattern CAST_TOKEN_PATTERN =
        Pattern.compile("(^|[^a-z0-9])(es-es|cast)([^a-z0-9]|$)");
    private static final Pattern ES_TOKEN_PATTERN =
        Pattern.compile("(^|[^a-z0-9])(es|spa|esp)([^a-z0-9]|$)");
    private static final Pattern EN_TOKEN_PATTERN =
        Pattern.compile("(^|[^a-z0-9])(en|eng)([^a-z0-9]|$)");
    private static final Pattern DIACRITICS_PATTERN = Pattern.compile("\\p{M}+");

    private static final String PREFS_NAME = "zenova_player_prefs";
    private static final String PREF_SUBTITLE_SIZE_INDEX = "subtitle_size_index";
    private static final float[] SUBTITLE_SIZE_FRACTIONS = { 0.044f, 0.055f, 0.070f };
    private static final String[] SUBTITLE_SIZE_LABELS = { "Pequeño", "Normal", "Grande" };
    private static final float[] PLAYBACK_SPEEDS = { 0.75f, 1.0f, 1.25f, 1.5f, 2.0f };
    private static final String[] PLAYBACK_SPEED_LABELS = {
        "0.75x", "1.0x (Normal)", "1.25x", "1.5x", "2.0x"
    };
    private static final PathInterpolator UI_EASE_OUT = new PathInterpolator(0.23f, 1f, 0.32f, 1f);
    private static final long HUD_AUTO_HIDE_MS = 850L;
    private static final long HUD_ANIM_MS = 160L;
    private static final int GESTURE_NONE = 0;
    private static final int GESTURE_BRIGHTNESS = 1;
    private static final int GESTURE_VOLUME = 2;

    private ExoPlayer player;
    private FrameLayout rootLayout;
    private PlayerView playerView;
    private LinearLayout topBar;
    private TextView speedBtn;
    private final List<View> topActionButtons = new ArrayList<>();
    private LinearLayout upNextPill;
    private TextView skipIntroPill;
    private TextView gestureHudPill;
    private TextView speedBoostPill;
    private View loadingOverlay;
    private TextView loadingText;

    private boolean isTelevision = false;
    private int subtitleSizeIndex = 1;
    private float playbackSpeed = 1.0f;
    private boolean isSpeedBoostActive = false;

    private final Handler statusHandler = new Handler(Looper.getMainLooper());
    private ExecutorService statusExecutor;
    private boolean statusPolling = false;
    private boolean isBuffering = true;
    private boolean upNextDismissed = false;
    private boolean hasIntroWindow = false;
    private double introStartSec = -1.0;
    private double introEndSec = -1.0;
    private boolean introSkipped = false;
    private boolean overlayCheckRunning = false;
    private final Runnable hideGestureHudRunnable = () -> hideGestureHud(false);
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
    private final Runnable upNextCheckRunnable = new Runnable() {
        @Override
        public void run() {
            if (finished || isDestroyed() || isFinishing() || player == null || (!hasNextEpisode && !hasIntroWindow)) {
                overlayCheckRunning = false;
                return;
            }
            if (hasNextEpisode) {
                updateUpNextVisibility();
            }
            if (hasIntroWindow) {
                updateSkipIntroVisibility();
            }
            statusHandler.postDelayed(this, 1000L);
        }
    };

    private String activeSourceId = null;
    private String playbackUrl;
    private String playbackKind;
    private String preferredAudio = "latino";
    private String preferredSubtitle = "es";
    private int accentColor = 0xFFF0A640;
    private DefaultHttpDataSource.Factory httpDataSourceFactory;
    private List<MediaItem.SubtitleConfiguration> subtitleConfigs;
    private boolean retriedAsHls = false;
    private boolean retriedLocalResolve = false;
    private double initialTimeSec = 0.0;
    private boolean hasNextEpisode = false;
    private String nextEpisodeLabel = "";
    private boolean hasEpisodes = false;
    private boolean autoplayNext = true;
    private String targetFilename = null;
    private String imdbId = null;
    private int season = -1;
    private int episode = -1;
    private boolean isMovie = false;
    private String torrHash = null;
    private boolean hasExplicitFileIdx = false;

    private final List<FallbackSourceEntry> fallbackQueue = new ArrayList<>();
    private int nextFallbackIndex = 0;
    private final ArrayList<String> failedSourceIds = new ArrayList<>();
    private boolean prewarmedNextFallback = false;
    private String prewarmedFallbackHash = null;
    private int launchGeneration = 0;

    private boolean hasAutoSelectedAudio = false;
    private String lastForcedAudioTrackKey = null;
    private boolean userSelectedAudioTrack = false;
    private boolean hasAutoSelectedText = false;
    private boolean userSelectedTextTrack = false;

    private boolean finished = false;
    private boolean completed = false;
    private boolean hadError = false;
    private String errorMessage = null;
    private long zeroSpeedSinceMs = 0L;
    private long crawlSpeedSinceMs = 0L;
    private static final long PREWARM_NEXT_AT_MS = 2_000L;
    private static final long DEAD_SWARM_FAILOVER_MS = 5_500L;
    private static final long PEER_HANDSHAKE_FAILOVER_MS = 9_500L;
    private static final long CRAWL_FAILOVER_MS = 11_000L;
    private static final double CRAWL_SPEED_THRESHOLD_BPS = 24_576.0;
    private static final long DIRECT_HTTP_STALL_MS = 10_000L;
    private final Runnable directHttpStallRunnable = () -> {
        if (finished || isFinishing() || isDestroyed() || player == null) return;
        if (isBuffering && playbackUrl != null && !playbackUrl.startsWith("http://127.0.0.1:8090/stream/")) {
            trySwitchToNextFallback("Stream directo lento · Probando respaldo");
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        setupFullscreen();
        setContentView(R.layout.activity_exoplayer);

        UiModeManager uiModeManager = (UiModeManager) getSystemService(Context.UI_MODE_SERVICE);
        isTelevision = (uiModeManager != null
            && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION)
            || getPackageManager().hasSystemFeature(PackageManager.FEATURE_LEANBACK);

        SharedPreferences playerPrefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        int savedSubSize = playerPrefs.getInt(PREF_SUBTITLE_SIZE_INDEX, 1);
        subtitleSizeIndex =
            (savedSubSize >= 0 && savedSubSize < SUBTITLE_SIZE_FRACTIONS.length) ? savedSubSize : 1;

        Intent intent = getIntent();
        activeSourceId = intent.getStringExtra("sourceId");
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
        String fallbackSourcesJson = intent.getStringExtra("fallbackSourcesJson");
        initialTimeSec = intent.getDoubleExtra("initialTimeSec", 0.0);
        hasNextEpisode = intent.getBooleanExtra("hasNextEpisode", false);
        nextEpisodeLabel = intent.getStringExtra("nextEpisodeLabel");
        if (nextEpisodeLabel == null) nextEpisodeLabel = "";
        hasEpisodes = intent.getBooleanExtra("hasEpisodes", false);
        autoplayNext = intent.getBooleanExtra("autoplayNext", true);
        targetFilename = intent.getStringExtra("targetFilename");
        imdbId = intent.getStringExtra("imdbId");
        season = intent.getIntExtra("season", -1);
        episode = intent.getIntExtra("episode", -1);
        isMovie = intent.getBooleanExtra("isMovie", false);
        torrHash = intent.getStringExtra("torrHash");
        hasExplicitFileIdx = intent.getBooleanExtra("hasExplicitFileIdx", false);
        if (TextUtils.isEmpty(torrHash) && !TextUtils.isEmpty(playbackUrl)) {
            torrHash = TorrServerManager.extractInfoHashFromUrl(playbackUrl);
        }
        parseFallbackSources(fallbackSourcesJson);

        FrameLayout root = findViewById(R.id.exo_root);
        rootLayout = root;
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
        configureSubtitleStyle();

        gestureHudPill = buildGestureHudPill();
        root.addView(gestureHudPill);

        speedBoostPill = buildSpeedBoostPill();
        root.addView(speedBoostPill);

        topBar = buildTopOverlay(title, subtitleText);
        topBar.setVisibility(View.VISIBLE);
        if (loadingOverlay != null) {
            loadingOverlay.setClickable(false);
            loadingOverlay.setFocusable(false);
        }
        root.addView(topBar);
        topBar.bringToFront();

        if (hasNextEpisode) {
            upNextPill = buildUpNextPill();
            root.addView(upNextPill);
        }

        if (!isTelevision) {
            setupTouchGestures();
        }

        ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
            Insets bars = insets.getInsets(
                WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.systemBars()
            );
            if (topBar != null) {
                topBar.setPadding(
                    Math.max(dp(16), bars.left),
                    Math.max(dp(14), bars.top),
                    Math.max(dp(20), bars.right),
                    dp(24)
                );
            }
            return insets;
        });
        ViewCompat.requestApplyInsets(root);

        playerView.setControllerVisibilityListener(
            (PlayerView.ControllerVisibilityListener) visibility -> {
                if (isInPiP()) {
                    topBar.setVisibility(View.GONE);
                    return;
                }
                if (isBuffering) {
                    topBar.setVisibility(View.VISIBLE);
                } else {
                    topBar.setVisibility(visibility);
                }
            }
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
            .setConnectTimeoutMs(20_000)
            .setReadTimeoutMs(30_000);
        httpDataSourceFactory = dataSourceFactory;

        Map<String, String> headers = parseHeaders(headersJson);
        if (!headers.isEmpty()) {
            dataSourceFactory.setDefaultRequestProperties(headers);
        }

        subtitleConfigs = parseSubtitles(subtitlesJson);

        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(5_000, 22_000, 450, 1_200)
            .build();

        setVolumeControlStream(AudioManager.STREAM_MUSIC);

        DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(this)
            .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON)
            .setEnableDecoderFallback(true);

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
            .build();

        player = new ExoPlayer.Builder(this, renderersFactory)
            .setLoadControl(loadControl)
            .setAudioAttributes(audioAttributes, true)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory))
            .setSeekBackIncrementMs(10_000L)
            .setSeekForwardIncrementMs(10_000L)
            .build();
        player.setVolume(1.0f);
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
                    hasAutoSelectedAudio = false;
                    lastForcedAudioTrackKey = null;
                    player.setMediaItem(buildMediaItem(playbackUrl, true, subtitleConfigs));
                    if (initialTimeSec > 10.0) {
                        player.seekTo((long) (initialTimeSec * 1000.0));
                    }
                    player.prepare();
                    player.setPlayWhenReady(true);
                    return;
                }
                if (!retriedLocalResolve
                    && playbackUrl != null
                    && playbackUrl.startsWith("http://127.0.0.1:8090/stream/")) {
                    retriedLocalResolve = true;
                    if (statusExecutor == null || statusExecutor.isShutdown()) {
                        statusExecutor = Executors.newSingleThreadExecutor();
                    }
                    final String currentUrl = playbackUrl;
                    final int gen = launchGeneration;
                    statusExecutor.execute(() -> {
                        boolean alive = TorrServerManager.ensureRunning(getApplicationContext());
                        String resolved = alive
                            ? TorrServerManager.resolveExactStreamUrl(
                                currentUrl,
                                targetFilename,
                                season,
                                episode,
                                isMovie,
                                torrHash,
                                null
                            )
                            : currentUrl;
                        boolean isDeadSentinel = TorrServerManager.DEAD_SWARM_SENTINEL.equals(resolved);
                        boolean serverWasDown =
                            error.getCause() != null
                                && error.getCause().toString().contains("ConnectException");
                        boolean indexChanged =
                            !isDeadSentinel && resolved != null && !resolved.equals(currentUrl);
                        runOnUiThread(() -> {
                            if (finished || isFinishing() || isDestroyed() || player == null || gen != launchGeneration) {
                                return;
                            }
                            if (alive && !isDeadSentinel && (indexChanged || serverWasDown)) {
                                playbackUrl = resolved;
                                hasAutoSelectedAudio = false;
                                lastForcedAudioTrackKey = null;
                                player.setMediaItem(buildMediaItem(playbackUrl, false, subtitleConfigs));
                                if (initialTimeSec > 10.0) {
                                    player.seekTo((long) (initialTimeSec * 1000.0));
                                }
                                player.prepare();
                                player.setPlayWhenReady(true);
                                startStatusPollingIfLocal();
                            } else if (!trySwitchToNextFallback("Cambiando a siguiente fuente…")) {
                                hadError = true;
                                errorMessage = error.getMessage();
                                finishWithResult();
                            }
                        });
                    });
                    return;
                }
                if (trySwitchToNextFallback("Cambiando a siguiente fuente…")) {
                    return;
                }
                hadError = true;
                errorMessage = error.getMessage();
                finishWithResult();
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                boolean buffering = playbackState == Player.STATE_BUFFERING;
                if (buffering) {
                    isBuffering = true;
                    hideSkipIntroPill(true);
                    loadingOverlay.setVisibility(View.VISIBLE);
                    if (!isInPiP()) {
                        topBar.setVisibility(View.VISIBLE);
                    }
                    startStatusPollingIfLocal();
                } else {
                    stopStatusPolling();
                    if (playbackState == Player.STATE_READY) {
                        isBuffering = false;
                        loadingOverlay.setVisibility(View.GONE);
                        if (!isInPiP()) {
                            playerView.setUseController(true);
                            if (!playerView.isControllerFullyVisible()) {
                                topBar.setVisibility(View.GONE);
                            }
                        } else {
                            topBar.setVisibility(View.GONE);
                        }
                        updateSkipIntroVisibility();
                    } else if (playbackState == Player.STATE_ENDED) {
                        isBuffering = false;
                        loadingOverlay.setVisibility(View.GONE);
                        completed = true;
                        if (hasNextEpisode && autoplayNext) {
                            finishWithResult(true, null, false, false, true);
                        } else {
                            finishWithResult();
                        }
                    }
                }
            }

            @Override
            public void onRenderedFirstFrame() {
                isBuffering = false;
                stopStatusPolling();
                dropPrewarmedFallbackIfUnused();
                loadingOverlay.setVisibility(View.GONE);
                if (!isInPiP()) {
                    playerView.setUseController(true);
                    if (!playerView.isControllerFullyVisible()) {
                        topBar.setVisibility(View.GONE);
                    }
                } else {
                    topBar.setVisibility(View.GONE);
                }
            }
        });

        playerView.setPlayer(player);
        startOverlayCheckLoopIfNeeded();
        String firstMsg = playbackUrl.startsWith("http://127.0.0.1:8090/stream/")
            ? "Conectando P2P…"
            : "Cargando stream directo…";
        startCurrentSourcePlayback(firstMsg);
        fetchIntroWindowOnce();
    }

    private boolean isDirectVideoFilename(String name) {
        if (TextUtils.isEmpty(name)) return false;
        String lower = name.trim().toLowerCase(Locale.US);
        return lower.endsWith(".mp4")
            || lower.endsWith(".mkv")
            || lower.endsWith(".webm")
            || lower.endsWith(".m4v")
            || lower.endsWith(".avi")
            || lower.endsWith(".mov");
    }

    private void startCurrentSourcePlayback(String initialStatusMessage) {
        if (player == null || TextUtils.isEmpty(playbackUrl)) return;
        final int gen = ++launchGeneration;
        zeroSpeedSinceMs = 0L;
        crawlSpeedSinceMs = 0L;
        prewarmedNextFallback = false;
        statusHandler.removeCallbacks(directHttpStallRunnable);

        boolean isLocalTorrStream = playbackUrl.startsWith("http://127.0.0.1:8090/stream/");
        if (isLocalTorrStream) {
            isBuffering = true;
            loadingOverlay.setVisibility(View.VISIBLE);
            topBar.setVisibility(View.VISIBLE);
            topBar.bringToFront();
            if (loadingText != null && !TextUtils.isEmpty(initialStatusMessage)) {
                loadingText.setText(initialStatusMessage);
            }
            if (statusExecutor == null || statusExecutor.isShutdown()) {
                statusExecutor = Executors.newSingleThreadExecutor();
            }

            // Build up to 3 distinct P2P swarm racers (primary + up to 2 fallback P2P entries)
            final List<TorrServerManager.SwarmCandidate> racers = new ArrayList<>();
            racers.add(new TorrServerManager.SwarmCandidate(-1, playbackUrl, targetFilename, torrHash));
            for (int idx = nextFallbackIndex; idx < fallbackQueue.size() && racers.size() < 3; idx++) {
                FallbackSourceEntry fb = fallbackQueue.get(idx);
                if (fb != null && !TextUtils.isEmpty(fb.url)
                    && fb.url.startsWith("http://127.0.0.1:8090/stream/")) {
                    racers.add(new TorrServerManager.SwarmCandidate(idx, fb.url, fb.targetFilename, fb.torrHash));
                }
            }

            // Fast-path only when there are no alternate P2P swarms to race against
            boolean canFastDirectStart =
                racers.size() == 1
                    && isMovie
                    && hasExplicitFileIdx
                    && isDirectVideoFilename(targetFilename)
                    && TorrServerManager.isEchoHealthy();

            if (canFastDirectStart) {
                player.setMediaItem(buildMediaItem(playbackUrl, false, subtitleConfigs));
                if (initialTimeSec > 10.0) {
                    player.seekTo((long) (initialTimeSec * 1000.0));
                }
                player.prepare();
                player.setPlayWhenReady(true);
                startStatusPollingIfLocal();
                return;
            }

            statusExecutor.execute(() -> {
                TorrServerManager.ensureRunning(getApplicationContext());
                TorrServerManager.SwarmRaceResult raceResult = TorrServerManager.raceSwarmCandidates(
                    racers,
                    season,
                    episode,
                    isMovie,
                    msg -> runOnUiThread(() -> {
                        if (gen == launchGeneration
                            && loadingText != null
                            && loadingOverlay != null
                            && loadingOverlay.getVisibility() == View.VISIBLE) {
                            loadingText.setText(msg);
                        }
                    })
                );
                runOnUiThread(() -> {
                    if (finished || isFinishing() || isDestroyed() || player == null || gen != launchGeneration) {
                        return;
                    }
                    // Mark confirmed-dead raced fallback entries so they aren't retried
                    if (raceResult.droppedQueueIndices != null && !raceResult.droppedQueueIndices.isEmpty()) {
                        for (int qIdx : raceResult.droppedQueueIndices) {
                            if (qIdx >= 0 && qIdx < fallbackQueue.size()) {
                                FallbackSourceEntry deadFb = fallbackQueue.get(qIdx);
                                if (deadFb != null && !TextUtils.isEmpty(deadFb.sourceId)
                                    && !failedSourceIds.contains(deadFb.sourceId)) {
                                    failedSourceIds.add(deadFb.sourceId);
                                }
                                fallbackQueue.set(qIdx, null);
                            }
                        }
                    }

                    if (raceResult.winnerQueueIndex == -2
                        || TorrServerManager.DEAD_SWARM_SENTINEL.equals(raceResult.resolvedUrl)) {
                        if (!trySwitchToNextFallback("Fuentes sin peers · Probando siguiente")) {
                            hadError = true;
                            errorMessage = "Sin peers activos";
                            finishWithResult();
                        }
                        return;
                    }

                    if (raceResult.winnerQueueIndex >= 0 && raceResult.winnerQueueIndex < fallbackQueue.size()) {
                        FallbackSourceEntry promoted = fallbackQueue.get(raceResult.winnerQueueIndex);
                        if (promoted != null) {
                            if (!TextUtils.isEmpty(activeSourceId) && !failedSourceIds.contains(activeSourceId)) {
                                failedSourceIds.add(activeSourceId);
                            }
                            fallbackQueue.set(raceResult.winnerQueueIndex, null);
                            activeSourceId = promoted.sourceId;
                            playbackKind = promoted.kind;
                            targetFilename = promoted.targetFilename;
                            hasExplicitFileIdx = promoted.hasExplicitFileIdx;
                            subtitleConfigs = promoted.subtitles;
                            if (httpDataSourceFactory != null) {
                                httpDataSourceFactory.setDefaultRequestProperties(promoted.headers);
                            }
                            hasAutoSelectedAudio = false;
                            lastForcedAudioTrackKey = null;
                        }
                    }

                    playbackUrl = raceResult.resolvedUrl;
                    if (!TextUtils.isEmpty(raceResult.winnerHash)) {
                        torrHash = raceResult.winnerHash;
                    } else {
                        String resolvedHash = TorrServerManager.extractInfoHashFromUrl(playbackUrl);
                        if (TextUtils.isEmpty(torrHash) && !TextUtils.isEmpty(resolvedHash)) {
                            torrHash = resolvedHash;
                        }
                    }
                    player.setMediaItem(buildMediaItem(playbackUrl, false, subtitleConfigs));
                    if (initialTimeSec > 10.0) {
                        player.seekTo((long) (initialTimeSec * 1000.0));
                    }
                    player.prepare();
                    player.setPlayWhenReady(true);
                    startStatusPollingIfLocal();
                });
            });
        } else {
            isBuffering = true;
            loadingOverlay.setVisibility(View.VISIBLE);
            topBar.setVisibility(View.VISIBLE);
            topBar.bringToFront();
            if (loadingText != null) {
                loadingText.setText(
                    !TextUtils.isEmpty(initialStatusMessage) ? initialStatusMessage : "Cargando stream directo…"
                );
            }
            boolean forceHls = "hls".equalsIgnoreCase(playbackKind);
            player.setMediaItem(buildMediaItem(playbackUrl, forceHls, subtitleConfigs));
            if (initialTimeSec > 10.0) {
                player.seekTo((long) (initialTimeSec * 1000.0));
            }
            player.prepare();
            player.setPlayWhenReady(true);
            statusHandler.postDelayed(directHttpStallRunnable, DIRECT_HTTP_STALL_MS);
        }
    }

    private void prewarmNextFallbackCandidate() {
        if (nextFallbackIndex >= fallbackQueue.size()) return;
        FallbackSourceEntry next = fallbackQueue.get(nextFallbackIndex);
        if (next != null && !TextUtils.isEmpty(next.url)) {
            String nextHash = !TextUtils.isEmpty(next.torrHash)
                ? next.torrHash
                : TorrServerManager.extractInfoHashFromUrl(next.url);
            if (!TextUtils.isEmpty(nextHash) && !nextHash.equalsIgnoreCase(torrHash)) {
                prewarmedFallbackHash = nextHash;
            }
            TorrServerManager.warmTorrentAsync(next.url);
        }
    }

    private void dropPrewarmedFallbackIfUnused() {
        if (!TextUtils.isEmpty(prewarmedFallbackHash)
            && !prewarmedFallbackHash.equalsIgnoreCase(torrHash)) {
            TorrServerManager.dropTorrentAsync(prewarmedFallbackHash);
        }
        prewarmedFallbackHash = null;
    }

    private boolean trySwitchToNextFallback(String reasonPrefix) {
        if (finished || isFinishing() || isDestroyed() || player == null) {
            return false;
        }
        while (nextFallbackIndex < fallbackQueue.size()) {
            FallbackSourceEntry next = fallbackQueue.get(nextFallbackIndex++);
            if (next == null || TextUtils.isEmpty(next.url)) {
                continue;
            }
            stopStatusPolling();
            if (!TextUtils.isEmpty(activeSourceId) && !failedSourceIds.contains(activeSourceId)) {
                failedSourceIds.add(activeSourceId);
            }
            String oldHash = torrHash;
            String nextHash = !TextUtils.isEmpty(next.torrHash)
                ? next.torrHash
                : TorrServerManager.extractInfoHashFromUrl(next.url);
            if (!TextUtils.isEmpty(oldHash) && !oldHash.equalsIgnoreCase(nextHash)) {
                TorrServerManager.dropTorrentAsync(oldHash);
            }

            player.stop();
            activeSourceId = next.sourceId;
            playbackUrl = next.url;
            playbackKind = next.kind;
            targetFilename = next.targetFilename;
            torrHash = nextHash;
            hasExplicitFileIdx = next.hasExplicitFileIdx;
            subtitleConfigs = next.subtitles;
            if (httpDataSourceFactory != null) {
                httpDataSourceFactory.setDefaultRequestProperties(next.headers);
            }
            retriedAsHls = false;
            retriedLocalResolve = false;
            hasAutoSelectedAudio = false;
            lastForcedAudioTrackKey = null;

            String badge = !TextUtils.isEmpty(next.addonName) ? next.addonName : "opción " + (nextFallbackIndex + 1);
            String msg = (!TextUtils.isEmpty(reasonPrefix) ? reasonPrefix : "Cambiando fuente")
                + " (" + badge + ")…";
            startCurrentSourcePlayback(msg);
            return true;
        }
        return false;
    }

    private void parseFallbackSources(String fallbackSourcesJson) {
        fallbackQueue.clear();
        nextFallbackIndex = 0;
        if (TextUtils.isEmpty(fallbackSourcesJson)) return;
        try {
            JSONArray arr = new JSONArray(fallbackSourcesJson);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                String url = obj.optString("url", "").trim();
                if (url.isEmpty()) continue;
                String sourceId = obj.optString("sourceId", "");
                String kind = obj.optString("kind", "mp4");
                String addonName = obj.optString("addonName", "");
                String filename = obj.has("targetFilename") && !obj.isNull("targetFilename")
                    ? obj.optString("targetFilename", null)
                    : null;
                String hash = obj.has("torrHash") && !obj.isNull("torrHash")
                    ? obj.optString("torrHash", null)
                    : null;
                boolean explicitIdx = obj.optBoolean("hasExplicitFileIdx", false);
                JSONObject headersObj = obj.optJSONObject("headers");
                Map<String, String> hdrs =
                    headersObj != null ? parseHeaders(headersObj.toString()) : new HashMap<>();
                JSONArray subsArr = obj.optJSONArray("subtitles");
                List<MediaItem.SubtitleConfiguration> subs =
                    subsArr != null ? parseSubtitles(subsArr.toString()) : new ArrayList<>();
                fallbackQueue.add(
                    new FallbackSourceEntry(
                        sourceId,
                        url,
                        kind,
                        addonName,
                        filename,
                        hash,
                        explicitIdx,
                        hdrs,
                        subs
                    )
                );
            }
        } catch (Exception ignored) {
        }
    }

    private static final class FallbackSourceEntry {
        final String sourceId;
        final String url;
        final String kind;
        final String addonName;
        final String targetFilename;
        final String torrHash;
        final boolean hasExplicitFileIdx;
        final Map<String, String> headers;
        final List<MediaItem.SubtitleConfiguration> subtitles;

        FallbackSourceEntry(
            String sourceId,
            String url,
            String kind,
            String addonName,
            String targetFilename,
            String torrHash,
            boolean hasExplicitFileIdx,
            Map<String, String> headers,
            List<MediaItem.SubtitleConfiguration> subtitles
        ) {
            this.sourceId = sourceId;
            this.url = url;
            this.kind = kind;
            this.addonName = addonName;
            this.targetFilename = targetFilename;
            this.torrHash = torrHash;
            this.hasExplicitFileIdx = hasExplicitFileIdx;
            this.headers = headers;
            this.subtitles = subtitles;
        }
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
        topActionButtons.clear();
        LinearLayout bar = new LinearLayout(this);
        FrameLayout.LayoutParams barParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.TOP
        );
        bar.setLayoutParams(barParams);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(16), dp(14), dp(20), dp(24));

        GradientDrawable gradient = new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[] { 0xCC000000, 0x66000000, 0x00000000 }
        );
        bar.setBackground(gradient);

        ImageButton backButton = new ImageButton(this);
        LinearLayout.LayoutParams backParams = new LinearLayout.LayoutParams(dp(40), dp(40));
        backParams.setMarginEnd(dp(10));
        backButton.setLayoutParams(backParams);
        backButton.setImageResource(androidx.appcompat.R.drawable.abc_ic_ab_back_material);
        backButton.setColorFilter(Color.WHITE);
        TypedValue outValue = new TypedValue();
        if (getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, outValue, true)) {
            backButton.setBackgroundResource(outValue.resourceId);
        } else {
            backButton.setBackgroundColor(Color.TRANSPARENT);
        }
        backButton.setContentDescription("Atrás");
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
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setMaxLines(1);
        titleView.setEllipsize(TextUtils.TruncateAt.END);
        textContainer.addView(titleView);

        if (!TextUtils.isEmpty(subtitleText)) {
            TextView subtitleView = new TextView(this);
            subtitleView.setText(subtitleText);
            subtitleView.setTextColor(0xFFB3B3B3);
            subtitleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            subtitleView.setMaxLines(1);
            subtitleView.setEllipsize(TextUtils.TruncateAt.END);
            textContainer.addView(subtitleView);
        }

        bar.addView(textContainer);

        bar.setClipChildren(false);
        bar.setClipToPadding(false);

        if (hasEpisodes) {
            TextView episodesBtn = createTopActionButton(
                "Episodios",
                v -> finishWithResult(false, null, false, true, false)
            );
            topActionButtons.add(episodesBtn);
            bar.addView(episodesBtn);
        }
        if (hasNextEpisode) {
            TextView nextBtn = createTopActionButton(
                "Siguiente",
                v -> finishWithResult(false, null, false, false, true)
            );
            topActionButtons.add(nextBtn);
            bar.addView(nextBtn);
        }

        speedBtn = createTopActionButton(
            formatSpeedButtonLabel(playbackSpeed),
            v -> showPlaybackSpeedDialog()
        );
        topActionButtons.add(speedBtn);
        bar.addView(speedBtn);

        TextView audioBtn = createTopActionButton("Audio", v -> showAudioTrackDialog());
        topActionButtons.add(audioBtn);
        bar.addView(audioBtn);

        TextView subsBtn = createTopActionButton("Subs", v -> showSubtitleTrackDialog());
        topActionButtons.add(subsBtn);
        bar.addView(subsBtn);

        TextView sourcesBtn = createTopActionButton("Fuentes", v -> finishWithResult(false, null, true));
        topActionButtons.add(sourcesBtn);
        bar.addView(sourcesBtn);

        return bar;
    }

    private void configureSubtitleStyle() {
        if (playerView == null) return;
        SubtitleView subtitleView = playerView.getSubtitleView();
        if (subtitleView == null) return;
        subtitleView.setApplyEmbeddedStyles(false);
        subtitleView.setApplyEmbeddedFontSizes(false);
        subtitleView.setStyle(new CaptionStyleCompat(
            0xFFF8F8F8,
            Color.TRANSPARENT,
            Color.TRANSPARENT,
            CaptionStyleCompat.EDGE_TYPE_DROP_SHADOW,
            0xCC000000,
            Typeface.SANS_SERIF
        ));
        subtitleView.setBottomPaddingFraction(0.08f);
        applySubtitleTextSize();
    }

    private void applySubtitleTextSize() {
        if (playerView == null) return;
        SubtitleView subtitleView = playerView.getSubtitleView();
        if (subtitleView == null) return;
        float fraction = SUBTITLE_SIZE_FRACTIONS[subtitleSizeIndex];
        subtitleView.setFractionalTextSize(fraction);
    }

    private TextView buildGestureHudPill() {
        TextView pill = new TextView(this);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER
        );
        pill.setLayoutParams(params);
        pill.setTextColor(Color.WHITE);
        pill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        pill.setTypeface(Typeface.DEFAULT_BOLD);
        pill.setPadding(dp(18), dp(10), dp(18), dp(10));

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xCC111114);
        bg.setCornerRadius(dp(22));
        bg.setStroke(dp(1), 0x33FFFFFF);
        pill.setBackground(bg);

        pill.setClickable(false);
        pill.setFocusable(false);
        pill.setAlpha(0f);
        pill.setVisibility(View.GONE);
        return pill;
    }

    private TextView buildSpeedBoostPill() {
        TextView pill = new TextView(this);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.TOP | Gravity.CENTER_HORIZONTAL
        );
        params.topMargin = dp(20);
        pill.setLayoutParams(params);
        pill.setText("2x ▸▸");
        pill.setTextColor(Color.WHITE);
        pill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        pill.setTypeface(Typeface.DEFAULT_BOLD);
        pill.setPadding(dp(14), dp(7), dp(14), dp(7));

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xCC111114);
        bg.setCornerRadius(dp(20));
        bg.setStroke(dp(1), (accentColor & 0x00FFFFFF) | 0x99000000);
        pill.setBackground(bg);

        pill.setClickable(false);
        pill.setFocusable(false);
        pill.setAlpha(0f);
        pill.setVisibility(View.GONE);
        return pill;
    }

    private void showGestureHud(String text) {
        if (gestureHudPill == null || isInPiP()) return;
        statusHandler.removeCallbacks(hideGestureHudRunnable);
        gestureHudPill.setText(text);
        gestureHudPill.animate().cancel();
        if (gestureHudPill.getVisibility() != View.VISIBLE) {
            gestureHudPill.setAlpha(0f);
            gestureHudPill.setScaleX(0.96f);
            gestureHudPill.setScaleY(0.96f);
            gestureHudPill.setVisibility(View.VISIBLE);
            gestureHudPill.animate()
                .alpha(1f)
                .scaleX(1f)
                .scaleY(1f)
                .setDuration(HUD_ANIM_MS)
                .setInterpolator(UI_EASE_OUT)
                .start();
        } else {
            gestureHudPill.setAlpha(1f);
            gestureHudPill.setScaleX(1f);
            gestureHudPill.setScaleY(1f);
        }
        statusHandler.postDelayed(hideGestureHudRunnable, HUD_AUTO_HIDE_MS);
    }

    private void hideGestureHud(boolean immediate) {
        statusHandler.removeCallbacks(hideGestureHudRunnable);
        if (gestureHudPill == null) return;
        gestureHudPill.animate().cancel();
        if (immediate) {
            gestureHudPill.setAlpha(0f);
            gestureHudPill.setVisibility(View.GONE);
            return;
        }
        if (gestureHudPill.getVisibility() != View.VISIBLE) return;
        gestureHudPill.animate()
            .alpha(0f)
            .scaleX(0.96f)
            .scaleY(0.96f)
            .setDuration(HUD_ANIM_MS)
            .setInterpolator(UI_EASE_OUT)
            .withEndAction(() -> gestureHudPill.setVisibility(View.GONE))
            .start();
    }

    private void startSpeedBoost() {
        if (player == null || isSpeedBoostActive) return;
        isSpeedBoostActive = true;
        player.setPlaybackSpeed(2.0f);
        if (speedBoostPill != null && !isInPiP()) {
            speedBoostPill.animate().cancel();
            speedBoostPill.setAlpha(0f);
            speedBoostPill.setScaleX(0.96f);
            speedBoostPill.setScaleY(0.96f);
            speedBoostPill.setVisibility(View.VISIBLE);
            speedBoostPill.bringToFront();
            speedBoostPill.animate()
                .alpha(1f)
                .scaleX(1f)
                .scaleY(1f)
                .setDuration(HUD_ANIM_MS)
                .setInterpolator(UI_EASE_OUT)
                .start();
        }
    }

    private void endSpeedBoost() {
        if (!isSpeedBoostActive) return;
        isSpeedBoostActive = false;
        if (player != null) {
            player.setPlaybackSpeed(playbackSpeed);
        }
        if (speedBoostPill != null) {
            speedBoostPill.animate().cancel();
            if (speedBoostPill.getVisibility() == View.VISIBLE) {
                speedBoostPill.animate()
                    .alpha(0f)
                    .scaleX(0.96f)
                    .scaleY(0.96f)
                    .setDuration(HUD_ANIM_MS)
                    .setInterpolator(UI_EASE_OUT)
                    .withEndAction(() -> speedBoostPill.setVisibility(View.GONE))
                    .start();
            }
        }
    }

    private void setupTouchGestures() {
        if (playerView == null) return;
        final float verticalSlopPx = dp(18);
        final AudioManager audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        final int[] gestureMode = { GESTURE_NONE };
        final boolean[] gestureIgnored = { false };
        final float[] downX = { 0f };
        final float[] downY = { 0f };
        final float[] anchorY = { 0f };
        final float[] startBrightness = { 0.5f };
        final int[] startVolume = { 0 };
        final int[] maxVolume = { 15 };
        final int[] lastAppliedVolume = { 0 };

        GestureDetector gestureDetector = new GestureDetector(
            this,
            new GestureDetector.SimpleOnGestureListener() {
                @Override
                public boolean onDown(@NonNull MotionEvent e) {
                    return true;
                }

                @Override
                public boolean onSingleTapConfirmed(@NonNull MotionEvent e) {
                    if (isBuffering || isInPiP() || playerView == null || !playerView.getUseController()) {
                        return false;
                    }
                    if (playerView.isControllerFullyVisible()) {
                        playerView.hideController();
                    } else {
                        playerView.showController();
                    }
                    return true;
                }

                @Override
                public boolean onDoubleTap(@NonNull MotionEvent e) {
                    if (isBuffering || isInPiP() || player == null || playerView == null) {
                        return false;
                    }
                    int width = playerView.getWidth();
                    if (width <= 0) return false;
                    float x = e.getX();
                    if (x < width * 0.40f) {
                        long target = Math.max(0L, player.getCurrentPosition() - 10_000L);
                        player.seekTo(target);
                        showGestureHud("« -10 s");
                        return true;
                    }
                    if (x > width * 0.60f) {
                        long duration = player.getDuration();
                        long target = player.getCurrentPosition() + 10_000L;
                        if (duration != C.TIME_UNSET && duration > 0L) {
                            target = Math.min(duration, target);
                        }
                        player.seekTo(target);
                        showGestureHud("+10 s »");
                        return true;
                    }
                    return false;
                }

                @Override
                public void onLongPress(@NonNull MotionEvent e) {
                    if (isBuffering
                        || isInPiP()
                        || gestureMode[0] != GESTURE_NONE
                        || player == null
                        || !player.isPlaying()) {
                        return;
                    }
                    startSpeedBoost();
                }
            }
        );

        playerView.setOnTouchListener((v, event) -> {
            int action = event.getActionMasked();
            if (action == MotionEvent.ACTION_DOWN) {
                gestureMode[0] = GESTURE_NONE;
                gestureIgnored[0] = false;

                if (isBuffering || isInPiP()) {
                    gestureIgnored[0] = true;
                    return false;
                }

                float rawX = event.getRawX();
                float rawY = event.getRawY();
                View bottomBar = playerView.findViewById(androidx.media3.ui.R.id.exo_bottom_bar);
                View progressBar = playerView.findViewById(androidx.media3.ui.R.id.exo_progress);
                if (isPointInVisibleView(topBar, rawX, rawY)
                    || isPointInVisibleView(upNextPill, rawX, rawY)
                    || isPointInVisibleView(skipIntroPill, rawX, rawY)
                    || (playerView.isControllerFullyVisible()
                        && (isPointInVisibleView(bottomBar, rawX, rawY)
                            || isPointInVisibleView(progressBar, rawX, rawY)))) {
                    gestureIgnored[0] = true;
                    return false;
                }

                downX[0] = event.getX();
                downY[0] = event.getY();
                anchorY[0] = downY[0];

                float currentBrightness = getWindow().getAttributes().screenBrightness;
                if (currentBrightness < 0f) {
                    try {
                        int sys = Settings.System.getInt(
                            getContentResolver(),
                            Settings.System.SCREEN_BRIGHTNESS
                        );
                        currentBrightness = sys / 255f;
                    } catch (Exception ignored) {
                        currentBrightness = 0.5f;
                    }
                }
                startBrightness[0] = Math.max(0.05f, Math.min(1.0f, currentBrightness));

                if (audioManager != null) {
                    maxVolume[0] = Math.max(1, audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
                    startVolume[0] = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC);
                    lastAppliedVolume[0] = startVolume[0];
                }

                gestureDetector.onTouchEvent(event);
                return true;
            }

            if (gestureIgnored[0]) {
                if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                    gestureIgnored[0] = false;
                }
                return false;
            }

            if (action == MotionEvent.ACTION_MOVE) {
                if (isSpeedBoostActive) {
                    return true;
                }
                if (event.getPointerCount() > 1) {
                    return true;
                }

                float dx = event.getX() - downX[0];
                float dy = downY[0] - event.getY();

                if (gestureMode[0] == GESTURE_NONE
                    && Math.abs(dy) > verticalSlopPx
                    && Math.abs(dy) > Math.abs(dx) * 1.2f) {
                    int width = v.getWidth();
                    if (width > 0) {
                        if (downX[0] < width * 0.45f) {
                            gestureMode[0] = GESTURE_BRIGHTNESS;
                            anchorY[0] = event.getY();
                        } else if (downX[0] > width * 0.55f) {
                            gestureMode[0] = GESTURE_VOLUME;
                            anchorY[0] = event.getY();
                        }
                    }
                    if (gestureMode[0] != GESTURE_NONE) {
                        MotionEvent cancel = MotionEvent.obtain(event);
                        cancel.setAction(MotionEvent.ACTION_CANCEL);
                        gestureDetector.onTouchEvent(cancel);
                        cancel.recycle();
                    }
                }

                if (gestureMode[0] == GESTURE_BRIGHTNESS) {
                    float travelRange = Math.max(dp(180), v.getHeight() * 0.55f);
                    float delta = (anchorY[0] - event.getY()) / travelRange;
                    float nextBrightness = Math.max(0.05f, Math.min(1.0f, startBrightness[0] + delta));
                    WindowManager.LayoutParams lp = getWindow().getAttributes();
                    lp.screenBrightness = nextBrightness;
                    getWindow().setAttributes(lp);
                    int pct = Math.round(nextBrightness * 100f);
                    showGestureHud("Brillo " + pct + "%");
                    return true;
                }

                if (gestureMode[0] == GESTURE_VOLUME) {
                    float travelRange = Math.max(dp(180), v.getHeight() * 0.55f);
                    float delta = (anchorY[0] - event.getY()) / travelRange;
                    float targetVolFloat = Math.max(
                        0f,
                        Math.min((float) maxVolume[0], startVolume[0] + delta * maxVolume[0])
                    );
                    int targetVol = Math.round(targetVolFloat);
                    if (audioManager != null && targetVol != lastAppliedVolume[0]) {
                        audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, targetVol, 0);
                        lastAppliedVolume[0] = targetVol;
                    }
                    int pct = Math.round((targetVol * 100f) / maxVolume[0]);
                    showGestureHud("Volumen " + pct + "%");
                    return true;
                }

                gestureDetector.onTouchEvent(event);
                return true;
            }

            if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                boolean wasSpeedBoost = isSpeedBoostActive;
                if (wasSpeedBoost) {
                    endSpeedBoost();
                }
                if (gestureMode[0] != GESTURE_NONE) {
                    gestureMode[0] = GESTURE_NONE;
                    return true;
                }
                if (wasSpeedBoost) {
                    return true;
                }
                gestureDetector.onTouchEvent(event);
                return true;
            }

            gestureDetector.onTouchEvent(event);
            return true;
        });
    }

    private boolean isPointInVisibleView(View view, float rawX, float rawY) {
        if (view == null
            || view.getVisibility() != View.VISIBLE
            || view.getWidth() <= 0
            || view.getHeight() <= 0) {
            return false;
        }
        int[] loc = new int[2];
        view.getLocationOnScreen(loc);
        return rawX >= loc[0]
            && rawX <= loc[0] + view.getWidth()
            && rawY >= loc[1]
            && rawY <= loc[1] + view.getHeight();
    }

    private String formatSpeedButtonLabel(float speed) {
        if (Math.abs(speed - 1.0f) < 0.01f) return "1x";
        if (Math.abs(speed - 2.0f) < 0.01f) return "2x";
        if (Math.abs(speed - 1.5f) < 0.01f) return "1.5x";
        if (Math.abs(speed - 1.25f) < 0.01f) return "1.25x";
        if (Math.abs(speed - 0.75f) < 0.01f) return "0.75x";
        return String.format(Locale.US, "%.2gx", speed);
    }

    private void showPlaybackSpeedDialog() {
        if (player == null) return;
        CharSequence[] items = new CharSequence[PLAYBACK_SPEEDS.length];
        int checkedIndex = 1;
        for (int i = 0; i < PLAYBACK_SPEEDS.length; i++) {
            boolean selected = Math.abs(playbackSpeed - PLAYBACK_SPEEDS[i]) < 0.01f;
            items[i] = selected ? "✓ " + PLAYBACK_SPEED_LABELS[i] : PLAYBACK_SPEED_LABELS[i];
            if (selected) {
                checkedIndex = i;
            }
        }
        AlertDialog.Builder builder =
            new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert);
        builder.setTitle("Velocidad de reproducción");
        builder.setSingleChoiceItems(items, checkedIndex, (dialog, which) -> {
            if (which >= 0 && which < PLAYBACK_SPEEDS.length) {
                playbackSpeed = PLAYBACK_SPEEDS[which];
                if (player != null && !isSpeedBoostActive) {
                    player.setPlaybackSpeed(playbackSpeed);
                }
                if (speedBtn != null) {
                    speedBtn.setText(formatSpeedButtonLabel(playbackSpeed));
                }
                showGestureHud("Velocidad " + formatSpeedButtonLabel(playbackSpeed));
            }
            dialog.dismiss();
        });
        builder.setNegativeButton("Cerrar", null);
        builder.show();
    }

    private boolean isInPiP() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode();
    }

    private LinearLayout buildUpNextPill() {
        LinearLayout pill = new LinearLayout(this);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM | Gravity.END
        );
        params.setMargins(dp(16), 0, dp(20), dp(76));
        pill.setLayoutParams(params);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER_VERTICAL);
        pill.setPadding(dp(14), dp(8), dp(10), dp(8));

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xDD111111);
        bg.setCornerRadius(dp(22));
        bg.setStroke(dp(1), accentColor);
        pill.setBackground(bg);

        pill.setFocusable(true);
        pill.setClickable(true);
        pill.setVisibility(View.GONE);
        pill.setOnClickListener(v -> finishWithResult(true, null, false, false, true));

        TextView labelView = new TextView(this);
        String label = !TextUtils.isEmpty(nextEpisodeLabel)
            ? "Siguiente: " + nextEpisodeLabel
            : "Siguiente episodio";
        labelView.setText(label);
        labelView.setTextColor(Color.WHITE);
        labelView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        labelView.setTypeface(Typeface.DEFAULT_BOLD);
        labelView.setMaxLines(1);
        labelView.setEllipsize(TextUtils.TruncateAt.END);
        labelView.setMaxWidth(dp(240));
        pill.addView(labelView);

        TextView dismissBtn = new TextView(this);
        LinearLayout.LayoutParams dismissParams = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        dismissParams.setMarginStart(dp(8));
        dismissBtn.setLayoutParams(dismissParams);
        dismissBtn.setText("×");
        dismissBtn.setTextColor(0xCCFFFFFF);
        dismissBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        dismissBtn.setTypeface(Typeface.DEFAULT_BOLD);
        dismissBtn.setPadding(dp(6), dp(2), dp(6), dp(2));
        dismissBtn.setContentDescription("Ocultar");
        dismissBtn.setFocusable(true);
        dismissBtn.setClickable(true);
        dismissBtn.setOnClickListener(v -> {
            upNextDismissed = true;
            pill.setVisibility(View.GONE);
        });
        pill.addView(dismissBtn);

        return pill;
    }

    private void updateUpNextVisibility() {
        if (upNextPill == null || player == null) {
            return;
        }
        if (upNextDismissed || isInPiP()) {
            if (upNextPill.getVisibility() != View.GONE) {
                upNextPill.setVisibility(View.GONE);
            }
            return;
        }
        long duration = player.getDuration();
        long pos = player.getCurrentPosition();
        boolean shouldShow =
            player.isPlaying()
                && duration != C.TIME_UNSET
                && duration > 120_000L
                && (duration - pos) <= 25_000L;
        int targetVisibility = shouldShow ? View.VISIBLE : View.GONE;
        if (upNextPill.getVisibility() != targetVisibility) {
            upNextPill.setVisibility(targetVisibility);
        }
    }

    private void startOverlayCheckLoopIfNeeded() {
        if (overlayCheckRunning || (!hasNextEpisode && !hasIntroWindow) || finished) {
            return;
        }
        overlayCheckRunning = true;
        statusHandler.removeCallbacks(upNextCheckRunnable);
        statusHandler.postDelayed(upNextCheckRunnable, 1000L);
    }

    private void fetchIntroWindowOnce() {
        if (isMovie || TextUtils.isEmpty(imdbId) || season <= 0 || episode <= 0) {
            return;
        }
        String cleanImdb = imdbId.trim();
        int colonIdx = cleanImdb.indexOf(':');
        if (colonIdx > 0) {
            cleanImdb = cleanImdb.substring(0, colonIdx).trim();
        }
        if (cleanImdb.isEmpty()) {
            return;
        }
        final String encodedImdb = Uri.encode(cleanImdb);
        final int targetSeason = season;
        final int targetEpisode = episode;
        if (statusExecutor == null || statusExecutor.isShutdown()) {
            statusExecutor = Executors.newSingleThreadExecutor();
        }
        statusExecutor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(
                    INTRODB_URL_PREFIX + encodedImdb
                        + "&season=" + targetSeason
                        + "&episode=" + targetEpisode
                );
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setRequestProperty("Accept", "application/json");
                conn.setRequestProperty("User-Agent", DEFAULT_USER_AGENT);
                conn.setConnectTimeout(INTRODB_TIMEOUT_MS);
                conn.setReadTimeout(INTRODB_TIMEOUT_MS);
                if (conn.getResponseCode() != 200) {
                    return;
                }
                StringBuilder sb = new StringBuilder();
                try (BufferedReader br = new BufferedReader(
                    new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
                )) {
                    String line;
                    while ((line = br.readLine()) != null) {
                        sb.append(line);
                    }
                }
                JSONObject json = new JSONObject(sb.toString());
                if (!json.has("start_sec") || !json.has("end_sec")) {
                    return;
                }
                double start = json.optDouble("start_sec", -1.0);
                double end = json.optDouble("end_sec", -1.0);
                if (Double.isNaN(start) || Double.isNaN(end) || start < 0.0 || end <= start + 2.0) {
                    return;
                }
                runOnUiThread(() -> {
                    if (finished || isFinishing() || isDestroyed()) {
                        return;
                    }
                    introStartSec = start;
                    introEndSec = end;
                    hasIntroWindow = true;
                    ensureSkipIntroPill();
                    updateSkipIntroVisibility();
                    startOverlayCheckLoopIfNeeded();
                });
            } catch (Exception ignored) {
                // Zero retries: silently skip when IntroDB has no segment or times out
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    private void ensureSkipIntroPill() {
        if (skipIntroPill != null || rootLayout == null) {
            return;
        }
        skipIntroPill = buildSkipIntroPill();
        rootLayout.addView(skipIntroPill);
        skipIntroPill.bringToFront();
    }

    private TextView buildSkipIntroPill() {
        TextView pill = new TextView(this);
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM | Gravity.END
        );
        params.setMargins(dp(16), 0, dp(20), dp(84));
        pill.setLayoutParams(params);
        pill.setText("Saltar intro");
        pill.setTextColor(Color.WHITE);
        pill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        pill.setTypeface(Typeface.DEFAULT_BOLD);
        pill.setGravity(Gravity.CENTER);
        pill.setMinHeight(dp(40));
        pill.setPadding(dp(16), dp(9), dp(16), dp(9));
        pill.setBackground(createSkipIntroBackground());
        pill.setFocusable(true);
        pill.setFocusableInTouchMode(false);
        pill.setClickable(true);
        pill.setAlpha(0f);
        pill.setVisibility(View.GONE);
        pill.setOnClickListener(v -> {
            introSkipped = true;
            if (player != null && hasIntroWindow && introEndSec > 0.0) {
                long targetMs = (long) (introEndSec * 1000.0);
                long duration = player.getDuration();
                if (duration != C.TIME_UNSET && duration > 0L) {
                    targetMs = Math.min(duration, targetMs);
                }
                player.seekTo(targetMs);
            }
            hideSkipIntroPill(false);
        });
        return pill;
    }

    private StateListDrawable createSkipIntroBackground() {
        int focusFill = (accentColor & 0x00FFFFFF) | 0x44000000;
        GradientDrawable focused = new GradientDrawable();
        focused.setColor(focusFill);
        focused.setCornerRadius(dp(22));
        focused.setStroke(dp(2), accentColor);

        GradientDrawable pressed = new GradientDrawable();
        pressed.setColor(0xE626262C);
        pressed.setCornerRadius(dp(22));
        pressed.setStroke(dp(1), accentColor);

        GradientDrawable normal = new GradientDrawable();
        normal.setColor(0xCC111114);
        normal.setCornerRadius(dp(22));
        normal.setStroke(dp(1), 0x44FFFFFF);

        StateListDrawable states = new StateListDrawable();
        states.addState(new int[] { android.R.attr.state_focused }, focused);
        states.addState(new int[] { android.R.attr.state_pressed }, pressed);
        states.addState(new int[] {}, normal);
        return states;
    }

    private void updateSkipIntroVisibility() {
        if (skipIntroPill == null || player == null || !hasIntroWindow) {
            return;
        }
        boolean upNextVisible = upNextPill != null && upNextPill.getVisibility() == View.VISIBLE;
        if (introSkipped || isInPiP() || isBuffering || upNextVisible) {
            hideSkipIntroPill(true);
            return;
        }
        double posSec = player.getCurrentPosition() / 1000.0;
        boolean shouldShow =
            player.getPlaybackState() == Player.STATE_READY
                && posSec >= introStartSec
                && posSec < introEndSec - 1.0;
        if (shouldShow) {
            showSkipIntroPill();
        } else {
            hideSkipIntroPill(false);
        }
    }

    private void showSkipIntroPill() {
        if (skipIntroPill == null || skipIntroPill.getVisibility() == View.VISIBLE) {
            return;
        }
        skipIntroPill.animate().cancel();
        skipIntroPill.setAlpha(0f);
        skipIntroPill.setScaleX(0.96f);
        skipIntroPill.setScaleY(0.96f);
        skipIntroPill.setVisibility(View.VISIBLE);
        skipIntroPill.bringToFront();
        skipIntroPill.animate()
            .alpha(1f)
            .scaleX(1f)
            .scaleY(1f)
            .setDuration(HUD_ANIM_MS)
            .setInterpolator(UI_EASE_OUT)
            .start();
    }

    private void hideSkipIntroPill(boolean immediate) {
        if (skipIntroPill == null) {
            return;
        }
        skipIntroPill.animate().cancel();
        if (immediate) {
            skipIntroPill.setAlpha(0f);
            skipIntroPill.setVisibility(View.GONE);
            return;
        }
        if (skipIntroPill.getVisibility() != View.VISIBLE) {
            return;
        }
        skipIntroPill.animate()
            .alpha(0f)
            .scaleX(0.96f)
            .scaleY(0.96f)
            .setDuration(HUD_ANIM_MS)
            .setInterpolator(UI_EASE_OUT)
            .withEndAction(() -> skipIntroPill.setVisibility(View.GONE))
            .start();
    }

    private TextView createTopActionButton(String label, View.OnClickListener onClick) {
        TextView btn = new TextView(this);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        params.setMarginStart(dp(6));
        btn.setLayoutParams(params);
        btn.setText(label);
        btn.setTextColor(Color.WHITE);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setGravity(Gravity.CENTER);
        btn.setMinHeight(dp(40));
        btn.setPadding(dp(11), dp(6), dp(11), dp(6));
        btn.setBackground(createTopButtonBackground());
        btn.setFocusable(true);
        btn.setFocusableInTouchMode(false);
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
                String mimeType = pathOnly.endsWith(".vtt")
                    ? MimeTypes.TEXT_VTT
                    : MimeTypes.APPLICATION_SUBRIP;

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
            if (keyCode == KeyEvent.KEYCODE_DPAD_UP
                && topBar != null
                && topBar.getVisibility() == View.VISIBLE
                && !isDescendantOf(getCurrentFocus(), topBar)) {
                View target = findFirstVisibleTopAction();
                if (target != null) {
                    target.requestFocus();
                    return true;
                }
            }
            if (keyCode == KeyEvent.KEYCODE_DPAD_DOWN
                && topBar != null
                && isDescendantOf(getCurrentFocus(), topBar)) {
                if (playerView != null) {
                    playerView.showController();
                    playerView.requestFocus();
                }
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
                    long duration = player.getDuration();
                    long target = player.getCurrentPosition() + 10_000L;
                    if (duration != C.TIME_UNSET && duration > 0L) {
                        target = Math.min(duration, target);
                    }
                    player.seekTo(target);
                    playerView.showController();
                    return true;
                }
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private boolean isDescendantOf(View view, ViewGroup parent) {
        if (view == null || parent == null) {
            return false;
        }
        if (view == parent) {
            return true;
        }
        ViewParent p = view.getParent();
        while (p != null) {
            if (p == parent) {
                return true;
            }
            p = p.getParent();
        }
        return false;
    }

    private View findFirstVisibleTopAction() {
        for (View action : topActionButtons) {
            if (action != null && action.getVisibility() == View.VISIBLE && action.isFocusable()) {
                return action;
            }
        }
        if (topBar != null) {
            for (int i = 0; i < topBar.getChildCount(); i++) {
                View child = topBar.getChildAt(i);
                if (child.getVisibility() == View.VISIBLE && child.isFocusable()) {
                    return child;
                }
            }
        }
        return null;
    }

    private void finishWithResult() {
        finishWithResult(this.completed, this.errorMessage, false, false, false);
    }

    private void finishWithResult(boolean completed, String errorMessage) {
        finishWithResult(completed, errorMessage, false, false, false);
    }

    private void finishWithResult(boolean completed, String errorMessage, boolean switchSource) {
        finishWithResult(completed, errorMessage, switchSource, false, false);
    }

    private void finishWithResult(
        boolean completed,
        String errorMessage,
        boolean switchSource,
        boolean openEpisodes,
        boolean nextEpisode
    ) {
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
        data.putExtra("openEpisodes", openEpisodes);
        data.putExtra("nextEpisode", nextEpisode);
        data.putExtra("errorMessage", errorMessage);
        if (!TextUtils.isEmpty(activeSourceId)) {
            data.putExtra("activeSourceId", activeSourceId);
        }
        if (!failedSourceIds.isEmpty()) {
            data.putStringArrayListExtra("failedSourceIds", new ArrayList<>(failedSourceIds));
        }

        setResult(RESULT_OK, data);
        finish();
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            && !isTelevision
            && !finished
            && !isInPictureInPictureMode()
            && player != null
            && player.isPlaying()
            && getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) {
            try {
                PictureInPictureParams params = new PictureInPictureParams.Builder()
                    .setAspectRatio(new Rational(16, 9))
                    .build();
                enterPictureInPictureMode(params);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void onPictureInPictureModeChanged(
        boolean isInPictureInPictureMode,
        @NonNull Configuration newConfig
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        if (isInPictureInPictureMode) {
            endSpeedBoost();
            hideGestureHud(true);
            if (topBar != null) {
                topBar.setVisibility(View.GONE);
            }
            if (upNextPill != null) {
                upNextPill.setVisibility(View.GONE);
            }
            hideSkipIntroPill(true);
            if (playerView != null) {
                playerView.hideController();
                playerView.setUseController(false);
            }
        } else {
            setupFullscreen();
            if (playerView != null && !isBuffering) {
                playerView.setUseController(true);
            }
            if (topBar != null) {
                if (isBuffering) {
                    topBar.setVisibility(View.VISIBLE);
                } else if (playerView != null) {
                    topBar.setVisibility(
                        playerView.isControllerFullyVisible() ? View.VISIBLE : View.GONE
                    );
                }
            }
            updateUpNextVisibility();
            updateSkipIntroVisibility();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        endSpeedBoost();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode()) {
            return;
        }
        if (player != null) {
            player.pause();
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        endSpeedBoost();
        if (player != null) {
            player.pause();
        }
    }

    @Override
    protected void onDestroy() {
        stopStatusPolling();
        overlayCheckRunning = false;
        statusHandler.removeCallbacks(upNextCheckRunnable);
        statusHandler.removeCallbacks(hideGestureHudRunnable);
        if (statusExecutor != null) {
            statusExecutor.shutdownNow();
            statusExecutor = null;
        }
        if (!TextUtils.isEmpty(torrHash)) {
            TorrServerManager.dropTorrentAsync(torrHash);
        }
        dropPrewarmedFallbackIfUnused();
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
        statusHandler.removeCallbacks(directHttpStallRunnable);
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
                if (!TextUtils.isEmpty(torrHash)) {
                    for (int i = 0; i < list.length(); i++) {
                        JSONObject obj = list.optJSONObject(i);
                        if (obj == null) continue;
                        if (torrHash.equalsIgnoreCase(obj.optString("hash", ""))) {
                            active = obj;
                            break;
                        }
                    }
                } else {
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
                }
                if (active == null) return;

                int seeds = active.optInt("connected_seeders", 0);
                int peers = Math.max(
                    active.optInt("active_peers", 0),
                    active.optInt("total_peers", 0)
                );
                double speedBytes = active.optDouble("download_speed", 0.0);
                String speedLabel = speedBytes >= 1048576.0
                    ? String.format(Locale.US, "%.1f MB/s", speedBytes / 1048576.0)
                    : String.format(Locale.US, "%d KB/s", Math.round(speedBytes / 1024.0));
                String label;
                if (seeds > 0 || speedBytes >= 1024.0) {
                    label = String.format(Locale.US, "Cargando video… %d seeds · %s", Math.max(seeds, 1), speedLabel);
                } else if (peers > 0) {
                    label = String.format(Locale.US, "Negociando con %d peers P2P…", peers);
                } else {
                    label = "Buscando peers P2P…";
                }
                final boolean stalled = seeds == 0 && speedBytes < 1024.0;
                final long stallLimitMs = peers > 0 ? PEER_HANDSHAKE_FAILOVER_MS : DEAD_SWARM_FAILOVER_MS;
                final boolean crawling = !stalled && speedBytes < CRAWL_SPEED_THRESHOLD_BPS;
                runOnUiThread(() -> {
                    if (finished) return;
                    boolean stillLoading = loadingOverlay != null && loadingOverlay.getVisibility() == View.VISIBLE;
                    if (stillLoading && loadingText != null) {
                        loadingText.setText(label);
                    }
                    if (!stillLoading) {
                        zeroSpeedSinceMs = 0L;
                        crawlSpeedSinceMs = 0L;
                        return;
                    }
                    long now = System.currentTimeMillis();
                    if (stalled) {
                        crawlSpeedSinceMs = 0L;
                        if (zeroSpeedSinceMs == 0L) {
                            zeroSpeedSinceMs = now;
                        } else {
                            long stalledFor = now - zeroSpeedSinceMs;
                            if (stalledFor >= PREWARM_NEXT_AT_MS && !prewarmedNextFallback) {
                                prewarmedNextFallback = true;
                                prewarmNextFallbackCandidate();
                            }
                            if (stalledFor >= stallLimitMs) {
                                if (trySwitchToNextFallback("Sin seeds activos · Cambiando")) {
                                    return;
                                }
                                stopStatusPolling();
                                hadError = true;
                                finishWithResult(false, "Sin seeds activos, probando siguiente fuente…");
                                return;
                            }
                        }
                    } else {
                        zeroSpeedSinceMs = 0L;
                        if (crawling) {
                            if (crawlSpeedSinceMs == 0L) {
                                crawlSpeedSinceMs = now;
                            } else {
                                long crawlingFor = now - crawlSpeedSinceMs;
                                if (crawlingFor >= PREWARM_NEXT_AT_MS && !prewarmedNextFallback) {
                                    prewarmedNextFallback = true;
                                    prewarmNextFallbackCandidate();
                                }
                                if (crawlingFor >= CRAWL_FAILOVER_MS) {
                                    if (trySwitchToNextFallback("Fuente lenta · Cambiando")) {
                                        return;
                                    }
                                    stopStatusPolling();
                                    hadError = true;
                                    finishWithResult(false, "Fuente muy lenta, probando siguiente…");
                                }
                            }
                        } else {
                            crawlSpeedSinceMs = 0L;
                        }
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
            builder.setPreferredAudioLanguages("es-419", "es-MX", "es-LA", "lat", "es", "spa");
        } else if ("castellano".equals(preferredAudio)) {
            builder.setPreferredAudioLanguages("es-ES", "es", "spa");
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
        if (player == null || userSelectedAudioTrack) return;
        if (!"latino".equals(preferredAudio) && !"castellano".equals(preferredAudio)) {
            return;
        }

        boolean anySupportedAudio = false;
        int selectedAudioCount = 0;
        int bestScore = 0;
        Tracks.Group bestGroup = null;
        int bestTrackIndex = -1;
        String bestTrackKey = null;

        int groupIndex = 0;
        for (Tracks.Group group : tracks.getGroups()) {
            if (group.getType() != C.TRACK_TYPE_AUDIO) {
                groupIndex++;
                continue;
            }
            for (int i = 0; i < group.length; i++) {
                if (!group.isTrackSupported(i)) continue;
                anySupportedAudio = true;
                if (group.isTrackSelected(i)) {
                    selectedAudioCount++;
                }
                Format format = group.getTrackFormat(i);
                int score = scoreAudioTrack(format, preferredAudio);
                if (score > bestScore) {
                    bestScore = score;
                    bestGroup = group;
                    bestTrackIndex = i;
                    bestTrackKey = groupIndex + ":" + i + ":" + (format.id != null ? format.id : "");
                }
            }
            groupIndex++;
        }

        if (!anySupportedAudio || bestGroup == null || bestScore <= 0) return;

        boolean bestAlreadySoleSelected =
            bestGroup.isTrackSelected(bestTrackIndex) && selectedAudioCount == 1;
        if (bestAlreadySoleSelected) {
            hasAutoSelectedAudio = true;
            return;
        }

        if (bestTrackKey != null && bestTrackKey.equals(lastForcedAudioTrackKey)) {
            return;
        }

        lastForcedAudioTrackKey = bestTrackKey;
        hasAutoSelectedAudio = true;
        player.setTrackSelectionParameters(
            player.getTrackSelectionParameters()
                .buildUpon()
                .setOverrideForType(new TrackSelectionOverride(bestGroup.getMediaTrackGroup(), bestTrackIndex))
                .build()
        );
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
        String lang = foldLower(format.language).replace('_', '-');
        String label = foldLower(format.label);

        boolean isLatino =
            "lat".equals(lang)
                || "es-419".equals(lang)
                || "es-mx".equals(lang)
                || "es-la".equals(lang)
                || "es-ar".equals(lang)
                || "es-co".equals(lang)
                || "es-cl".equals(lang)
                || "es-pe".equals(lang)
                || "es-ve".equals(lang)
                || label.contains("latino")
                || label.contains("latina")
                || label.contains("latam")
                || label.contains("latin")
                || label.contains("mexico")
                || label.contains("mexican")
                || label.contains("es-419")
                || label.contains("es-mx")
                || label.contains("es-la")
                || LAT_TOKEN_PATTERN.matcher(label).find()
                || LAT_TOKEN_PATTERN.matcher(lang).find();

        boolean isCastellano =
            "es-es".equals(lang)
                || label.contains("castellano")
                || label.contains("es-es")
                || label.contains("espana")
                || label.contains("spain")
                || label.contains("iberic")
                || CAST_TOKEN_PATTERN.matcher(label).find();

        boolean isGenericSpanish =
            "es".equals(lang)
                || "spa".equals(lang)
                || "esp".equals(lang)
                || lang.startsWith("es-")
                || label.contains("espanol")
                || label.contains("spanish")
                || ES_TOKEN_PATTERN.matcher(label).find()
                || ES_TOKEN_PATTERN.matcher(lang).find();

        int score = 0;
        if ("latino".equals(audioPref)) {
            if (isLatino) score = 100;
            else if (isGenericSpanish && !isCastellano) score = 75;
            else if (isCastellano) score = 50;
        } else if ("castellano".equals(audioPref)) {
            if (isCastellano) score = 100;
            else if (isGenericSpanish && !isLatino) score = 75;
            else if (isLatino) score = 50;
        }

        if (score > 0) {
            boolean isCommentaryOrDesc =
                label.contains("commentary")
                    || label.contains("comentario")
                    || label.contains("descript")
                    || (format.roleFlags & (C.ROLE_FLAG_COMMENTARY | C.ROLE_FLAG_DESCRIBES_VIDEO)) != 0;
            if (isCommentaryOrDesc) {
                score = Math.max(10, score - 25);
            }
        }

        return score;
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
            builder.setMessage("No hay pistas de audio disponibles para esta fuente. Toca «Cambiar fuente» para probar otra opción.");
            builder.setNeutralButton("Cambiar fuente", (dialog, which) -> finishWithResult(false, null, true));
            builder.setPositiveButton("Cerrar", null);
            builder.show();
            return;
        }

        boolean singleTrackOnly = choices.size() == 1;
        if (singleTrackOnly) {
            builder.setTitle("Pista de audio (1 pista disponible)");
        }

        CharSequence[] items = new CharSequence[singleTrackOnly ? 2 : choices.size()];
        int checkedIndex = -1;
        for (int i = 0; i < choices.size(); i++) {
            TrackChoice c = choices.get(i);
            items[i] = c.selected ? "✓ " + c.displayLabel : c.displayLabel;
            if (c.selected && checkedIndex < 0) {
                checkedIndex = i;
            }
        }
        if (singleTrackOnly) {
            items[1] = "Este archivo solo contiene 1 audio · Toca «Cambiar fuente» para otro idioma";
        }

        builder.setSingleChoiceItems(items, checkedIndex, (dialog, which) -> {
            if (which >= choices.size()) {
                dialog.dismiss();
                finishWithResult(false, null, true);
                return;
            }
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
        builder.setNeutralButton("Tamaño: " + SUBTITLE_SIZE_LABELS[subtitleSizeIndex], (dialog, which) -> {
            subtitleSizeIndex = (subtitleSizeIndex + 1) % SUBTITLE_SIZE_FRACTIONS.length;
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putInt(PREF_SUBTITLE_SIZE_INDEX, subtitleSizeIndex)
                .apply();
            applySubtitleTextSize();
            showGestureHud("Subtítulos: " + SUBTITLE_SIZE_LABELS[subtitleSizeIndex]);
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

    private String foldLower(String value) {
        if (value == null) return "";
        String trimmed = value.trim();
        if (trimmed.isEmpty()) return "";
        String decomposed = Normalizer.normalize(trimmed, Normalizer.Form.NFD);
        return DIACRITICS_PATTERN.matcher(decomposed).replaceAll("").toLowerCase(Locale.ROOT);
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
