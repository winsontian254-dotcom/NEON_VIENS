package com.neonveins.nativetest;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.display.DisplayManager;
import android.hardware.input.InputManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.LocaleList;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.DisplayCutout;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Full-screen surface for Babylon Native, and the way in for touch, mouse, keyboard, controllers, the gyroscope and the Back button. Runs in its own process (":game"), so every start begins with a clean JavaScript engine. */
public class GameActivity extends Activity implements SurfaceHolder.Callback, SensorEventListener, InputManager.InputDeviceListener, DisplayManager.DisplayListener {
    static final String EXTRA_BOOT = "boot"; // "selftest" or "game": which list in assets/boot/ to run
    private static boolean processUsed;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private RenderThread render;
    private FrameLayout root;
    private SurfaceView view;
    private TextView status, error, logText;
    private View logPanel;
    TextInput text;
    Watch watch;
    private String boot;
    private int width, height;
    private boolean gyroWanted, resumed;
    private long backAsked;
    private final Map<Integer, Gamepad> pads = new HashMap<>();
    private int mouseButtons;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (processUsed) { relaunch(); return; } // Babylon Native and V8 start once per process
        processUsed = true;
        boot = getIntent().getStringExtra(EXTRA_BOOT);
        if (boot == null) boot = "selftest";
        LogStore.open(this);
        LogStore.add(1, "Neon Veins Native " + BuildInfo.VERSION_NAME + " (" + BuildInfo.VERSION_CODE + "), " + Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE + " (API " + Build.VERSION.SDK_INT + "), start: " + boot);
        Thread.UncaughtExceptionHandler before = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> { LogStore.add(3, "Java crash on " + t.getName() + ": " + android.util.Log.getStackTraceString(e)); if (before != null) before.uncaughtException(t, e); });

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING | WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN); // the keyboard covers the picture instead of resizing it

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        view = new SurfaceView(this);
        view.getHolder().addCallback(this);
        root.addView(view, new FrameLayout.LayoutParams(-1, -1));
        text = new TextInput(this, root, this::immersive);
        overlays();
        setContentView(root);
        immersive();

        Host.game = this;
        updateInfo(false);
        ((InputManager) getSystemService(INPUT_SERVICE)).registerInputDeviceListener(this, ui);
        ((DisplayManager) getSystemService(DISPLAY_SERVICE)).registerDisplayListener(this, ui);
        LogStore.listen((level, message) -> { if (level >= 3) ui.post(() -> showError(message)); });

        Native.init(getApplicationContext(), new File(getFilesDir(), "localStorage.nv").getPath());
        watch = new Watch(this);
        watch.mark("app started");
        render = new RenderThread();
        render.boot(new File(getCacheDir(), "shaders-" + BuildInfo.VERSION_CODE + ".bin").getPath(), 0, scripts(boot));
    }

    private String[] scripts(String name) {
        List<String> out = new ArrayList<>();
        try (BufferedReader r = new BufferedReader(new InputStreamReader(getAssets().open("boot/" + name + ".txt")))) {
            for (String line; (line = r.readLine()) != null; ) { line = line.trim(); if (!line.isEmpty() && !line.startsWith("#")) out.add(line); }
        } catch (Exception e) { LogStore.add(3, "No start list " + name + ": " + e); }
        return out.toArray(new String[0]);
    }

    /* ================= lifecycle ================= */
    @Override protected void onResume() {
        super.onResume();
        if (render == null) return;
        resumed = true;
        immersive();
        sensor();
        watch.run(true);
        render.onAppResume();
    }

    @Override protected void onPause() {
        if (render != null) {
            resumed = false;
            sensor();
            releaseInput();
            text.close();
            watch.run(false);
            render.onAppPause();
        }
        super.onPause();
    }

    @Override protected void onDestroy() {
        super.onDestroy();
        if (render == null) return;
        Host.game = null;
        LogStore.listen(null);
        ((InputManager) getSystemService(INPUT_SERVICE)).unregisterInputDeviceListener(this);
        ((DisplayManager) getSystemService(DISPLAY_SERVICE)).unregisterDisplayListener(this);
        // onPause has saved and synced everything. The process holds nothing but the game, and ending it is quicker and
        // safer than taking a running JavaScript engine and its GPU objects apart.
        android.os.Process.killProcess(android.os.Process.myPid());
    }

    @SuppressWarnings("deprecation") // the levels while running are the interesting ones, and nothing replaces them
    @Override public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (watch != null && level >= TRIM_MEMORY_RUNNING_LOW && level < TRIM_MEMORY_UI_HIDDEN) watch.mark("Android is short of memory (level " + level + ")");
    }

    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (render == null) return;
        if (focus) immersive(); else releaseInput();
    }

    @SuppressWarnings("deprecation") // the replacement needs API 30
    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    /** location.reload(): a new process through the start screen. */
    void restart() { relaunch(); }

    private void relaunch() {
        startActivity(new Intent(this, LauncherActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(LauncherActivity.EXTRA_RELAUNCH, getIntent().getStringExtra(EXTRA_BOOT)));
        finish();
        overridePendingTransition(0, 0);
        ui.postDelayed(() -> android.os.Process.killProcess(android.os.Process.myPid()), 1500); // in case onDestroy is late
    }

    /* ================= surface and display ================= */
    @Override public void surfaceCreated(SurfaceHolder h) { }
    @Override public void surfaceChanged(SurfaceHolder h, int format, int w, int ht) {
        width = w; height = ht;
        updateInfo(true);
        render.surface(h.getSurface(), w, ht);
    }
    @Override public void surfaceDestroyed(SurfaceHolder h) {
        Native.emit("surface", "{\"lost\":true}", null);
        render.surfaceLost();
    }
    @Override public void onDisplayAdded(int id) { }
    @Override public void onDisplayRemoved(int id) { }
    @Override public void onDisplayChanged(int id) { if (width > 0) updateInfo(true); } // turned by 180 degrees

    @SuppressWarnings("deprecation")
    private void updateInfo(boolean tell) {
        try {
            Display display = getWindowManager().getDefaultDisplay();
            int w = width, h = height;
            if (w == 0) { DisplayMetrics m = new DisplayMetrics(); display.getRealMetrics(m); w = Math.max(m.widthPixels, m.heightPixels); h = Math.min(m.widthPixels, m.heightPixels); }
            int angle = new int[] { 0, 90, 180, 270 }[display.getRotation() & 3];
            JSONObject insets = new JSONObject().put("left", 0).put("top", 0).put("right", 0).put("bottom", 0);
            if (Build.VERSION.SDK_INT >= 28 && root != null && root.getRootWindowInsets() != null) {
                DisplayCutout c = root.getRootWindowInsets().getDisplayCutout();
                if (c != null) insets.put("left", c.getSafeInsetLeft()).put("top", c.getSafeInsetTop()).put("right", c.getSafeInsetRight()).put("bottom", c.getSafeInsetBottom());
            }
            JSONObject surface = new JSONObject().put("width", w).put("height", h).put("ratio", getResources().getConfiguration().densityDpi / 160.0).put("angle", angle).put("insets", insets).put("lost", false);
            JSONArray languages = new JSONArray();
            LocaleList locales = getResources().getConfiguration().getLocales();
            for (int i = 0; i < locales.size(); i++) languages.put(locales.get(i).toLanguageTag());
            JSONObject all = new JSONObject(surface.toString()).put("model", Build.MODEL).put("sdk", Build.VERSION.SDK_INT).put("release", Build.VERSION.RELEASE)
                    .put("language", languages.length() > 0 ? languages.getString(0) : "en").put("languages", languages).put("cores", Runtime.getRuntime().availableProcessors())
                    .put("memory", Host.memoryGb(this)).put("refresh", display.getRefreshRate()).put("version", BuildInfo.VERSION_NAME).put("code", BuildInfo.VERSION_CODE).put("boot", boot);
            Host.info = all.toString();
            if (tell) Native.emit("surface", surface.toString(), null);
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    /* ================= touch, pen and mouse ================= */
    private static final int DOWN = 0, MOVE = 1, UP = 2, CANCEL = 3, TOUCH = 0, MOUSE = 1, PEN = 2;
    private final Map<Integer, float[]> held = new HashMap<>(); // pointers on the screen, to cancel them when the app loses the focus

    @Override public boolean onTouchEvent(MotionEvent e) {
        if (e.getToolType(0) == MotionEvent.TOOL_TYPE_MOUSE) { mouse(e); return true; }
        int index = e.getActionIndex();
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN: case MotionEvent.ACTION_POINTER_DOWN: finger(e, index, DOWN); break;
            case MotionEvent.ACTION_MOVE: for (int i = 0; i < e.getPointerCount(); i++) finger(e, i, MOVE); break;
            case MotionEvent.ACTION_UP: case MotionEvent.ACTION_POINTER_UP: finger(e, index, UP); break;
            case MotionEvent.ACTION_CANCEL: for (int i = 0; i < e.getPointerCount(); i++) finger(e, i, CANCEL); break;
            default: break;
        }
        return true;
    }

    private void finger(MotionEvent e, int i, int action) {
        int id = e.getPointerId(i) + 2, kind = e.getToolType(i) == MotionEvent.TOOL_TYPE_STYLUS ? PEN : TOUCH; // 1 is the mouse, as in browsers
        float x = e.getX(i), y = e.getY(i);
        float[] last = held.get(id);
        if (action == MOVE) { if (last == null || last[0] == x && last[1] == y) return; }
        else if (action != DOWN && last == null) return;
        if (action == DOWN || action == MOVE) held.put(id, new float[] { x, y, kind }); else held.remove(id);
        boolean on = action == DOWN || action == MOVE;
        Native.pointer(action, id, x, y, on ? e.getPressure(i) : 0, kind, action == MOVE ? -1 : 0, on ? 1 : 0, e.getPointerId(i) == 0, e.getEventTime());
    }

    private void mouse(MotionEvent e) {
        float x = e.getX(), y = e.getY();
        int now = e.getActionMasked() == MotionEvent.ACTION_CANCEL ? 0 : e.getButtonState() & 7, changed = now ^ mouseButtons; // Android's first three button bits are the browser's
        mouseButtons = now;
        for (int bit = 1; bit < 8; bit <<= 1) {
            if ((changed & bit) != 0) Native.pointer((now & bit) != 0 ? DOWN : UP, 1, x, y, now != 0 ? .5f : 0, MOUSE, bit == 1 ? 0 : bit == 2 ? 2 : 1, now, true, e.getEventTime());
        }
        if (changed == 0) Native.pointer(MOVE, 1, x, y, now != 0 ? .5f : 0, MOUSE, -1, now, true, e.getEventTime());
    }

    /** Hovering and the wheel of a mouse, and the sticks and triggers of a controller. */
    @Override public boolean onGenericMotionEvent(MotionEvent e) {
        if (render == null) return super.onGenericMotionEvent(e);
        if (e.isFromSource(InputDevice.SOURCE_JOYSTICK) && e.getActionMasked() == MotionEvent.ACTION_MOVE) {
            Gamepad p = pad(e.getDevice());
            if (p != null) { p.motion(e::getAxisValue); send(e.getDevice(), p, e.getEventTime()); }
            return true;
        }
        if (e.isFromSource(InputDevice.SOURCE_CLASS_POINTER)) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_SCROLL: {
                    float ratio = getResources().getConfiguration().densityDpi / 160f;
                    Native.emit("wheel", "{\"clientX\":" + e.getX() / ratio + ",\"clientY\":" + e.getY() / ratio + ",\"deltaX\":" + 100 * e.getAxisValue(MotionEvent.AXIS_HSCROLL) + ",\"deltaY\":" + -100 * e.getAxisValue(MotionEvent.AXIS_VSCROLL) + "}", null);
                    return true;
                }
                case MotionEvent.ACTION_HOVER_MOVE: case MotionEvent.ACTION_BUTTON_PRESS: case MotionEvent.ACTION_BUTTON_RELEASE:
                    if (e.getToolType(0) == MotionEvent.TOOL_TYPE_MOUSE) mouse(e);
                    return true;
                default: break;
            }
        }
        return super.onGenericMotionEvent(e);
    }

    /** The app stops seeing input (paused, a dialog on top): let go of everything, or the character keeps running. */
    private void releaseInput() {
        for (Map.Entry<Integer, float[]> h : held.entrySet()) Native.pointer(CANCEL, h.getKey(), h.getValue()[0], h.getValue()[1], 0, (int) h.getValue()[2], 0, 0, h.getKey() == 2, android.os.SystemClock.uptimeMillis());
        held.clear();
        if (mouseButtons != 0) { mouseButtons = 0; Native.pointer(CANCEL, 1, 0, 0, 0, MOUSE, 0, 0, true, android.os.SystemClock.uptimeMillis()); }
        for (Map.Entry<Integer, Gamepad> p : pads.entrySet()) { p.getValue().release(); send(InputDevice.getDevice(p.getKey()), p.getValue(), android.os.SystemClock.uptimeMillis()); }
    }

    /* ================= controllers ================= */
    private Gamepad pad(InputDevice d) {
        if (d == null) return null;
        Gamepad p = pads.get(d.getId());
        if (p != null) return p;
        // Phones have odd built-in devices that call themselves a gamepad (fingerprint readers): ask for a real button or stick.
        if (d.isVirtual() || !(d.hasKeys(KeyEvent.KEYCODE_BUTTON_A)[0] || d.getMotionRange(MotionEvent.AXIS_X, InputDevice.SOURCE_JOYSTICK) != null)) return null;
        p = new Gamepad(axis -> {
            InputDevice.MotionRange r = d.getMotionRange(axis, InputDevice.SOURCE_JOYSTICK);
            return r == null ? null : new Gamepad.Range(r.getMin(), r.getMax(), r.getFlat());
        });
        pads.put(d.getId(), p); // like a browser, a controller appears with its first input
        send(d, p, android.os.SystemClock.uptimeMillis());
        LogStore.add(1, "Controller: " + d.getName());
        announce("gamepadconnected", d.getName());
        return p;
    }

    private static void send(InputDevice d, Gamepad p, long time) { if (d != null) Native.pad(d.getId(), true, d.getName(), p.buttons, p.axes, time); }

    private static void announce(String type, String name) {
        try { Native.emit("gamepad", new JSONObject().put("type", type).put("name", name).toString(), null); } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    @Override public void onInputDeviceAdded(int id) { }
    @Override public void onInputDeviceChanged(int id) { onInputDeviceRemoved(id); }
    @Override public void onInputDeviceRemoved(int id) {
        if (pads.remove(id) == null) return;
        Native.pad(id, false, "", null, null, 0);
        announce("gamepaddisconnected", "");
    }

    /* ================= keys and Back ================= */
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        if (render == null) return super.dispatchKeyEvent(e);
        boolean down = e.getAction() == KeyEvent.ACTION_DOWN;
        int code = e.getKeyCode();
        if (e.isFromSource(InputDevice.SOURCE_GAMEPAD) || e.isFromSource(InputDevice.SOURCE_JOYSTICK)) {
            Gamepad p = Gamepad.button(code) >= 0 ? pad(e.getDevice()) : null;
            if (p != null) { if (e.getRepeatCount() == 0 && p.key(code, down)) send(e.getDevice(), p, e.getEventTime()); return true; }
        }
        String dom = KeyCodes.code(code, e.getScanCode());
        if (code == KeyEvent.KEYCODE_BACK && dom == null) {
            if (e.isFromSource(InputDevice.SOURCE_MOUSE)) return true; // the right mouse button on some devices; mouse() has it
            if (!down && !e.isCanceled()) back();
            return true;
        }
        if (text.isOpen()) {
            if ("Escape".equals(dom)) { if (!down) text.close(); return true; }
            return super.dispatchKeyEvent(e); // typing into the text field
        }
        if (dom == null) return super.dispatchKeyEvent(e); // volume, power ...
        try {
            Native.emit("key", new JSONObject().put("type", down ? "keydown" : "keyup").put("code", dom).put("key", KeyCodes.key(dom, e.getUnicodeChar())).put("repeat", e.getRepeatCount() > 0)
                    .put("shiftKey", e.isShiftPressed()).put("ctrlKey", e.isCtrlPressed()).put("altKey", e.isAltPressed()).put("metaKey", e.isMetaPressed()).toString(), null);
        } catch (JSONException ex) { throw new IllegalStateException(ex); }
        return true;
    }

    /** JavaScript decides (close a menu, pause, or leave). If it has not answered the last press, it hangs: then Back always leaves. */
    private void back() {
        if (logPanel.getVisibility() == View.VISIBLE) { logPanel.setVisibility(View.GONE); return; }
        if (text.isOpen()) { text.close(); return; }
        long now = System.currentTimeMillis();
        if (backAsked != 0 && now - backAsked > 1500) { LogStore.add(2, "Back: no answer from JavaScript, leaving"); finish(); return; }
        if (backAsked == 0) backAsked = now;
        Native.emit("back", "{}", null);
    }
    void backHandled() { backAsked = 0; }

    /* ================= gyroscope ================= */
    void gyro(boolean on) { gyroWanted = on; sensor(); }

    private void sensor() {
        SensorManager m = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        m.unregisterListener(this);
        if (!gyroWanted || !resumed) return;
        Sensor s = m.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR); // gyroscope and accelerometer without the compass: smooth, drifts slowly
        if (s == null) s = m.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (s == null) { LogStore.add(2, "This device has no rotation sensor"); return; }
        m.registerListener(this, s, 10000); // 100 times a second
    }

    @Override public void onSensorChanged(SensorEvent e) {
        float[] r = new float[9];
        SensorManager.getRotationMatrixFromVector(r, e.values);
        double[] a = Orientation.angles(r);
        Native.emit("orientation", "{\"alpha\":" + a[0] + ",\"beta\":" + a[1] + ",\"gamma\":" + a[2] + "}", null);
    }
    @Override public void onAccuracyChanged(Sensor s, int accuracy) { }

    /* ================= text over the picture: status, errors, log ================= */
    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private TextView label(int sp, int color, int background) {
        TextView t = new TextView(this);
        t.setTypeface(Typeface.MONOSPACE);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setBackgroundColor(background);
        t.setPadding(dp(8), dp(4), dp(8), dp(4));
        return t;
    }

    private void overlays() {
        status = label(11, 0xff19f0ff, 0x99000000);
        status.setVisibility(View.GONE);
        FrameLayout.LayoutParams s = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.START);
        s.setMargins(dp(44), dp(10), 0, 0);
        root.addView(status, s);

        error = label(11, 0xffffffff, 0xdd8a1030);
        error.setMaxLines(4);
        error.setVisibility(View.GONE);
        error.setOnClickListener(v -> { error.setVisibility(View.GONE); showLog(); });
        FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM);
        p.setMargins(dp(44), 0, dp(44), dp(8));
        root.addView(error, p);

        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackgroundColor(0xee05030c);
        panel.setClickable(true);
        panel.setPadding(dp(44), dp(10), dp(44), dp(10));
        LinearLayout bar = new LinearLayout(this);
        TextView close = label(14, 0xff05030c, 0xff19f0ff), share = label(14, 0xff05030c, 0xffffd23d);
        close.setText(" CLOSE "); share.setText(" SHARE ");
        close.setOnClickListener(v -> logPanel.setVisibility(View.GONE));
        share.setOnClickListener(v -> Host.share(this, "neon-veins-native-log.txt", LogStore.text()));
        LinearLayout.LayoutParams gap = new LinearLayout.LayoutParams(-2, -2);
        gap.setMarginEnd(dp(12));
        bar.addView(close, gap);
        bar.addView(share);
        panel.addView(bar);
        ScrollView scroll = new ScrollView(this);
        logText = label(10, 0xffe8e6ff, 0);
        logText.setTextIsSelectable(true);
        scroll.addView(logText);
        panel.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        panel.setVisibility(View.GONE);
        logPanel = panel;
        root.addView(panel, new FrameLayout.LayoutParams(-1, -1));

        if ("selftest".equals(boot)) {
            TextView log = label(13, 0xff05030c, 0xff19f0ff);
            log.setText(" LOG ");
            log.setOnClickListener(v -> showLog());
            FrameLayout.LayoutParams l = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.END);
            l.setMargins(0, dp(10), dp(44), 0);
            root.addView(log, l);
        }
    }

    private void showLog() { logText.setText(LogStore.text()); logPanel.setVisibility(View.VISIBLE); }
    private void showError(String message) { error.setText("ERROR (tap for the log): " + (message.length() > 600 ? message.substring(0, 600) : message)); error.setVisibility(View.VISIBLE); }
    void status(String t) { status.setText(t); status.setVisibility(t.isEmpty() ? View.GONE : View.VISIBLE); }
}
