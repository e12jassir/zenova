package com.zenova.app;

import android.util.Log;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Resolves direct HTTPS HLS (.m3u8) streams on-device so signed CDN tokens match
 * the phone/TV residential IP with zero proxy hops, zero ads, and full ISP bandwidth.
 */
public final class DirectHlsResolver {
    private static final String TAG = "DirectHlsResolver";
    public static final String CHROME_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        + "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    private static final int CONNECT_TIMEOUT_MS = 2800;
    private static final int READ_TIMEOUT_MS = 3200;
    private static final long CACHE_TTL_MS = 10L * 60L * 1000L;
    private static final int MAX_CACHE_ENTRIES = 64;
    private static final int MAX_EXTRACTIONS = 3;

    private static final Pattern PACKED_PATTERN = Pattern.compile(
        "eval\\(function\\(p,a,c,k,e,[dr]\\)\\{[\\s\\S]*?return p\\}\\('((?:\\\\.|[^'\\\\])*)',(\\d+),(\\d+),'((?:\\\\.|[^'\\\\])*)'\\.split\\('\\|'\\)"
    );
    private static final Pattern M3U8_PATTERN = Pattern.compile(
        "https?://[^\"'\\\\\\s]+\\.m3u8[^\"'\\\\\\s]*",
        Pattern.CASE_INSENSITIVE
    );

    private static final ExecutorService EXTRACT_POOL = Executors.newFixedThreadPool(3);

    private static final class CacheEntry {
        final long createdAtMs;
        final JSONArray streams;

        CacheEntry(long createdAtMs, JSONArray streams) {
            this.createdAtMs = createdAtMs;
            this.streams = streams;
        }
    }

    private static final LinkedHashMap<String, CacheEntry> CACHE =
        new LinkedHashMap<String, CacheEntry>(MAX_CACHE_ENTRIES, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, CacheEntry> eldest) {
                return size() > MAX_CACHE_ENTRIES;
            }
        };

    private DirectHlsResolver() {}

    public static JSONArray resolve(
        String imdbId,
        String type,
        int season,
        int episode,
        String preferredAudio
    ) {
        if (imdbId == null || imdbId.trim().isEmpty()) {
            return new JSONArray();
        }
        String cleanId = imdbId.trim();
        boolean isSeries = "series".equalsIgnoreCase(type);
        int safeSeason = isSeries && season > 0 ? season : 1;
        int safeEpisode = isSeries && episode > 0 ? episode : 1;
        String audioPref = preferredAudio != null ? preferredAudio.trim().toLowerCase(Locale.US) : "latino";

        String cacheKey = (isSeries ? "s:" + cleanId + ":" + safeSeason + ":" + safeEpisode : "m:" + cleanId)
            + ":" + audioPref;
        synchronized (CACHE) {
            CacheEntry cached = CACHE.get(cacheKey);
            if (cached != null && (System.currentTimeMillis() - cached.createdAtMs) < CACHE_TTL_MS) {
                try {
                    return new JSONArray(cached.streams.toString());
                } catch (Exception ignored) {
                    return cached.streams;
                }
            }
        }

        JSONArray resolved = resolveFromPlayLatin(cleanId, isSeries, safeSeason, safeEpisode, audioPref);
        synchronized (CACHE) {
            CACHE.put(cacheKey, new CacheEntry(System.currentTimeMillis(), resolved));
        }
        try {
            return new JSONArray(resolved.toString());
        } catch (Exception ignored) {
            return resolved;
        }
    }

    private static JSONArray resolveFromPlayLatin(
        String imdbId,
        boolean isSeries,
        int season,
        int episode,
        String audioPref
    ) {
        JSONArray results = new JSONArray();
        try {
            String encodedId = URLEncoder.encode(imdbId, "UTF-8");
            String pageUrl = isSeries
                ? "https://playlatinsrc.co/custom/serial/" + encodedId + "/" + season + "/" + episode
                : "https://playlatinsrc.co/custom/movie/" + encodedId;

            HttpResult pageRes = httpGet(pageUrl, "https://zenovaplus.vercel.app/", null);
            if (pageRes == null || pageRes.status < 200 || pageRes.status >= 300 || pageRes.body == null) {
                return results;
            }

            String token = extractHtmlAttr(pageRes.body, "data-resolve-token");
            if (token.isEmpty()) {
                return results;
            }

            String dataType = extractHtmlAttr(pageRes.body, "data-type");
            if (dataType.isEmpty()) dataType = isSeries ? "tv" : "movie";
            String dataId = extractHtmlAttr(pageRes.body, "data-id");
            if (dataId.isEmpty()) dataId = imdbId;
            String dataSeason = extractHtmlAttr(pageRes.body, "data-season");
            String dataEpisode = extractHtmlAttr(pageRes.body, "data-episode");
            String dataMode = extractHtmlAttr(pageRes.body, "data-mode");
            if (dataMode.isEmpty()) dataMode = "custom";

            JSONObject body = new JSONObject();
            body.put("type", dataType);
            body.put("id", dataId);
            body.put("season", isSeries ? (!dataSeason.isEmpty() ? dataSeason : String.valueOf(season)) : JSONObject.NULL);
            body.put("episode", isSeries ? (!dataEpisode.isEmpty() ? dataEpisode : String.valueOf(episode)) : JSONObject.NULL);
            body.put("mode", dataMode);
            body.put("token", token);

            HttpResult apiRes = httpPostJson(
                "https://playlatinsrc.co/api/resolve",
                body.toString(),
                pageUrl,
                "https://playlatinsrc.co",
                pageRes.cookieHeader
            );
            if (apiRes == null || apiRes.status < 200 || apiRes.status >= 300 || apiRes.body == null) {
                return results;
            }

            JSONObject json = new JSONObject(apiRes.body);
            if (!json.optBoolean("ok", false)) {
                return results;
            }
            JSONArray rawSources = json.optJSONArray("sources");
            if (rawSources == null || rawSources.length() == 0) {
                return results;
            }

            List<EmbedCandidate> candidates = new ArrayList<>();
            for (int i = 0; i < rawSources.length(); i++) {
                JSONObject s = rawSources.optJSONObject(i);
                if (s == null) continue;
                String url = s.optString("url", "").trim();
                String name = s.optString("name", "").trim();
                String version = s.optString("version", "").trim().toLowerCase(Locale.US);
                if (url.isEmpty() || url.toLowerCase(Locale.US).contains("unlimplay.com")) {
                    continue;
                }
                String lowerUrl = url.toLowerCase(Locale.US);
                boolean isDropload = lowerUrl.contains("dr0pstream.com") || lowerUrl.contains("dropload");
                boolean isSupervideo = lowerUrl.contains("superplayer.ws") || lowerUrl.contains("supervideo");
                if (!isDropload && !isSupervideo) {
                    continue;
                }
                if (version.isEmpty()) {
                    version = "latino";
                }
                int priority = computePriority(version, isDropload, audioPref);
                String referer = isDropload ? "https://dr0pstream.com/" : "https://superplayer.ws/";
                String providerLabel = isDropload ? "Directo HD" : "Directo HD Alt";
                candidates.add(new EmbedCandidate(url, name, providerLabel, version, referer, priority));
            }

            if (candidates.isEmpty()) {
                return results;
            }

            candidates.sort((a, b) -> Integer.compare(b.priority, a.priority));
            List<EmbedCandidate> top = candidates.subList(0, Math.min(MAX_EXTRACTIONS, candidates.size()));

            List<Future<JSONObject>> futures = new ArrayList<>();
            for (int i = 0; i < top.size(); i++) {
                final EmbedCandidate cand = top.get(i);
                final int idx = i;
                Callable<JSONObject> task = () -> extractHlsFromEmbed(cand, idx);
                futures.add(EXTRACT_POOL.submit(task));
            }

            for (Future<JSONObject> f : futures) {
                try {
                    JSONObject stream = f.get(3600L, TimeUnit.MILLISECONDS);
                    if (stream != null) {
                        results.put(stream);
                    }
                } catch (Exception ignored) {
                }
            }
        } catch (Exception e) {
            Log.d(TAG, "Direct HLS resolution skipped: " + e.getMessage());
        }
        return results;
    }

    private static int computePriority(String version, boolean isDropload, String audioPref) {
        int score = isDropload ? 50 : 20;
        if ("original".equals(audioPref)) {
            if ("subtitulado".equals(version) || "sub".equals(version)) score += 200;
            else if ("latino".equals(version)) score += 80;
            else score += 60;
        } else if ("castellano".equals(audioPref)) {
            if ("castellano".equals(version)) score += 200;
            else if ("latino".equals(version)) score += 130;
            else score += 60;
        } else {
            if ("latino".equals(version)) score += 200;
            else if ("castellano".equals(version)) score += 110;
            else score += 70;
        }
        return score;
    }

    private static JSONObject extractHlsFromEmbed(EmbedCandidate cand, int idx) {
        try {
            HttpResult res = httpGet(cand.url, "https://playlatinsrc.co/", null);
            if (res == null || res.status < 200 || res.status >= 300 || res.body == null) {
                return null;
            }
            String html = res.body;
            String m3u8 = findM3u8Url(html);
            if (m3u8 == null) {
                String unpacked = unpackDeanEdwards(html);
                if (!unpacked.isEmpty()) {
                    m3u8 = findM3u8Url(unpacked);
                }
            }
            if (m3u8 == null || !m3u8.startsWith("http")) {
                return null;
            }

            JSONObject headers = new JSONObject();
            headers.put("Referer", cand.referer);
            headers.put("User-Agent", CHROME_UA);

            JSONObject obj = new JSONObject();
            obj.put("id", "direct-hls-" + cand.version + "-" + idx);
            obj.put("providerName", cand.providerLabel);
            obj.put("url", m3u8);
            obj.put("kind", "hls");
            obj.put("quality", "1080p");
            obj.put("language", cand.version);
            obj.put("headers", headers);
            return obj;
        } catch (Exception e) {
            return null;
        }
    }

    private static String findM3u8Url(String text) {
        if (text == null || text.isEmpty()) return null;
        Matcher m = M3U8_PATTERN.matcher(text);
        if (m.find()) {
            return m.group(0).replace("\\/", "/");
        }
        return null;
    }

    private static String unpackDeanEdwards(String html) {
        Matcher m = PACKED_PATTERN.matcher(html);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            try {
                String p = m.group(1)
                    .replace("\\'", "'")
                    .replace("\\\\", "\\");
                int radix = Integer.parseInt(m.group(2));
                int count = Integer.parseInt(m.group(3));
                String[] dict = m.group(4).split("\\|", -1);

                StringBuilder replaced = new StringBuilder(p.length() + 128);
                int len = p.length();
                int i = 0;
                while (i < len) {
                    char ch = p.charAt(i);
                    if (isWordChar(ch)) {
                        int start = i;
                        while (i < len && isWordChar(p.charAt(i))) {
                            i++;
                        }
                        String token = p.substring(start, i);
                        int dictIdx = decodeBase(token, radix);
                        if (dictIdx >= 0 && dictIdx < count && dictIdx < dict.length && !dict[dictIdx].isEmpty()) {
                            replaced.append(dict[dictIdx]);
                        } else {
                            replaced.append(token);
                        }
                    } else {
                        replaced.append(ch);
                        i++;
                    }
                }
                out.append(replaced).append('\n');
            } catch (Exception ignored) {
            }
        }
        return out.toString();
    }

    private static boolean isWordChar(char c) {
        return (c >= '0' && c <= '9')
            || (c >= 'a' && c <= 'z')
            || (c >= 'A' && c <= 'Z')
            || c == '_';
    }

    private static int decodeBase(String token, int radix) {
        if (token.isEmpty() || radix < 2 || radix > 62) return -1;
        int val = 0;
        for (int i = 0; i < token.length(); i++) {
            char c = token.charAt(i);
            int digit;
            if (c >= '0' && c <= '9') {
                digit = c - '0';
            } else if (c >= 'a' && c <= 'z') {
                digit = c - 'a' + 10;
            } else if (c >= 'A' && c <= 'Z') {
                digit = c - 'A' + 36;
            } else {
                return -1;
            }
            if (digit >= radix) return -1;
            val = val * radix + digit;
            if (val > 200000) return -1;
        }
        return val;
    }

    private static String extractHtmlAttr(String html, String attr) {
        Pattern p = Pattern.compile(Pattern.quote(attr) + "=[\"']([^\"']+)[\"']", Pattern.CASE_INSENSITIVE);
        Matcher m = p.matcher(html);
        return m.find() ? m.group(1) : "";
    }

    private static HttpResult httpGet(String urlStr, String referer, String cookie) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setRequestMethod("GET");
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("User-Agent", CHROME_UA);
            conn.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
            if (referer != null && !referer.isEmpty()) {
                conn.setRequestProperty("Referer", referer);
            }
            if (cookie != null && !cookie.isEmpty()) {
                conn.setRequestProperty("Cookie", cookie);
            }
            int status = conn.getResponseCode();
            String cookies = extractCookies(conn);
            String body = readStream(status >= 200 && status < 400 ? conn.getInputStream() : conn.getErrorStream());
            return new HttpResult(status, body, cookies);
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static HttpResult httpPostJson(
        String urlStr,
        String jsonBody,
        String referer,
        String origin,
        String cookie
    ) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("User-Agent", CHROME_UA);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("Accept", "application/json");
            if (referer != null && !referer.isEmpty()) {
                conn.setRequestProperty("Referer", referer);
            }
            if (origin != null && !origin.isEmpty()) {
                conn.setRequestProperty("Origin", origin);
            }
            if (cookie != null && !cookie.isEmpty()) {
                conn.setRequestProperty("Cookie", cookie);
            }
            byte[] payload = jsonBody.getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(payload);
            }
            int status = conn.getResponseCode();
            String body = readStream(status >= 200 && status < 400 ? conn.getInputStream() : conn.getErrorStream());
            return new HttpResult(status, body, null);
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String extractCookies(HttpURLConnection conn) {
        Map<String, List<String>> headers = conn.getHeaderFields();
        if (headers == null) return "";
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
            if (entry.getKey() != null && "set-cookie".equalsIgnoreCase(entry.getKey()) && entry.getValue() != null) {
                for (String raw : entry.getValue()) {
                    if (raw == null) continue;
                    String pair = raw.split(";", 2)[0].trim();
                    if (!pair.isEmpty()) {
                        if (sb.length() > 0) sb.append("; ");
                        sb.append(pair);
                    }
                }
            }
        }
        return sb.toString();
    }

    private static String readStream(InputStream stream) {
        if (stream == null) return null;
        try (BufferedReader br = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line).append('\n');
                if (sb.length() > 512_000) break;
            }
            return sb.toString();
        } catch (Exception e) {
            return null;
        }
    }

    private static final class HttpResult {
        final int status;
        final String body;
        final String cookieHeader;

        HttpResult(int status, String body, String cookieHeader) {
            this.status = status;
            this.body = body;
            this.cookieHeader = cookieHeader;
        }
    }

    private static final class EmbedCandidate {
        final String url;
        final String name;
        final String providerLabel;
        final String version;
        final String referer;
        final int priority;

        EmbedCandidate(
            String url,
            String name,
            String providerLabel,
            String version,
            String referer,
            int priority
        ) {
            this.url = url;
            this.name = name;
            this.providerLabel = providerLabel;
            this.version = version;
            this.referer = referer;
            this.priority = priority;
        }
    }
}
