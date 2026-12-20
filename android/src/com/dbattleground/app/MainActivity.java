// The Android app: the web game itself (the same build as the site, dist/) in a full-screen WebView. The game's
// files are inside the APK (assets/game/) and served to the WebView from https://appassets.androidplatform.net/
// (a private, secure origin no website can have, so modules, workers, fetch and localStorage all work as on the
// site); nothing is loaded from the web but online play (the multiplayer server) and links opened in the browser.
// Built by tools/build-android.mjs (no Gradle, no libraries: the platform's own classes only).
package com.dbattleground.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final String ORIGIN = "https://" + HOST;
    static final int CAMERA_ASK = 7;
    WebView web;
    PermissionRequest pendingCamera;

    static final Map<String, String> TYPES = new HashMap<>();
    static {
        String[][] t = {
            {"html", "text/html"}, {"js", "text/javascript"}, {"mjs", "text/javascript"}, {"css", "text/css"},
            {"json", "application/json"}, {"wasm", "application/wasm"}, {"glb", "model/gltf-binary"},
            {"gltf", "model/gltf+json"}, {"bin", "application/octet-stream"}, {"ktx2", "image/ktx2"},
            {"png", "image/png"}, {"jpg", "image/jpeg"}, {"jpeg", "image/jpeg"}, {"webp", "image/webp"},
            {"svg", "image/svg+xml"}, {"ico", "image/x-icon"}, {"mp3", "audio/mpeg"}, {"ogg", "audio/ogg"},
            {"wav", "audio/wav"}, {"woff2", "font/woff2"}, {"woff", "font/woff"}, {"ttf", "font/ttf"},
            {"webmanifest", "application/manifest+json"}, {"txt", "text/plain"},
        };
        for (String[] p : t) TYPES.put(p[0], p[1]);
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); // (no dimming mid-match)
        if (Build.VERSION.SDK_INT >= 28) w.getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // (settings, layouts, the character: localStorage)
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setOffscreenPreRaster(true);
        // (The game knows it's in the app: no "Get the app" buttons, and invite links point at the website.)
        s.setUserAgentString(s.getUserAgentString() + " DBattleGroundApp/" + versionName());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOST.equals(u.getHost())) return null; // (the multiplayer server and the like: as usual)
                return asset(u.getPath());
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) return false; // (the game's own pages)
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {} // (links out: the browser)
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            // The camera, for Scan QR (joining a friend's room): asked of the player the first time.
            @Override
            public void onPermissionRequest(PermissionRequest req) {
                for (String r : req.getResources()) {
                    if (!PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) continue;
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        req.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    } else {
                        pendingCamera = req;
                        requestPermissions(new String[] {Manifest.permission.CAMERA}, CAMERA_ASK);
                    }
                    return;
                }
                req.deny();
            }
        });
        setContentView(web);
        immersive();
        if (saved != null) web.restoreState(saved);
        else web.loadUrl(ORIGIN + "/index.html");
    }

    // A file of the game (assets/game/...), or 404.
    WebResourceResponse asset(String path) {
        if (path == null || path.isEmpty() || path.equals("/")) path = "/index.html";
        if (path.contains("..")) return notFound();
        String name = "game" + path;
        int dot = path.lastIndexOf('.');
        String type = TYPES.get(dot >= 0 ? path.substring(dot + 1).toLowerCase() : "");
        if (type == null) type = "application/octet-stream";
        try {
            InputStream in;
            long len = -1;
            try { // (stored uncompressed: its length is known, and it's read straight from the APK)
                AssetFileDescriptor fd = getAssets().openFd(name);
                len = fd.getLength();
                in = fd.createInputStream();
            } catch (IOException compressed) {
                in = getAssets().open(name, android.content.res.AssetManager.ACCESS_STREAMING);
            }
            Map<String, String> h = new HashMap<>();
            h.put("Access-Control-Allow-Origin", ORIGIN);
            h.put("Cache-Control", "no-cache");
            if (len >= 0) h.put("Content-Length", String.valueOf(len));
            String enc = type.startsWith("text/") || type.endsWith("json") || type.endsWith("javascript") ? "utf-8" : null;
            return new WebResourceResponse(type, enc, 200, "OK", h, in);
        } catch (IOException e) {
            return notFound();
        }
    }
    WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new java.io.ByteArrayInputStream(new byte[0]));
    }

    String versionName() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "0"; }
    }

    // Full screen: the status and navigation bars hidden (a swipe from the edge shows them for a moment).
    void immersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) immersive();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (code != CAMERA_ASK || pendingCamera == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) pendingCamera.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        else pendingCamera.deny();
        pendingCamera = null;
    }

    // Back: the game's own Esc (pause, or close what's open), as a keyboard's Esc does on the site.
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',keyCode:27,bubbles:true}));"
            + "document.dispatchEvent(new KeyboardEvent('keyup',{key:'Escape',code:'Escape',keyCode:27,bubbles:true}));", null);
    }

    @Override
    protected void onPause() { super.onPause(); web.onPause(); }
    @Override
    protected void onResume() { super.onResume(); web.onResume(); immersive(); }
    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override
    protected void onDestroy() { if (web != null) web.destroy(); super.onDestroy(); }
}
