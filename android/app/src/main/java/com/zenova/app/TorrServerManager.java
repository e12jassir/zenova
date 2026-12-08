package com.zenova.app;

import android.app.UiModeManager;
import android.content.Context;
import android.content.res.Configuration;
import android.net.Uri;
import android.util.Log;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Manages the embedded libtorrserver.so daemon process on 127.0.0.1:8090.
 */
public final class TorrServerManager {
    public interface StatusCallback {
        void onStatus(String message);
    }

    private static final String TAG = "TorrServer";
    private static final String BASE_URL = "http://127.0.0.1:8090";
    private static final String ECHO_URL = BASE_URL + "/echo";
    private static final String SETTINGS_URL = BASE_URL + "/settings";
    private static final String TORRENTS_URL = BASE_URL + "/torrents";
    private static final int ECHO_TIMEOUT_MS = 400;
    private static final int POLL_INTERVAL_MS = 200;
    private static final int EXISTING_PROCESS_WAIT_MS = 3000;
    private static final int STARTUP_WAIT_MS = 6000;
    private static final long RESOLVE_TIMEOUT_MS = 4_600L;
    private static final long DEAD_METADATA_ABORT_MS = 3_200L;
    private static final long RESOLVE_POLL_INTERVAL_MS = 180L;
    private static final Pattern HEX_BTIH_PATTERN =
        Pattern.compile("btih(?:%3A|:)([a-fA-F0-9]{40})(?:[^a-zA-Z0-9]|$)", Pattern.CASE_INSENSITIVE);
    private static final Pattern BASE32_BTIH_PATTERN =
        Pattern.compile("btih(?:%3A|:)([a-zA-Z2-7]{32})(?:[^a-zA-Z0-9]|$)", Pattern.CASE_INSENSITIVE);
    private static final Pattern SAMPLE_WORD_PATTERN =
        Pattern.compile("\\bsample\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern SEASON_TAG_PATTERN =
        Pattern.compile("(^|[^a-z0-9])s(\\d{1,2})(?!\\d)", Pattern.CASE_INSENSITIVE);
    private static final Pattern INDEX_PARAM_PATTERN =
        Pattern.compile("([?&])index=\\d*");
    private static final String[] VIDEO_EXTENSIONS = {
        ".mkv", ".mp4", ".avi", ".mov", ".m4v", ".webm", ".ts", ".m2ts"
    };
    private static final String CONFIG_VERSION_FILE = ".zenova_torr_cfg_v6";
    // Verified live HTTP/HTTPS trackers FIRST so CGNAT/ISP UDP tracker blocks (ports 1337/6969)
    // never stall swarm discovery, while uTP stays enabled for peer-to-peer NAT hole-punching.
    private static final String DEFAULT_TRACKERS_LIST =
        "http://tracker.opentrackr.org:1337/announce\n"
        + "http://tracker.dler.org:6969/announce\n"
        + "http://tracker2.dler.org:80/announce\n"
        + "http://tracker.dler.com:6969/announce\n"
        + "http://open.tracker.cl:1337/announce\n"
        + "http://tracker.renfei.net:8080/announce\n"
        + "https://tracker.aburaya.live:443/announce\n"
        + "https://t1.hloli.org:443/announce\n"
        + "http://t.overflow.biz:6969/announce\n"
        + "http://tracker.mywaifu.best:6969/announce\n"
        + "https://tracker.pmman.tech:443/announce\n"
        + "https://ht.therarbg.to:443/announce\n"
        + "http://tracker.edkj.club:6969/announce\n"
        + "https://track3r.site:443/announce\n"
        + "udp://tracker.opentrackr.org:1337/announce\n"
        + "udp://open.stealth.si:80/announce\n"
        + "udp://open.demonii.com:1337/announce\n"
        + "udp://exodus.desync.com:6969/announce\n"
        + "wss://tracker.openwebtorrent.com";

    private static JSONObject buildFastSetsObject(boolean isTv) {
        long cacheBytes = isTv ? 33554432L : 50331648L;
        int connectionsLimit = isTv ? 85 : 115;
        JSONObject sets = new JSONObject();
        try {
            sets.put("CacheSize", cacheBytes);
            // ReaderReadAHead = 40 focuses initial peer bandwidth on the immediate ~13-20MB head
            // window instead of fragmenting piece requests across 95% of CacheSize at byte 0.
            sets.put("ReaderReadAHead", 40);
            // PreloadCache = 0 delivers HTTP 200/206 headers immediately once metadata + first chunk
            // arrive instead of blocking 20-30s on low-seeder streams and triggering SocketTimeoutException.
            sets.put("PreloadCache", 0);
            sets.put("UseDisk", false);
            sets.put("RemoveCacheOnDrop", true);
            sets.put("ForceEncrypt", false);
            sets.put("RetrackersMode", 1);
            sets.put("DefaultTrackers", DEFAULT_TRACKERS_LIST);
            sets.put("TorrentDisconnectTimeout", 45);
            sets.put("EnableIPv6", false);
            sets.put("DisableTCP", false);
            sets.put("DisableUTP", false);
            sets.put("DisableUPNP", false);
            sets.put("DisableDHT", false);
            sets.put("DisablePEX", false);
            sets.put("DisableUpload", false);
            sets.put("DownloadRateLimit", 0);
            sets.put("UploadRateLimit", 256);
            sets.put("ConnectionsLimit", connectionsLimit);
            sets.put("ResponsiveMode", true);
            sets.put("StoreSettingsInJson", true);
        } catch (Exception ignored) {
        }
        return sets;
    }

    private static String buildFastSettingsJson(boolean isTv) {
        JSONObject root = new JSONObject();
        try {
            root.put("BitTorr", buildFastSetsObject(isTv));
            return root.toString(2) + "\n";
        } catch (Exception e) {
            return "{}\n";
        }
    }

    private static boolean applyFastSettings(boolean isTv) {
        HttpURLConnection conn = null;
        try {
            JSONObject payload = new JSONObject();
            payload.put("action", "set");
            payload.put("sets", buildFastSetsObject(isTv));
            byte[] bytes = payload.toString().getBytes(StandardCharsets.UTF_8);

            URL url = new URL(SETTINGS_URL);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setDoOutput(true);
            conn.setConnectTimeout(2000);
            conn.setReadTimeout(6000);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
            }
            int code = conn.getResponseCode();
            return code >= 200 && code < 300;
        } catch (Exception e) {
            Log.w(TAG, "Failed to POST /settings to TorrServer", e);
            return false;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static boolean isTelevisionDevice(Context context) {
        if (context == null) return false;
        UiModeManager uiModeManager = (UiModeManager) context.getSystemService(Context.UI_MODE_SERVICE);
        return uiModeManager != null
            && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
    }

    private static volatile Context appContext;
    private static Process process;
    private static volatile boolean fastSettingsApplied = false;

    private TorrServerManager() {}

    public static synchronized boolean ensureRunning(Context context) {
        if (context != null) {
            appContext = context.getApplicationContext();
        }
        Context ctx = context != null ? context.getApplicationContext() : appContext;
        boolean isTv = isTelevisionDevice(ctx);

        if (isEchoHealthy()) {
            // If we own a live child process, reuse it immediately.
            // If process == null, an orphaned libtorrserver.so from a prior dead JVM is still bound
            // to :8090 with a broken stdout pipe (SIGPIPE risk). Shut it down cleanly and respawn.
            if (process != null && process.isAlive()) {
                if (!fastSettingsApplied) {
                    fastSettingsApplied = applyFastSettings(isTv);
                }
                return true;
            }
            if (ctx == null) {
                return true;
            }
            requestGracefulShutdown();
            long waitEnd = System.currentTimeMillis() + 1200L;
            while (System.currentTimeMillis() < waitEnd && isEchoHealthy()) {
                try {
                    Thread.sleep(100L);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
            if (isEchoHealthy()) {
                if (!fastSettingsApplied) {
                    fastSettingsApplied = applyFastSettings(isTv);
                }
                return true;
            }
        }
        if (ctx == null) {
            return false;
        }

        File bin = new File(ctx.getApplicationInfo().nativeLibraryDir, "libtorrserver.so");
        if (!bin.exists()) {
            Log.w(TAG, "libtorrserver.so not found at " + bin.getAbsolutePath());
            return false;
        }

        File dataDir = new File(ctx.getFilesDir(), "torrserver");
        if (!dataDir.exists() && !dataDir.mkdirs()) {
            Log.w(TAG, "Failed to create torrserver dataDir: " + dataDir.getAbsolutePath());
        }

        if (process != null && process.isAlive()) {
            boolean ready = pollHealthy(EXISTING_PROCESS_WAIT_MS);
            if (ready && !fastSettingsApplied) {
                fastSettingsApplied = applyFastSettings(isTv);
            }
            return ready;
        }

        try {
            fastSettingsApplied = false;
            File staleConfigFile = new File(dataDir, "config.yaml");
            if (staleConfigFile.exists() && !staleConfigFile.delete()) {
                Log.w(TAG, "Failed to remove stale Silo config.yaml");
            }

            // Reset legacy BBolt config.db once when migrating settings version
            File versionStamp = new File(dataDir, CONFIG_VERSION_FILE);
            if (!versionStamp.exists()) {
                File legacyDb = new File(dataDir, "config.db");
                if (legacyDb.exists() && !legacyDb.delete()) {
                    Log.w(TAG, "Failed to remove legacy config.db");
                }
                try (FileOutputStream vfos = new FileOutputStream(versionStamp)) {
                    vfos.write("5\n".getBytes(StandardCharsets.UTF_8));
                }
            }

            File settingsFile = new File(dataDir, "settings.json");
            try (FileOutputStream fos = new FileOutputStream(settingsFile)) {
                fos.write(buildFastSettingsJson(isTv).getBytes(StandardCharsets.UTF_8));
            }

            ProcessBuilder pb = new ProcessBuilder(
                bin.getAbsolutePath(),
                "--port", "8090",
                "--path", dataDir.getAbsolutePath()
            )
                .directory(dataDir)
                .redirectErrorStream(true);
            process = pb.start();
            startLogDrainThread(process);
        } catch (IOException e) {
            Log.e(TAG, "Failed to start libtorrserver.so", e);
            process = null;
            return false;
        }

        boolean healthy = pollHealthy(STARTUP_WAIT_MS);
        if (healthy) {
            fastSettingsApplied = applyFastSettings(isTv);
        }
        return healthy;
    }

    private static void requestGracefulShutdown() {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(BASE_URL + "/shutdown");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(400);
            conn.setReadTimeout(400);
            conn.getResponseCode();
        } catch (Exception ignored) {
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    public static boolean isEchoHealthy() {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(ECHO_URL);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(ECHO_TIMEOUT_MS);
            conn.setReadTimeout(ECHO_TIMEOUT_MS);
            int code = conn.getResponseCode();
            return code >= 200 && code < 300;
        } catch (IOException e) {
            return false;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    public static synchronized void stop() {
        if (process != null) {
            process.destroy();
            if (process.isAlive()) {
                process.destroyForcibly();
            }
            process = null;
        }
    }

    public static final String DEAD_SWARM_SENTINEL = "ZENOVA_DEAD_SWARM";
    private static final long RACE_TIMEOUT_MS = 3_600L;
    private static final long RACE_OVERTAKE_DEAD_MS = 1_400L;
    private static final long RACE_OVERTAKE_WEAK_MS = 2_500L;
    private static final long RACE_POLL_INTERVAL_MS = 220L;

    public static final class SwarmCandidate {
        public final int queueIndex;
        public final String url;
        public final String targetFilename;
        public final String torrHash;

        public SwarmCandidate(int queueIndex, String url, String targetFilename, String torrHash) {
            this.queueIndex = queueIndex;
            this.url = url;
            this.targetFilename = targetFilename;
            this.torrHash = torrHash;
        }
    }

    public static final class SwarmRaceResult {
        public final int winnerQueueIndex;
        public final String resolvedUrl;
        public final String winnerHash;
        public final List<Integer> droppedQueueIndices;

        public SwarmRaceResult(
            int winnerQueueIndex,
            String resolvedUrl,
            String winnerHash,
            List<Integer> droppedQueueIndices
        ) {
            this.winnerQueueIndex = winnerQueueIndex;
            this.resolvedUrl = resolvedUrl;
            this.winnerHash = winnerHash;
            this.droppedQueueIndices = droppedQueueIndices;
        }
    }

    private static final class RacerState {
        final SwarmCandidate candidate;
        final String magnet;
        String hash;
        JSONArray fileStats;
        int connectedSeeders;
        int activePeers;
        int totalPeers;
        double downloadSpeed;

        RacerState(SwarmCandidate candidate, String magnet, String hash) {
            this.candidate = candidate;
            this.magnet = magnet;
            this.hash = hash;
        }

        int healthScore() {
            int score = connectedSeeders * 6 + activePeers * 2;
            if (downloadSpeed > 20_000.0) score += 8;
            if (fileStats != null && fileStats.length() > 0) score += 4;
            return score;
        }

        boolean isStrongLive() {
            return fileStats != null
                && fileStats.length() > 0
                && (connectedSeeders >= 2 || activePeers >= 3 || downloadSpeed > 20_000.0);
        }

        boolean hasAnyLife() {
            return (fileStats != null && fileStats.length() > 0)
                || connectedSeeders > 0
                || activePeers > 0
                || totalPeers > 0;
        }
    }

    /**
     * Races up to 3 P2P torrent candidates simultaneously in TorrServer (Happy Eyeballs)
     * so dead/unseeded primary swarms never waste 15-20s in serial failover.
     * Drops all losing racers immediately before returning.
     */
    public static SwarmRaceResult raceSwarmCandidates(
        List<SwarmCandidate> candidates,
        int season,
        int episode,
        boolean isMovie,
        StatusCallback onStatus
    ) {
        if (candidates == null || candidates.isEmpty()) {
            return new SwarmRaceResult(-2, DEAD_SWARM_SENTINEL, null, new ArrayList<>());
        }
        if (candidates.size() == 1) {
            SwarmCandidate sole = candidates.get(0);
            String resolved = resolveExactStreamUrl(
                sole.url,
                sole.targetFilename,
                season,
                episode,
                isMovie,
                sole.torrHash,
                onStatus
            );
            if (DEAD_SWARM_SENTINEL.equals(resolved)) {
                return new SwarmRaceResult(-2, DEAD_SWARM_SENTINEL, null, new ArrayList<>());
            }
            return new SwarmRaceResult(
                sole.queueIndex,
                resolved,
                sole.torrHash != null ? sole.torrHash : extractInfoHashFromUrl(resolved),
                new ArrayList<>()
            );
        }

        if (!isEchoHealthy()) {
            ensureRunning(null);
        }
        if (!isEchoHealthy()) {
            SwarmCandidate first = candidates.get(0);
            return new SwarmRaceResult(first.queueIndex, first.url, first.torrHash, new ArrayList<>());
        }

        List<RacerState> racers = new ArrayList<>();
        Set<String> seenHashes = new HashSet<>();
        for (SwarmCandidate c : candidates) {
            if (c == null || c.url == null || !c.url.startsWith(BASE_URL + "/stream/")) continue;
            String magnet;
            try {
                magnet = Uri.parse(c.url).getQueryParameter("link");
            } catch (Exception e) {
                continue;
            }
            if (magnet == null || magnet.trim().isEmpty()) continue;
            String hash = (c.torrHash != null && !c.torrHash.trim().isEmpty())
                ? c.torrHash.trim().toLowerCase(Locale.US)
                : extractInfoHashFromUrl(c.url);
            if (hash == null || hash.isEmpty() || !seenHashes.add(hash)) continue;
            racers.add(new RacerState(c, magnet, hash));
            if (racers.size() >= 3) break;
        }

        if (racers.size() <= 1) {
            SwarmCandidate sole = racers.isEmpty() ? candidates.get(0) : racers.get(0).candidate;
            String resolved = resolveExactStreamUrl(
                sole.url,
                sole.targetFilename,
                season,
                episode,
                isMovie,
                sole.torrHash,
                onStatus
            );
            if (DEAD_SWARM_SENTINEL.equals(resolved)) {
                return new SwarmRaceResult(-2, DEAD_SWARM_SENTINEL, null, new ArrayList<>());
            }
            return new SwarmRaceResult(
                sole.queueIndex,
                resolved,
                sole.torrHash != null ? sole.torrHash : extractInfoHashFromUrl(resolved),
                new ArrayList<>()
            );
        }

        notifyStatus(onStatus, "Probando " + racers.size() + " fuentes P2P en paralelo…");

        // Add all racers simultaneously so tracker announces run in parallel
        List<Thread> addThreads = new ArrayList<>();
        for (final RacerState r : racers) {
            Thread t = new Thread(() -> {
                try {
                    JSONObject addPayload = new JSONObject();
                    addPayload.put("action", "add");
                    addPayload.put("link", r.magnet);
                    addPayload.put("save_to_db", false);
                    JSONObject resp = postTorrentsJson(addPayload, 1800, 2800);
                    if (resp != null) {
                        String respHash = resp.optString("hash", "").trim();
                        if (!respHash.isEmpty()) r.hash = respHash.toLowerCase(Locale.US);
                        JSONArray fs = extractFileStats(resp);
                        if (fs != null && fs.length() > 0) r.fileStats = fs;
                        r.connectedSeeders = resp.optInt("connected_seeders", 0);
                        r.activePeers = resp.optInt("active_peers", 0);
                        r.totalPeers = resp.optInt("total_peers", 0);
                        r.downloadSpeed = resp.optDouble("download_speed", 0.0);
                    }
                } catch (Exception ignored) {
                }
            }, "torr-race-add");
            t.start();
            addThreads.add(t);
        }
        for (Thread t : addThreads) {
            try {
                t.join(1400L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            }
        }

        RacerState winner = null;
        long startedAt = System.currentTimeMillis();
        long deadline = startedAt + RACE_TIMEOUT_MS;

        while (System.currentTimeMillis() < deadline && !Thread.currentThread().isInterrupted()) {
            RacerState primary = racers.get(0);
            if (primary.isStrongLive()) {
                winner = primary;
                break;
            }

            long elapsed = System.currentTimeMillis() - startedAt;
            if (elapsed >= RACE_OVERTAKE_DEAD_MS && primary.fileStats == null
                && primary.connectedSeeders == 0 && primary.activePeers == 0) {
                RacerState bestAlt = findBestStrongRacer(racers, 1);
                if (bestAlt != null) {
                    winner = bestAlt;
                    break;
                }
            }
            if (elapsed >= RACE_OVERTAKE_WEAK_MS
                && primary.connectedSeeders == 0 && primary.activePeers <= 1) {
                RacerState bestAlt = findBestStrongRacer(racers, 1);
                if (bestAlt != null) {
                    winner = bestAlt;
                    break;
                }
            }

            try {
                Thread.sleep(RACE_POLL_INTERVAL_MS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                break;
            }

            int maxPeersSeen = 0;
            for (RacerState r : racers) {
                if (r.hash == null || r.hash.isEmpty()) continue;
                try {
                    JSONObject getPayload = new JSONObject();
                    getPayload.put("action", "get");
                    getPayload.put("hash", r.hash);
                    JSONObject getResp = postTorrentsJson(getPayload, 1000, 1400);
                    if (getResp != null) {
                        JSONArray fs = extractFileStats(getResp);
                        if (fs != null && fs.length() > 0) r.fileStats = fs;
                        r.connectedSeeders = getResp.optInt("connected_seeders", r.connectedSeeders);
                        r.activePeers = getResp.optInt("active_peers", r.activePeers);
                        r.totalPeers = getResp.optInt("total_peers", r.totalPeers);
                        r.downloadSpeed = getResp.optDouble("download_speed", r.downloadSpeed);
                        int peers = extractPeerCount(getResp);
                        if (peers > maxPeersSeen) maxPeersSeen = peers;
                    }
                } catch (Exception ignored) {
                }
            }
            if (maxPeersSeen > 0) {
                notifyStatus(onStatus, "Conectando mejor fuente P2P (" + maxPeersSeen + " peers)…");
            }
        }

        if (winner == null) {
            RacerState bestWithStats = null;
            RacerState bestAlive = null;
            for (RacerState r : racers) {
                if (r.fileStats != null && r.fileStats.length() > 0) {
                    if (bestWithStats == null || r.healthScore() > bestWithStats.healthScore()) {
                        bestWithStats = r;
                    }
                } else if (r.hasAnyLife()) {
                    if (bestAlive == null || r.healthScore() > bestAlive.healthScore()) {
                        bestAlive = r;
                    }
                }
            }
            winner = bestWithStats != null ? bestWithStats : bestAlive;
        }

        List<Integer> droppedIndices = new ArrayList<>();
        if (winner == null) {
            for (RacerState r : racers) {
                dropTorrentAsync(r.hash);
                if (r.candidate.queueIndex >= 0) {
                    droppedIndices.add(r.candidate.queueIndex);
                }
            }
            return new SwarmRaceResult(-2, DEAD_SWARM_SENTINEL, null, droppedIndices);
        }

        for (RacerState r : racers) {
            if (r != winner) {
                dropTorrentAsync(r.hash);
                if (r.candidate.queueIndex >= 0 && !r.hasAnyLife()) {
                    droppedIndices.add(r.candidate.queueIndex);
                }
            }
        }

        String resolvedUrl = winner.candidate.url;
        if (winner.fileStats != null && winner.fileStats.length() > 0) {
            int matchedId = findBestFileId(
                winner.fileStats,
                winner.candidate.targetFilename,
                season,
                episode,
                isMovie
            );
            if (matchedId > 0) {
                Matcher indexMatcher = INDEX_PARAM_PATTERN.matcher(resolvedUrl);
                if (indexMatcher.find()) {
                    resolvedUrl = indexMatcher.replaceFirst("$1index=" + matchedId);
                } else {
                    resolvedUrl = resolvedUrl + (resolvedUrl.contains("?") ? "&" : "?") + "index=" + matchedId;
                }
            }
        }

        return new SwarmRaceResult(
            winner.candidate.queueIndex,
            resolvedUrl,
            winner.hash,
            droppedIndices
        );
    }

    private static RacerState findBestStrongRacer(List<RacerState> racers, int startIndex) {
        RacerState best = null;
        for (int i = startIndex; i < racers.size(); i++) {
            RacerState r = racers.get(i);
            if (r.isStrongLive() && (best == null || r.healthScore() > best.healthScore())) {
                best = r;
            }
        }
        return best;
    }

    public static void warmTorrentAsync(String streamUrl) {
        if (streamUrl == null || !streamUrl.startsWith(BASE_URL + "/stream/")) {
            return;
        }
        final String rawUrl = streamUrl;
        Thread t = new Thread(() -> {
            try {
                String magnet = Uri.parse(rawUrl).getQueryParameter("link");
                if (magnet == null || magnet.trim().isEmpty() || !isEchoHealthy()) {
                    return;
                }
                JSONObject payload = new JSONObject();
                payload.put("action", "add");
                payload.put("link", magnet);
                payload.put("save_to_db", false);
                postTorrentsJson(payload, 1500, 2500);
            } catch (Exception ignored) {
            }
        }, "torrserver-warm");
        t.setDaemon(true);
        t.start();
    }

    public static void dropTorrentAsync(String hash) {
        if (hash == null || hash.trim().isEmpty()) {
            return;
        }
        final String targetHash = hash.trim();
        Thread t = new Thread(() -> {
            try {
                JSONObject payload = new JSONObject();
                payload.put("action", "drop");
                payload.put("hash", targetHash);
                postTorrentsJson(payload, 1000, 1000);
            } catch (Exception ignored) {
            }
        }, "torrserver-drop");
        t.setDaemon(true);
        t.start();
    }

    public static String extractInfoHashFromUrl(String streamUrl) {
        if (streamUrl == null || streamUrl.isEmpty()) {
            return null;
        }
        Matcher hexMatcher = HEX_BTIH_PATTERN.matcher(streamUrl);
        if (hexMatcher.find()) {
            return hexMatcher.group(1).toLowerCase(Locale.US);
        }
        Matcher base32Matcher = BASE32_BTIH_PATTERN.matcher(streamUrl);
        if (base32Matcher.find()) {
            return base32Matcher.group(1).toLowerCase(Locale.US);
        }
        return null;
    }

    public static String resolveExactStreamUrl(
        String originalUrl,
        String targetFilename,
        int season,
        int episode,
        boolean isMovie,
        String torrHash,
        StatusCallback onStatus
    ) {
        if (originalUrl == null || !originalUrl.startsWith(BASE_URL + "/stream/")) {
            return originalUrl;
        }

        String magnet;
        try {
            magnet = Uri.parse(originalUrl).getQueryParameter("link");
        } catch (Exception e) {
            return originalUrl;
        }
        if (magnet == null || magnet.trim().isEmpty()) {
            return originalUrl;
        }

        String hash = (torrHash != null && !torrHash.trim().isEmpty())
            ? torrHash.trim().toLowerCase(Locale.US)
            : extractInfoHashFromUrl(originalUrl);

        if (!isEchoHealthy()) {
            ensureRunning(null);
        }
        if (!isEchoHealthy()) {
            return originalUrl;
        }

        notifyStatus(onStatus, "Resolviendo archivo exacto…");

        try {
            JSONObject addPayload = new JSONObject();
            addPayload.put("action", "add");
            addPayload.put("link", magnet);
            addPayload.put("save_to_db", false);

            JSONObject resp = postTorrentsJson(addPayload, 2500, 5000);
            JSONArray fileStats = extractFileStats(resp);
            if (resp != null) {
                String respHash = resp.optString("hash", "");
                if (!respHash.trim().isEmpty()) {
                    hash = respHash.trim().toLowerCase(Locale.US);
                }
            }

            if ((fileStats == null || fileStats.length() == 0) && hash != null && !hash.isEmpty()) {
                long startedAt = System.currentTimeMillis();
                long deadline = startedAt + RESOLVE_TIMEOUT_MS;
                while (System.currentTimeMillis() < deadline && !Thread.currentThread().isInterrupted()) {
                    try {
                        Thread.sleep(RESOLVE_POLL_INTERVAL_MS);
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                        break;
                    }

                    JSONObject getPayload = new JSONObject();
                    getPayload.put("action", "get");
                    getPayload.put("hash", hash);
                    JSONObject getResp = postTorrentsJson(getPayload, 1800, 3000);
                    if (getResp != null) {
                        fileStats = extractFileStats(getResp);
                        if (fileStats != null && fileStats.length() > 0) {
                            break;
                        }
                        int peers = extractPeerCount(getResp);
                        if (peers > 0) {
                            notifyStatus(onStatus, "Conectando con " + peers + " peers P2P…");
                        } else {
                            if (System.currentTimeMillis() - startedAt >= DEAD_METADATA_ABORT_MS) {
                                return DEAD_SWARM_SENTINEL;
                            }
                            notifyStatus(onStatus, "Resolviendo archivo exacto…");
                        }
                    }
                }
            }

            if (fileStats != null && fileStats.length() > 0) {
                int matchedId = findBestFileId(fileStats, targetFilename, season, episode, isMovie);
                if (matchedId > 0) {
                    Matcher indexMatcher = INDEX_PARAM_PATTERN.matcher(originalUrl);
                    if (indexMatcher.find()) {
                        return indexMatcher.replaceFirst("$1index=" + matchedId);
                    }
                    return originalUrl + (originalUrl.contains("?") ? "&" : "?") + "index=" + matchedId;
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed to resolve exact stream file index", e);
        }

        return originalUrl;
    }

    private static JSONArray extractFileStats(JSONObject resp) {
        if (resp == null) {
            return null;
        }
        JSONArray fileStats = resp.optJSONArray("file_stats");
        if (fileStats != null) {
            return fileStats;
        }
        JSONObject data = resp.optJSONObject("data");
        return data != null ? data.optJSONArray("file_stats") : null;
    }

    private static int extractPeerCount(JSONObject resp) {
        int seeds = resp.optInt("connected_seeders", 0);
        if (seeds > 0) {
            return seeds;
        }
        int active = resp.optInt("active_peers", 0);
        if (active > 0) {
            return active;
        }
        return resp.optInt("total_peers", 0);
    }

    private static void notifyStatus(StatusCallback callback, String message) {
        if (callback != null && message != null) {
            callback.onStatus(message);
        }
    }

    private static JSONObject postTorrentsJson(
        JSONObject payload,
        int connectTimeoutMs,
        int readTimeoutMs
    ) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(TORRENTS_URL);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setDoOutput(true);
            conn.setConnectTimeout(connectTimeoutMs);
            conn.setReadTimeout(readTimeoutMs);

            byte[] bytes = payload.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
            }

            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                return null;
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
            String body = sb.toString().trim();
            if (body.isEmpty()) {
                return null;
            }
            return new JSONObject(body);
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static int findBestFileId(
        JSONArray fileStats,
        String targetFilename,
        int season,
        int episode,
        boolean isMovie
    ) {
        List<VideoFileEntry> allVideos = new ArrayList<>();
        boolean hasNonSample = false;

        for (int i = 0; i < fileStats.length(); i++) {
            JSONObject obj = fileStats.optJSONObject(i);
            if (obj == null) {
                continue;
            }
            int id = obj.optInt("id", -1);
            String path = obj.optString("path", "");
            long length = obj.optLong("length", 0L);
            if (id <= 0 || path.isEmpty() || !isVideoFile(path)) {
                continue;
            }
            String basename = extractBasename(path);
            boolean isSample = SAMPLE_WORD_PATTERN.matcher(path).find()
                || SAMPLE_WORD_PATTERN.matcher(basename).find();
            if (!isSample) {
                hasNonSample = true;
            }
            allVideos.add(new VideoFileEntry(id, path, basename, length, isSample));
        }

        if (allVideos.isEmpty()) {
            return -1;
        }

        List<VideoFileEntry> videos = new ArrayList<>();
        for (VideoFileEntry entry : allVideos) {
            if (!hasNonSample || !entry.isSample) {
                videos.add(entry);
            }
        }

        // Priority 1: Exact or normalized alphanumeric basename match
        if (targetFilename != null && !targetFilename.trim().isEmpty()) {
            String targetBase = extractBasename(targetFilename);
            if (!targetBase.isEmpty()) {
                for (VideoFileEntry entry : videos) {
                    if (entry.basename.equalsIgnoreCase(targetBase)) {
                        return entry.id;
                    }
                }
                String normalizedTarget = normalizeAlnum(targetBase);
                if (!normalizedTarget.isEmpty()) {
                    for (VideoFileEntry entry : videos) {
                        if (normalizeAlnum(entry.basename).equals(normalizedTarget)) {
                            return entry.id;
                        }
                    }
                }
            }
        }

        // Priority 2: Season + Episode matching for series
        if (!isMovie && season >= 0 && episode >= 0) {
            String sStr = String.valueOf(season);
            String eStr = String.valueOf(episode);
            String ep2 = String.format(Locale.US, "%02d", episode);

            Pattern[] episodePatterns = new Pattern[] {
                Pattern.compile("(^|[^a-z0-9])s0?" + sStr + "[ ._-]*e0?" + eStr + "(?!\\d)", Pattern.CASE_INSENSITIVE),
                Pattern.compile("(^|[^a-z0-9])" + sStr + "x0?" + eStr + "(?!\\d)", Pattern.CASE_INSENSITIVE),
                Pattern.compile("cap\\.?\\s*" + sStr + ep2 + "(?!\\d)", Pattern.CASE_INSENSITIVE),
                Pattern.compile("season\\s*0?" + sStr + ".*?(?:ep(?:isode)?|e)\\s*0?" + eStr + "(?!\\d)", Pattern.CASE_INSENSITIVE)
            };

            for (Pattern pattern : episodePatterns) {
                for (VideoFileEntry entry : videos) {
                    if (pattern.matcher(entry.path).find()) {
                        return entry.id;
                    }
                }
            }

            Set<Integer> detectedSeasons = new HashSet<>();
            for (VideoFileEntry entry : videos) {
                Matcher sm = SEASON_TAG_PATTERN.matcher(entry.path);
                while (sm.find()) {
                    try {
                        detectedSeasons.add(Integer.parseInt(sm.group(2)));
                    } catch (NumberFormatException ignored) {
                    }
                }
            }

            if (detectedSeasons.size() <= 1) {
                Pattern fallbackEp = Pattern.compile(
                    "(^|[^a-z0-9])(?:e|ep\\.?\\s*)0?" + eStr + "(?!\\d)",
                    Pattern.CASE_INSENSITIVE
                );
                for (VideoFileEntry entry : videos) {
                    if (fallbackEp.matcher(entry.path).find()) {
                        return entry.id;
                    }
                }
            }
        }

        // Priority 3: Largest video file for movies
        if (isMovie) {
            VideoFileEntry largest = videos.get(0);
            for (int i = 1; i < videos.size(); i++) {
                VideoFileEntry candidate = videos.get(i);
                if (candidate.length > largest.length) {
                    largest = candidate;
                }
            }
            return largest.id;
        }

        return -1;
    }

    private static boolean isVideoFile(String path) {
        String lower = path.toLowerCase(Locale.US);
        for (String ext : VIDEO_EXTENSIONS) {
            if (lower.endsWith(ext)) {
                return true;
            }
        }
        return false;
    }

    private static String extractBasename(String path) {
        if (path == null) {
            return "";
        }
        int slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
        String base = slash >= 0 ? path.substring(slash + 1) : path;
        return base.trim();
    }

    private static String normalizeAlnum(String value) {
        return value.toLowerCase(Locale.US).replaceAll("[^a-z0-9]", "");
    }

    private static final class VideoFileEntry {
        final int id;
        final String path;
        final String basename;
        final long length;
        final boolean isSample;

        VideoFileEntry(int id, String path, String basename, long length, boolean isSample) {
            this.id = id;
            this.path = path;
            this.basename = basename;
            this.length = length;
            this.isSample = isSample;
        }
    }

    private static boolean pollHealthy(int timeoutMs) {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            if (isEchoHealthy()) {
                return true;
            }
            if (process != null && !process.isAlive()) {
                return false;
            }
            try {
                Thread.sleep(POLL_INTERVAL_MS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
        return isEchoHealthy();
    }

    private static void startLogDrainThread(Process proc) {
        Thread drainThread = new Thread(() -> {
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(proc.getInputStream()))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    Log.d(TAG, line);
                }
            } catch (IOException ignored) {
                // Stream closed when process exits
            }
        }, "torrserver-log-drain");
        drainThread.setDaemon(true);
        drainThread.start();
    }
}
