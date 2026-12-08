package com.zenova.app;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.app.UiModeManager;
import android.content.Context;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.OvershootInterpolator;
import android.view.animation.PathInterpolator;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private boolean isTelevision = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ZenovaNativePlayerPlugin.class);
        registerPlugin(ZenovaUpdaterPlugin.class);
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

        // Warm up TorrServer shortly after Activity reaches TOP foreground so Android/Waydroid
        // restricted networking rules have already granted DNS & socket access to our UID.
        getWindow().getDecorView().postDelayed(() -> {
            if (isDestroyed() || isFinishing()) return;
            new Thread(
                () -> TorrServerManager.ensureRunning(getApplicationContext()),
                "torrserver-warmup"
            ).start();
        }, 650L);

        showNativeBootAnimation();
    }

    private void showNativeBootAnimation() {
        ViewGroup content = findViewById(android.R.id.content);
        if (content == null) return;

        final float density = getResources().getDisplayMetrics().density;
        final PathInterpolator easeOut = new PathInterpolator(0.22f, 1f, 0.36f, 1f);
        final PathInterpolator shockEase = new PathInterpolator(0.16f, 1f, 0.3f, 1f);

        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(0xFF070606);
        overlay.setClickable(true);
        overlay.setFocusable(true);
        overlay.setElevation(100f * density);

        // Layer 1: Stadia-inspired luminous crimson-to-amber radial wave (hardware accelerated)
        View glow = new View(this);
        int glowPx = Math.round(340f * density);
        GradientDrawable glowBg = new GradientDrawable();
        glowBg.setShape(GradientDrawable.OVAL);
        glowBg.setGradientType(GradientDrawable.RADIAL_GRADIENT);
        glowBg.setGradientRadius(glowPx * 0.5f);
        glowBg.setColors(new int[] { 0x85F0A640, 0x55E11D48, 0x00070606 });
        glow.setBackground(glowBg);
        glow.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        glow.setAlpha(0f);
        glow.setScaleX(0.38f);
        glow.setScaleY(0.38f);
        FrameLayout.LayoutParams glowLp = new FrameLayout.LayoutParams(glowPx, glowPx, Gravity.CENTER);
        overlay.addView(glow, glowLp);

        // Layer 2: Expanding shockwave ring
        View ring = new View(this);
        int ringPx = Math.round(112f * density);
        GradientDrawable ringBg = new GradientDrawable();
        ringBg.setShape(GradientDrawable.OVAL);
        ringBg.setColor(Color.TRANSPARENT);
        ringBg.setStroke(Math.max(2, Math.round(1.75f * density)), 0x88F0A640);
        ring.setBackground(ringBg);
        ring.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        ring.setAlpha(0.75f);
        ring.setScaleX(0.72f);
        ring.setScaleY(0.72f);
        FrameLayout.LayoutParams ringLp = new FrameLayout.LayoutParams(ringPx, ringPx, Gravity.CENTER);
        overlay.addView(ring, ringLp);

        // Layer 3: Centered Zenova Z emblem + tracked ZENOVA wordmark
        LinearLayout stack = new LinearLayout(this);
        stack.setOrientation(LinearLayout.VERTICAL);
        stack.setGravity(Gravity.CENTER_HORIZONTAL);
        FrameLayout.LayoutParams stackLp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER
        );

        ImageView emblem = new ImageView(this);
        emblem.setImageResource(R.drawable.ic_zenova_splash_icon);
        emblem.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        emblem.setScaleX(0.84f);
        emblem.setScaleY(0.84f);
        emblem.setAlpha(0.92f);
        int emblemPx = Math.round(204f * density);
        stack.addView(emblem, new LinearLayout.LayoutParams(emblemPx, emblemPx));

        TextView wordmark = new TextView(this);
        wordmark.setText("ZENOVA");
        wordmark.setTextColor(0xFFF5EDE2);
        wordmark.setTextSize(TypedValue.COMPLEX_UNIT_SP, 21f);
        wordmark.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        wordmark.setLetterSpacing(0.32f);
        wordmark.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        wordmark.setAlpha(0f);
        wordmark.setTranslationY(14f * density);
        wordmark.setScaleX(0.95f);
        wordmark.setScaleY(0.95f);
        LinearLayout.LayoutParams wordLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        wordLp.topMargin = Math.round(-26f * density);
        stack.addView(wordmark, wordLp);

        overlay.addView(stack, stackLp);
        content.addView(
            overlay,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );

        final boolean[] dismissed = { false };
        final Runnable dismiss = () -> {
            if (dismissed[0]) return;
            dismissed[0] = true;
            overlay.animate().cancel();
            overlay.animate()
                .alpha(0f)
                .scaleX(1.045f)
                .scaleY(1.045f)
                .setDuration(220L)
                .setInterpolator(easeOut)
                .setListener(new AnimatorListenerAdapter() {
                    @Override
                    public void onAnimationEnd(Animator animation) {
                        ViewGroup parent = (ViewGroup) overlay.getParent();
                        if (parent != null) parent.removeView(overlay);
                    }
                })
                .start();
        };

        overlay.setOnClickListener(v -> dismiss.run());

        // Start native RenderThread 120Hz animations immediately
        glow.animate()
            .alpha(0.95f)
            .scaleX(1.26f)
            .scaleY(1.26f)
            .setDuration(520L)
            .setInterpolator(easeOut)
            .start();

        ring.animate()
            .alpha(0f)
            .scaleX(2.65f)
            .scaleY(2.65f)
            .setStartDelay(50L)
            .setDuration(560L)
            .setInterpolator(shockEase)
            .start();

        emblem.animate()
            .alpha(1f)
            .scaleX(1f)
            .scaleY(1f)
            .setDuration(420L)
            .setInterpolator(new OvershootInterpolator(1.25f))
            .start();

        wordmark.animate()
            .alpha(1f)
            .translationY(0f)
            .scaleX(1f)
            .scaleY(1f)
            .setStartDelay(130L)
            .setDuration(340L)
            .setInterpolator(easeOut)
            .start();

        overlay.postDelayed(dismiss, 780L);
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
