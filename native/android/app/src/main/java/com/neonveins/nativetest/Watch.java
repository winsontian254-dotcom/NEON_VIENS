package com.neonveins.nativetest;

import android.app.ActivityManager;
import android.content.Context;
import android.os.Debug;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Process;
import android.os.SystemClock;

import java.io.File;
import java.util.Locale;

/**
 * Memory and times in the log, for reading on the phone (LOG in the self-test, the report on the start screen). A line is written
 * with every mark of the game ("level ...: ready", the times per frame every 15 seconds), whenever the memory has grown by 64 MB, and once a minute. The log is a file, so
 * the last lines are there even when Android has ended the app for using too much. Measuring takes a while: it has its own thread.
 */
final class Watch {
    private static final int EVERY_MS = 10_000, GROWN_MB = 64;
    private final Context context;
    private final Handler handler;
    private int logged = -1000, peak;
    private long loggedAt;
    private volatile String last = "not measured yet";
    private volatile boolean running;

    Watch(Context c) {
        context = c.getApplicationContext();
        HandlerThread t = new HandlerThread("nv-watch", Process.THREAD_PRIORITY_BACKGROUND);
        t.start();
        handler = new Handler(t.getLooper());
    }

    /** The app is in front, or not. */
    void run(boolean on) {
        if (on == running) return;
        running = on;
        handler.removeCallbacksAndMessages(this);
        if (on) handler.postAtTime(this::tick, this, SystemClock.uptimeMillis() + 1000);
    }

    /** Writes the text with the time since the start of the app, then the memory. */
    void mark(String text) {
        LogStore.add(1, String.format(Locale.ROOT, "%.1f s: %s", (SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime()) / 1000.0, text));
        handler.post(() -> measure(true));
    }

    /** The newest measurement, for the self-test's text. */
    String last() { return last; }

    private void tick() {
        measure(false);
        if (running) handler.postAtTime(this::tick, this, SystemClock.uptimeMillis() + EVERY_MS);
    }

    private void measure(boolean always) {
        Debug.MemoryInfo m = new Debug.MemoryInfo();
        Debug.getMemoryInfo(m);
        int now = m.getTotalPss() / 1024;
        peak = Math.max(peak, now);
        String status = LogStore.read(new File("/proc/self/status"));
        ActivityManager.MemoryInfo phone = new ActivityManager.MemoryInfo();
        ((ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE)).getMemoryInfo(phone);
        last = String.format(Locale.ROOT, "%d MB (highest %d; graphics %s, native %s, Java %s) · resident now %d, highest %d · phone: %.1f of %.1f GB free%s", now, peak,
                mb(m.getMemoryStat("summary.graphics")), mb(m.getMemoryStat("summary.native-heap")), mb(m.getMemoryStat("summary.java-heap")), field(status, "VmRSS"), field(status, "VmHWM"),
                phone.availMem / 1073741824.0, phone.totalMem / 1073741824.0, phone.lowMemory ? ", LOW" : "");
        long t = SystemClock.uptimeMillis();
        if (always || now - logged >= GROWN_MB || t - loggedAt >= 60_000) { logged = now; loggedAt = t; LogStore.add(1, "memory " + last); }
    }

    private static String mb(String kilobytes) { try { return String.valueOf(Integer.parseInt(kilobytes) / 1024); } catch (NumberFormatException e) { return "?"; } }

    /** "VmHWM:   812345 kB" in megabytes; 0 when it is missing. */
    static int field(String status, String name) {
        for (String line : status.split("\n")) if (line.startsWith(name + ":")) { try { return Integer.parseInt(line.replaceAll("\\D+", "")) / 1024; } catch (NumberFormatException e) { return 0; } }
        return 0;
    }
}
