package com.zenova.app;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "ZenovaUpdater")
public class ZenovaUpdaterPlugin extends Plugin {
    private static final String UPDATES_DIR_NAME = "updates";
    private static final String APK_FILE_NAME = "zenova-update.apk";
    private static final String PART_FILE_NAME = "zenova-update.apk.part";
    private static final int BUFFER_SIZE_BYTES = 8192;
    private static final int PROGRESS_STEP_PERCENT = 5;
    private static final long UNKNOWN_TOTAL_PROGRESS_STEP_BYTES = 512L * 1024L;
    private static final int MAX_REDIRECTS = 5;
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 30000;

    private static final ExecutorService DOWNLOAD_EXECUTOR = Executors.newSingleThreadExecutor();
    private static final AtomicBoolean DOWNLOADING = new AtomicBoolean(false);

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            Context context = getContext().getApplicationContext();
            PackageManager pm = context.getPackageManager();
            PackageInfo packageInfo = getPackageInfoCompat(pm, context.getPackageName());

            String versionName = packageInfo.versionName != null ? packageInfo.versionName : "0.0.0";
            long versionCode = getVersionCodeCompat(packageInfo);
            String primaryAbi =
                Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0
                    ? Build.SUPPORTED_ABIS[0]
                    : "universal";

            JSObject ret = new JSObject();
            ret.put("versionName", versionName);
            ret.put("versionCode", versionCode);
            ret.put("primaryAbi", primaryAbi);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to read application info", e);
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        final String rawUrl = call.getString("url");
        if (!isAllowedDownloadUrl(rawUrl)) {
            call.reject("Invalid or disallowed update download URL");
            return;
        }

        if (!DOWNLOADING.compareAndSet(false, true)) {
            call.reject("Update download already in progress");
            return;
        }

        final Context appContext = getContext().getApplicationContext();
        final String downloadUrl = rawUrl.trim();

        DOWNLOAD_EXECUTOR.execute(() -> {
            HttpURLConnection connection = null;
            File partFile = null;
            try {
                File updatesDir = new File(appContext.getCacheDir(), UPDATES_DIR_NAME);
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    throw new IOException("Could not create updates cache directory");
                }
                cleanUpdatesDirectory(updatesDir);

                partFile = new File(updatesDir, PART_FILE_NAME);
                File apkFile = new File(updatesDir, APK_FILE_NAME);

                connection = openValidatedConnection(downloadUrl);
                int statusCode = connection.getResponseCode();
                if (statusCode != HttpURLConnection.HTTP_OK) {
                    throw new IOException("Unexpected HTTP status: " + statusCode);
                }

                long totalBytes = connection.getContentLengthLong();
                emitProgress(totalBytes > 0 ? 0 : -1, 0L, totalBytes);

                long bytesDownloaded = 0L;
                int lastEmittedPercent = 0;
                long lastUnknownStepBytes = 0L;

                try (
                    InputStream input = new BufferedInputStream(
                        connection.getInputStream(),
                        BUFFER_SIZE_BYTES
                    );
                    FileOutputStream output = new FileOutputStream(partFile)
                ) {
                    byte[] buffer = new byte[BUFFER_SIZE_BYTES];
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        output.write(buffer, 0, read);
                        bytesDownloaded += read;

                        if (totalBytes > 0) {
                            int percent = (int) Math.min(100L, (bytesDownloaded * 100L) / totalBytes);
                            if (percent < 100 && percent - lastEmittedPercent >= PROGRESS_STEP_PERCENT) {
                                lastEmittedPercent = percent;
                                emitProgress(percent, bytesDownloaded, totalBytes);
                            }
                        } else if (
                            bytesDownloaded - lastUnknownStepBytes >= UNKNOWN_TOTAL_PROGRESS_STEP_BYTES
                        ) {
                            lastUnknownStepBytes = bytesDownloaded;
                            emitProgress(-1, bytesDownloaded, -1L);
                        }
                    }
                    output.flush();
                }

                if (bytesDownloaded <= 0L) {
                    throw new IOException("Downloaded APK file is empty");
                }

                if (apkFile.exists() && !apkFile.delete()) {
                    throw new IOException("Could not replace existing cached APK");
                }
                if (!partFile.renameTo(apkFile)) {
                    throw new IOException("Could not finalize downloaded APK file");
                }
                partFile = null;

                emitProgress(100, bytesDownloaded, totalBytes > 0 ? totalBytes : bytesDownloaded);

                Uri apkUri = FileProvider.getUriForFile(
                    appContext,
                    appContext.getPackageName() + ".fileprovider",
                    apkFile
                );

                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK
                );

                appContext.startActivity(installIntent);

                JSObject ret = new JSObject();
                ret.put("started", true);
                ret.put("filePath", apkFile.getAbsolutePath());
                call.resolve(ret);
            } catch (ActivityNotFoundException e) {
                cleanupQuietly(partFile);
                call.reject("Android package installer unavailable", e);
            } catch (Exception e) {
                cleanupQuietly(partFile);
                call.reject("Failed to download or launch update installer", e);
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
                DOWNLOADING.set(false);
            }
        });
    }

    private void emitProgress(int percent, long bytesDownloaded, long totalBytes) {
        JSObject payload = new JSObject();
        payload.put("percent", percent);
        payload.put("bytesDownloaded", bytesDownloaded);
        payload.put("totalBytes", totalBytes);
        notifyListeners("downloadProgress", payload);
    }

    private static HttpURLConnection openValidatedConnection(String initialUrl) throws IOException {
        String currentUrl = initialUrl;
        for (int redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
            if (!isAllowedDownloadUrl(currentUrl)) {
                throw new IOException("Redirect target is not an allowed HTTPS release URL");
            }

            HttpURLConnection conn = (HttpURLConnection) new URL(currentUrl).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent", "Zenova-Android-Updater");
            conn.setRequestProperty(
                "Accept",
                "application/vnd.android.package-archive, application/octet-stream, */*"
            );

            int code = conn.getResponseCode();
            if (
                code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307
                    || code == 308
            ) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IOException("Redirect response missing Location header");
                }
                try {
                    currentUrl = new URI(currentUrl).resolve(location.trim()).toString();
                } catch (Exception e) {
                    throw new IOException("Invalid redirect URI", e);
                }
                continue;
            }

            return conn;
        }
        throw new IOException("Too many HTTP redirects while downloading update");
    }

    private static boolean isAllowedDownloadUrl(String rawUrl) {
        if (rawUrl == null) {
            return false;
        }
        String trimmed = rawUrl.trim();
        if (!trimmed.startsWith("https://")) {
            return false;
        }
        try {
            URI uri = new URI(trimmed);
            if (!"https".equalsIgnoreCase(uri.getScheme())) {
                return false;
            }
            String host = uri.getHost();
            if (host == null) {
                return false;
            }
            String lowerHost = host.toLowerCase(Locale.US);
            String path = uri.getPath() != null ? uri.getPath() : "";
            if ("github.com".equals(lowerHost)) {
                return path.startsWith("/e12jassir/zenova/");
            }
            return "objects.githubusercontent.com".equals(lowerHost)
                || "release-assets.githubusercontent.com".equals(lowerHost);
        } catch (Exception e) {
            return false;
        }
    }

    private static void cleanUpdatesDirectory(File updatesDir) {
        File[] files = updatesDir.listFiles();
        if (files == null) {
            return;
        }
        for (File file : files) {
            if (!file.isFile()) {
                continue;
            }
            String name = file.getName().toLowerCase(Locale.US);
            if (name.endsWith(".apk") || name.endsWith(".part")) {
                cleanupQuietly(file);
            }
        }
    }

    private static void cleanupQuietly(File file) {
        if (file != null && file.exists()) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
    }

    private static PackageInfo getPackageInfoCompat(PackageManager pm, String packageName)
        throws PackageManager.NameNotFoundException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0));
        }
        return getLegacyPackageInfo(pm, packageName);
    }

    @SuppressWarnings("deprecation")
    private static PackageInfo getLegacyPackageInfo(PackageManager pm, String packageName)
        throws PackageManager.NameNotFoundException {
        return pm.getPackageInfo(packageName, 0);
    }

    private static long getVersionCodeCompat(PackageInfo packageInfo) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return packageInfo.getLongVersionCode();
        }
        return getLegacyVersionCode(packageInfo);
    }

    @SuppressWarnings("deprecation")
    private static long getLegacyVersionCode(PackageInfo packageInfo) {
        return packageInfo.versionCode;
    }
}
