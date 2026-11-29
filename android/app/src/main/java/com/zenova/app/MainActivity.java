package com.zenova.app;

import android.app.UiModeManager;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.KeyEvent;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private boolean isTelevision = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ZenovaNativePlayerPlugin.class);
        super.onCreate(savedInstanceState);

        UiModeManager uiModeManager = (UiModeManager) getSystemService(Context.UI_MODE_SERVICE);
        this.isTelevision = uiModeManager != null
            && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;

        getWindow().setStatusBarColor(0xFF090807);
        getWindow().setNavigationBarColor(0xFF090807);
        WindowInsetsControllerCompat insetsController = WindowCompat.getInsetsController(
            getWindow(),
            getWindow().getDecorView()
        );
        if (insetsController != null) {
            insetsController.setAppearanceLightStatusBars(false);
            insetsController.setAppearanceLightNavigationBars(false);
        }

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);

            if (this.isTelevision) {
                settings.setUseWideViewPort(true);
                settings.setLoadWithOverviewMode(true);
                String ua = settings.getUserAgentString();
                if (ua != null && !ua.contains("ZenovaTV/1.0")) {
                    settings.setUserAgentString(ua + " ZenovaTV/1.0");
                }
                webView.setFocusable(true);
                webView.setFocusableInTouchMode(true);
                webView.requestFocus();
            }
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (bridge != null && bridge.getWebView() != null) {
                    bridge.getWebView().evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('zenova:android-back'));",
                        null
                    );
                }
            }
        });

        new Thread(
            () -> TorrServerManager.ensureRunning(getApplicationContext()),
            "torrserver-warmup"
        ).start();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (this.isTelevision && this.bridge != null && this.bridge.getWebView() != null) {
            int keyCode = event.getKeyCode();
            String dir = null;
            if (keyCode == KeyEvent.KEYCODE_DPAD_UP) dir = "up";
            else if (keyCode == KeyEvent.KEYCODE_DPAD_DOWN) dir = "down";
            else if (keyCode == KeyEvent.KEYCODE_DPAD_LEFT) dir = "left";
            else if (keyCode == KeyEvent.KEYCODE_DPAD_RIGHT) dir = "right";

            if (dir != null) {
                if (event.getAction() == KeyEvent.ACTION_DOWN) {
                    final String js =
                        "window.__zenovaTvKey && window.__zenovaTvKey('"
                            + dir
                            + "',"
                            + event.getRepeatCount()
                            + ");";
                    this.bridge.getWebView().evaluateJavascript(js, null);
                }
                return true;
            }

            if (keyCode == KeyEvent.KEYCODE_MENU && event.getAction() == KeyEvent.ACTION_DOWN) {
                this.bridge.getWebView().evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('zenova:toggle-guide'));",
                    null
                );
                return true;
            }

            if (keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER) {
                WebView webView = this.bridge.getWebView();
                if (!webView.hasFocus()) {
                    webView.requestFocus();
                }
            }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onDestroy() {
        TorrServerManager.stop();
        super.onDestroy();
    }
}
