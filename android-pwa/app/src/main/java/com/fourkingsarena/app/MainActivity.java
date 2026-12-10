package com.fourkingsarena.app;

import android.os.Build;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

/**
 * Four Kings Arena — native shell.
 *
 * The web game is the single source of truth; this activity only removes the
 * browser furniture so the arena gets the whole screen:
 *
 *  · edge-to-edge drawing (the CSS already uses env(safe-area-inset-*), so the
 *    board never sits under the status or navigation bar)
 *  · no zoom / no overscroll / no text selection in the web view
 *  · a dark status-bar icon set that matches the arena background
 *  · the hardware BACK button is handled by the web app first (the page pushes
 *    history entries for every overlay and screen change); Capacitor only
 *    finishes the activity when the web history is exhausted.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            WebSettings settings = webView.getSettings();
            settings.setBuiltInZoomControls(false);
            settings.setDisplayZoomControls(false);
            settings.setSupportZoom(false);
            settings.setTextZoom(100);
            settings.setDomStorageEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            webView.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
            webView.setHapticFeedbackEnabled(true);
            webView.setLongClickable(false);
            webView.setHapticFeedbackEnabled(false);
        }

        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        controller.hide(WindowInsetsCompat.Type.navigationBars());
    }

    @Override
    public void onBackPressed() {
        // Let the web app consume BACK first (close a sheet/overlay, leave a
        // screen). Only pop the activity when the web history is at its root.
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            if (webView.canGoBack()) {
                webView.goBack();
                return;
            }
        }
        super.onBackPressed();
    }

    private void hideBarsImmersively() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            controller.hide(WindowInsetsCompat.Type.navigationBars());
        }
    }
}
