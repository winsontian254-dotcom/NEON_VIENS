package com.neonveins.nativetest;

import android.os.Handler;
import android.os.HandlerThread;
import android.view.Choreographer;
import android.view.Surface;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Owns Babylon Native's runtime and view: every call to them happens on this thread, once per display refresh while the
 * app is in front and has a surface. It is not the UI thread because a frame waits for the JavaScript that draws it, and
 * a level can take seconds to build: the UI thread would be reported as "not responding".
 */
final class RenderThread extends HandlerThread implements Choreographer.FrameCallback {
    private static final int SAVE_MS = 800; // JavaScript gets this long to save when the app is paused

    private final Handler handler;
    private boolean resumed, attached, scheduled;

    RenderThread() {
        super("nv-render");
        start();
        handler = new Handler(getLooper());
    }

    void boot(String shaderCache, int msaa, String[] scripts) { handler.post(() -> Native.start(shaderCache, msaa, scripts)); }

    /** Runs a task and waits for it, but never longer than the limit. */
    private void runAndWait(Runnable task, int limitMs) {
        CountDownLatch done = new CountDownLatch(1);
        handler.post(() -> { try { task.run(); } finally { done.countDown(); } });
        try { if (!done.await(limitMs, TimeUnit.MILLISECONDS)) LogStore.add(2, "The render thread was busy for more than " + limitMs + " ms"); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }

    void surface(Surface surface, int width, int height) {
        handler.post(() -> {
            if (attached) Native.resize(width, height);
            else if (surface.isValid()) attached = Native.attach(surface, width, height);
            schedule();
        });
    }

    /** Android takes the surface back when this returns. If JavaScript is stuck in a long task the wait ends early: drawing then fails harmlessly until the detach has run. */
    void surfaceLost() { runAndWait(() -> { if (attached) { attached = false; Native.detach(); } }, 2500); }

    void onAppResume() {
        handler.post(() -> {
            if (resumed) return;
            resumed = true;
            Native.resume();
            Native.emit("lifecycle", "{\"state\":\"resume\"}", null);
            schedule();
        });
    }

    /** The game saves on "pause"; then the store is flushed to the flash memory and JavaScript stops, timers included. */
    void onAppPause() {
        runAndWait(() -> {
            if (!resumed) return;
            Native.emit("lifecycle", "{\"state\":\"pause\"}", null);
            if (!Native.waitForJs(SAVE_MS)) LogStore.add(2, "JavaScript did not finish saving within " + SAVE_MS + " ms");
            Native.sync();
            resumed = false;
            Native.pause();
        }, SAVE_MS + 1000);
    }

    private void schedule() {
        if (scheduled || !resumed || !attached) return;
        scheduled = true;
        Choreographer.getInstance().postFrameCallback(this);
    }

    @Override public void doFrame(long time) {
        scheduled = false;
        if (!resumed || !attached) return;
        schedule();
        if (!Native.frame()) attached = false; // the error is in the log; do not repeat it 60 times a second
    }
}
