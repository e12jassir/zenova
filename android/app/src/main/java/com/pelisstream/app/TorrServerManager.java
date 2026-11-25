package com.pelisstream.app;

import android.content.Context;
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

/**
 * Manages the embedded libtorrserver.so daemon process on 127.0.0.1:8090.
 */
public final class TorrServerManager {
    private static final String TAG = "TorrServer";
    private static final String BASE_URL = "http://127.0.0.1:8090";
    private static final String ECHO_URL = BASE_URL + "/echo";
    private static final String SETTINGS_URL = BASE_URL + "/settings";
    private static final int ECHO_TIMEOUT_MS = 400;
    private static final int POLL_INTERVAL_MS = 200;
    private static final int EXISTING_PROCESS_WAIT_MS = 3000;
    private static final int STARTUP_WAIT_MS = 5000;
    private static final String FAST_SETS_JSON =
        "{\n"
        + "    \"CacheSize\": 33554432,\n"
        + "    \"ReaderReadAHead\": 95,\n"
        + "    \"PreloadCache\": 2,\n"
        + "    \"UseDisk\": false,\n"
        + "    \"ConnectionsLimit\": 60,\n"
        + "    \"EnableIPv6\": false,\n"
        + "    \"RetrackersMode\": 1,\n"
        + "    \"DisableUTP\": false,\n"
        + "    \"ResponsiveMode\": true\n"
        + "  }";
    private static final String DEFAULT_SETTINGS_JSON =
        "{\n"
        + "  \"BitTorr\": " + FAST_SETS_JSON + "\n"
        + "}\n";
    private static final String APPLY_SETTINGS_PAYLOAD =
        "{\"action\":\"set\",\"sets\":" + FAST_SETS_JSON + "}";

    private static Process process;
    private static volatile boolean fastSettingsApplied = false;

    private TorrServerManager() {}

    public static synchronized boolean ensureRunning(Context context) {
        if (isEchoHealthy()) {
            if (!fastSettingsApplied) {
                fastSettingsApplied = applyFastSettings();
            }
            return true;
        }
        if (context == null) {
            return false;
        }

        File bin = new File(context.getApplicationInfo().nativeLibraryDir, "libtorrserver.so");
        if (!bin.exists()) {
            Log.w(TAG, "libtorrserver.so not found at " + bin.getAbsolutePath());
            return false;
        }

        File dataDir = new File(context.getFilesDir(), "torrserver");
        if (!dataDir.exists() && !dataDir.mkdirs()) {
            Log.w(TAG, "Failed to create torrserver dataDir: " + dataDir.getAbsolutePath());
        }

        if (process != null && process.isAlive()) {
            boolean ready = pollHealthy(EXISTING_PROCESS_WAIT_MS);
            if (ready && !fastSettingsApplied) {
                fastSettingsApplied = applyFastSettings();
            }
            return ready;
        }

        try {
            File staleConfigFile = new File(dataDir, "config.yaml");
            if (staleConfigFile.exists() && !staleConfigFile.delete()) {
                Log.w(TAG, "Failed to remove stale Silo config.yaml");
            }

            File settingsFile = new File(dataDir, "settings.json");
            if (!settingsFile.exists()) {
                try (FileOutputStream fos = new FileOutputStream(settingsFile)) {
                    fos.write(DEFAULT_SETTINGS_JSON.getBytes(StandardCharsets.UTF_8));
                }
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

        boolean ready = pollHealthy(STARTUP_WAIT_MS);
        if (ready && !fastSettingsApplied) {
            fastSettingsApplied = applyFastSettings();
        }
        return ready;
    }

    private static boolean applyFastSettings() {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(SETTINGS_URL);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setDoOutput(true);
            conn.setConnectTimeout(1500);
            conn.setReadTimeout(3000);
            byte[] payload = APPLY_SETTINGS_PAYLOAD.getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload);
            }
            int code = conn.getResponseCode();
            return code >= 200 && code < 300;
        } catch (IOException e) {
            Log.w(TAG, "Failed to apply fast-start TorrServer settings", e);
            return false;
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
        fastSettingsApplied = false;
        if (process != null) {
            process.destroy();
            process = null;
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
