package com.neonveins.nativetest;

import android.app.ActivityManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.CombinedVibration;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.InputDevice;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/** Called from C++. `call` answers the requests host.js makes with NVNative.call(name, json, body); it runs on the JavaScript thread and must not block. */
final class Host {
    /** The running game, or null. Set on the UI thread. */
    static volatile GameActivity game;
    /** Answer to "info", kept up to date by GameActivity. */
    static volatile String info = "{}";
    private static final Http http = new Http();

    private Host() { }

    static void log(int level, byte[] utf8) { LogStore.add(level, new String(utf8, StandardCharsets.UTF_8)); }

    static String call(String name, String json, byte[] body) throws JSONException {
        GameActivity g = game;
        Object arg = new JSONTokener(json).nextValue();
        if (g == null) return "";
        switch (name) {
            case "info": return info;
            case "http": {
                JSONObject o = (JSONObject) arg;
                JSONArray h = o.getJSONArray("headers");
                String[] headers = new String[h.length()];
                for (int i = 0; i < headers.length; i++) headers[i] = h.getString(i);
                byte[] data = !o.getBoolean("hasBody") ? null : body == null ? new byte[0] : body;
                http.send(o.getInt("id"), o.getString("url"), o.getString("method"), headers, data, Host::answer);
                return "";
            }
            case "httpAbort": http.abort(((Number) arg).intValue()); return "";
            case "online": return String.valueOf(online(g));
            case "vibrate": vibrate(g, (JSONArray) arg); return "";
            case "rumble": { JSONObject o = (JSONObject) arg; rumble(o.getInt("device"), (float) o.getDouble("strong"), (float) o.getDouble("weak"), o.getInt("ms")); return ""; }
            case "getMode": return mode(g);
            case "setMode": setMode(g, String.valueOf(arg)); return "";
            case "share": { JSONObject o = (JSONObject) arg; g.runOnUiThread(() -> share(g, o.optString("name"), o.optString("text"))); return ""; }
            case "clipboard": g.runOnUiThread(() -> ((ClipboardManager) g.getSystemService(Context.CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("Neon Veins", String.valueOf(arg)))); return "";
            case "openUrl": g.runOnUiThread(() -> openUrl(g, String.valueOf(arg))); return "";
            case "gyro": g.runOnUiThread(() -> g.gyro(Boolean.TRUE.equals(arg))); return "";
            case "status": g.runOnUiThread(() -> g.status(String.valueOf(arg))); return "";
            case "textOpen": g.runOnUiThread(() -> g.text.open((JSONObject) arg)); return "";
            case "textSet": g.runOnUiThread(() -> g.text.set((JSONObject) arg)); return "";
            case "textClose": g.runOnUiThread(() -> g.text.close()); return "";
            case "mark": g.watch.mark(String.valueOf(arg)); return "";
            case "memory": return g.watch.last();
            case "backHandled": g.runOnUiThread(g::backHandled); return "";
            case "exit": g.runOnUiThread(g::finish); return "";
            case "restart": g.runOnUiThread(g::restart); return "";
            default: LogStore.add(2, "Host: unknown call " + name); return "";
        }
    }

    private static void answer(int id, Http.Answer a) {
        try {
            JSONObject o = new JSONObject();
            o.put("id", id).put("status", a.status).put("statusText", a.statusText).put("url", a.url).put("error", a.error).put("headers", new JSONArray(a.headers));
            Native.emit("http", o.toString(), a.body);
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    private static boolean online(Context c) {
        ConnectivityManager m = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
        NetworkCapabilities n = m == null ? null : m.getNetworkCapabilities(m.getActiveNetwork());
        return n != null && n.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    /* ---- Normal / Cardboard, kept in a file because the start screen lives in another process ---- */
    static String mode(Context c) { return "cardboard".equals(LogStore.read(new File(c.getFilesDir(), "mode.txt")).trim()) ? "cardboard" : "normal"; }

    static void setMode(Context c, String mode) {
        try (FileOutputStream o = new FileOutputStream(new File(c.getFilesDir(), "mode.txt"))) {
            o.write(("cardboard".equals(mode) ? "cardboard" : "normal").getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) { LogStore.add(2, "mode not saved: " + e); }
    }

    static void share(Context c, String name, String text) {
        try {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, name).putExtra(Intent.EXTRA_TITLE, name).putExtra(Intent.EXTRA_TEXT, text);
            c.startActivity(Intent.createChooser(i, name));
        } catch (Exception e) { LogStore.add(2, "share failed: " + e); }
    }

    /** Links leave the app: the phone's browser opens them. */
    private static void openUrl(Context c, String url) {
        Uri u = Uri.parse(url);
        if (!"https".equals(u.getScheme()) && !"http".equals(u.getScheme()) && !"mailto".equals(u.getScheme())) { LogStore.add(2, "link not opened: " + url); return; }
        try { c.startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { LogStore.add(2, "nothing opens " + url + ": " + e); }
    }

    /* ---- vibration ---- */
    private static Vibrator phone(Context c) {
        if (Build.VERSION.SDK_INT >= 31) return ((VibratorManager) c.getSystemService(Context.VIBRATOR_MANAGER_SERVICE)).getDefaultVibrator();
        return (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
    }

    /** navigator.vibrate: on, off, on ... in milliseconds; nothing or zeros stop it. */
    private static void vibrate(Context c, JSONArray pattern) throws JSONException {
        Vibrator v = phone(c);
        if (v == null || !v.hasVibrator()) return;
        long[] times = new long[pattern.length() + 1]; // Android's patterns start with a pause
        long total = 0;
        for (int i = 0; i < pattern.length(); i++) { times[i + 1] = pattern.getLong(i); if (i % 2 == 0) total += times[i + 1]; }
        if (total == 0) v.cancel(); else v.vibrate(VibrationEffect.createWaveform(times, -1));
    }

    private static void rumble(int device, float strong, float weak, int ms) {
        InputDevice d = InputDevice.getDevice(device);
        if (d == null) return;
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager m = d.getVibratorManager();
            int[] ids = m.getVibratorIds();
            if (ids.length >= 2) { // the heavy motor is the first one
                CombinedVibration.ParallelCombination both = CombinedVibration.startParallel();
                boolean any = false;
                if (amplitude(strong) > 0 && ms > 0) { both.addVibrator(ids[0], VibrationEffect.createOneShot(ms, amplitude(strong))); any = true; }
                if (amplitude(weak) > 0 && ms > 0) { both.addVibrator(ids[1], VibrationEffect.createOneShot(ms, amplitude(weak))); any = true; }
                if (any) m.vibrate(both.combine()); else m.cancel();
                return;
            }
        }
        Vibrator v = d.getVibrator();
        if (v == null || !v.hasVibrator()) return;
        int a = amplitude(Math.max(strong, weak));
        if (a == 0 || ms <= 0) v.cancel(); else v.vibrate(VibrationEffect.createOneShot(ms, a));
    }

    private static int amplitude(float v) { return Math.max(0, Math.min(255, Math.round(v * 255))); }

    /** navigator.deviceMemory: rounded to a power of two, 8 at most, as browsers do. */
    static double memoryGb(Context c) {
        ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo();
        ((ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(m);
        double gb = m.totalMem / 1073741824.0;
        return Math.max(.25, Math.min(8, Math.pow(2, Math.round(Math.log(gb) / Math.log(2)))));
    }
}
