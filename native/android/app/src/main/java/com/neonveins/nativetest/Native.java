package com.neonveins.nativetest;

import android.content.Context;
import android.view.Surface;

/** The functions of libneonveins.so (app/src/main/cpp/jni.cpp). */
final class Native {
    static { System.loadLibrary("neonveins"); }

    private Native() { }

    /** Once per process, before anything else. */
    static native void init(Context context, String storageFile);

    // Render thread only (RenderThread.java)
    static native boolean start(String shaderCacheFile, int msaaSamples, String[] scripts);
    static native boolean attach(Surface surface, int width, int height);
    static native void resize(int width, int height);
    static native boolean frame();
    static native void detach();
    /** Until JavaScript has handled every event so far, drawing meanwhile. False: it took too long. */
    static native boolean waitForJs(int milliseconds);
    static native void pause();
    static native void resume();

    // Any thread
    static native void emit(String type, String json, byte[] body);
    static native void pointer(int action, int id, float x, float y, float pressure, int kind, int button, int buttons, boolean primary, double time);
    static native void pad(int device, boolean connected, String name, float[] buttons, float[] axes, double time);
    static native void sync();
}
