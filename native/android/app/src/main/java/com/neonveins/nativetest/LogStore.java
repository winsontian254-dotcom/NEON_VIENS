package com.neonveins.nativetest;

import android.content.Context;
import android.util.Log;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;

/** What JavaScript and the native code log: the last lines in memory for the LOG screen, and a file that survives a crash and can be shared from the start screen. */
final class LogStore {
    interface Listener { void onLog(int level, String text); }

    private static final int LINES = 500, MAX_FILE = 400_000;
    private static final ArrayDeque<String> lines = new ArrayDeque<>();
    private static FileOutputStream file;
    private static int written;
    private static volatile Listener listener;

    private LogStore() { }

    static File current(Context c) { return new File(c.getFilesDir(), "log.txt"); }
    static File previous(Context c) { return new File(c.getFilesDir(), "log-previous.txt"); }

    static synchronized void open(Context c) {
        if (file != null) return;
        File f = current(c);
        if (f.exists() && !f.renameTo(previous(c))) Log.w("NeonVeins", "could not keep the previous log");
        try { file = new FileOutputStream(f); } catch (Exception e) { Log.w("NeonVeins", "no log file: " + e); }
    }

    static void listen(Listener l) { listener = l; }

    /** 1 info, 2 warning, 3 error */
    static void add(int level, String text) {
        String line = String.format(java.util.Locale.ROOT, "%tT.%<tL %s %s", System.currentTimeMillis(), level >= 3 ? "E" : level == 2 ? "W" : "I", text);
        synchronized (LogStore.class) {
            lines.addLast(line.length() > 4000 ? line.substring(0, 4000) + " ..." : line);
            if (lines.size() > LINES) lines.removeFirst();
            if (file != null && written < MAX_FILE) {
                byte[] b = (line + "\n").getBytes(StandardCharsets.UTF_8);
                try { file.write(b); written += b.length; } catch (Exception e) { file = null; }
            }
        }
        Listener l = listener;
        if (l != null) l.onLog(level, text);
    }

    static synchronized String text() { return String.join("\n", lines); }

    /** The lines of a log that say how fast the app was and how much memory it needed: device, graphics, levels, frame times, memory, errors. */
    static String report(String log) {
        StringBuilder out = new StringBuilder();
        for (String line : log.split("\n")) if (line.matches("\\S+ (E .*|I (Neon Veins Native|Graphics:|memory |[0-9.]+ s: ).*)")) out.append(line, 0, Math.min(line.length(), 700)).append('\n');
        return out.toString();
    }

    static String read(File f) {
        try (FileInputStream in = new FileInputStream(f)) {
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream(); // not by File.length(): files in /proc have none
            byte[] b = new byte[16384];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
            return out.toString("UTF-8");
        } catch (Exception e) { return ""; }
    }
}
