package com.neonveins.nativetest;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;

/** Start screen of the test app: the built-in self-test, or the game in normal or Cardboard mode, and the log of the last run. */
public class LauncherActivity extends Activity {
    static final String EXTRA_RELAUNCH = "relaunch";
    private final Handler ui = new Handler(Looper.getMainLooper());
    private LinearLayout normal, cardboard;
    private TextView log;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.rgb(5, 3, 12));
        root.setPadding(dp(20), dp(12), dp(20), dp(12));

        TextView title = text("NEON VEINS · NATIVE TEST", 26, 0xffffd23d, true);
        root.addView(title);
        TextView sub = text("Babylon Native, no WebView · version " + BuildInfo.VERSION_NAME + "\nA test app: it is separate from the normal Neon Veins app and does not share its saves.", 12, 0xff8a84b3, false);
        sub.setPadding(0, dp(6), 0, dp(16));
        root.addView(sub);

        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER);
        boolean game = !asset("boot/game.txt").isEmpty();
        String state = game ? "\nExperimental" : "\nNot in this build";
        row.addView(card("SELF TEST", "Rendering, touch, controller,\nstorage, network", 0xff3dffa8, v -> launch("selftest")), size());
        row.addView(normal = card("GAME · NORMAL", "Touch controls" + state, 0xff19f0ff, v -> { if (game) { Host.setMode(this, "normal"); launch("game"); } }), size());
        row.addView(cardboard = card("GAME · CARDBOARD", "Not working yet: the picture is wrong" + state, 0xffff2bd6, v -> { if (game) { Host.setMode(this, "cardboard"); launch("game"); } }), size());
        root.addView(row);

        log = text("REPORT OF THE LAST RUN · SPEED, MEMORY, ERRORS", 13, 0xffffd23d, true);
        log.setPadding(dp(12), dp(18), dp(12), dp(8));
        log.setOnClickListener(v -> report());
        root.addView(log);
        TextView licences = text("Open-source licences", 11, 0xff8a84b3, false);
        licences.setPadding(dp(12), dp(4), dp(12), dp(4));
        licences.setOnClickListener(v -> new AlertDialog.Builder(this).setTitle("Open-source licences").setMessage(asset("licenses.txt")).setPositiveButton("Close", null).show());
        root.addView(licences);
        if (android.os.Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        setContentView(root);
        relaunch(getIntent());
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); relaunch(i); }

    /** The game asked for a reload: its old process is ending, start a new one. */
    private void relaunch(Intent i) {
        String boot = i.getStringExtra(EXTRA_RELAUNCH);
        if (boot == null) return;
        i.removeExtra(EXTRA_RELAUNCH);
        ui.postDelayed(() -> launch(boot), 1800);
    }

    @SuppressWarnings("deprecation")
    @Override protected void onResume() {
        super.onResume();
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        boolean vr = "cardboard".equals(Host.mode(this)); // may have been switched in the game
        normal.setAlpha(vr ? .6f : 1);
        cardboard.setAlpha(vr ? 1 : .6f);
        log.setVisibility(new File(getFilesDir(), "log.txt").exists() ? View.VISIBLE : View.INVISIBLE);
    }

    private void launch(String boot) { startActivity(new Intent(this, GameActivity.class).putExtra(GameActivity.EXTRA_BOOT, boot)); }

    /** What the log says about speed and memory, to read, copy or share. SHARE adds the whole log. */
    private void report() {
        String all = LogStore.read(LogStore.current(this)), report = LogStore.report(all);
        AlertDialog d = new AlertDialog.Builder(this).setTitle("Report of the last run").setMessage(report.isEmpty() ? "Nothing measured yet." : tail(report, 40_000))
                .setNeutralButton("Copy", (x, w) -> ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Neon Veins", tail(report, 100_000))))
                .setPositiveButton("Share with the log", (x, w) -> Host.share(this, "neon-veins-native-report.txt", tail(report, 40_000) + "\n==== the whole log ====\n" + tail(all, 60_000)))
                .setNegativeButton("Close", null).show();
        TextView text = d.findViewById(android.R.id.message);
        if (text != null) { text.setTextSize(11); text.setTypeface(Typeface.MONOSPACE); text.setTextIsSelectable(true); }
    }

    private static String tail(String s, int most) { return s.length() > most ? s.substring(s.length() - most) : s; } // Android refuses to pass on much more than 100,000 characters

    private String asset(String name) {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
            return out.toString("UTF-8");
        } catch (Exception e) { return ""; }
    }

    private LinearLayout.LayoutParams size() {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1);
        p.setMargins(dp(8), 0, dp(8), 0);
        return p;
    }

    private LinearLayout card(String head, String body, int color, View.OnClickListener click) {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setGravity(Gravity.CENTER);
        c.setPadding(dp(12), dp(18), dp(12), dp(18));
        GradientDrawable g = new GradientDrawable();
        g.setColor(0xc80c091c);
        g.setStroke(dp(2), color);
        c.setBackground(g);
        c.setFocusable(true);
        c.setOnClickListener(click);
        c.addView(text(head, 16, color, true));
        TextView b = text(body, 12, 0xffe8e6ff, false);
        b.setPadding(0, dp(8), 0, 0);
        c.addView(b);
        return c;
    }

    private TextView text(String s, int sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        t.setTypeface(Typeface.MONOSPACE, bold ? Typeface.BOLD : Typeface.NORMAL);
        return t;
    }

    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
