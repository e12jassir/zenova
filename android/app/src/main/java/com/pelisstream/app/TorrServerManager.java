package com.pelisstream.app;

import android.content.Context;
import android.util.Log;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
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
    private static final int ECHO_TIMEOUT_MS = 400;
    private static final int POLL_INTERVAL_MS = 200;
    private static final int EXISTING_PROCESS_WAIT_MS = 3000;
    private static final int STARTUP_WAIT_MS = 4000;

    private static Process process;

    private TorrServerManager() {}

    public static synchronized boolean ensureRunning(Context context) {
        if (isEchoHealthy()) {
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
            return pollHealthy(EXISTING_PROCESS_WAIT_MS);
        }

        try {
            File configFile = new File(dataDir, "config.yaml");
            String configYaml = "port: 8090\npath: \"" + dataDir.getAbsolutePath() + "\"\n";
            try (FileOutputStream fos = new FileOutputStream(configFile)) {
                fos.write(configYaml.getBytes(StandardCharsets.UTF_8));
            }

            ProcessBuilder pb = new ProcessBuilder(
                bin.getAbsolutePath(),
                "-c", configFile.getAbsolutePath()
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

        return pollHealthy(STARTUP_WAIT_MS);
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
