package com.neonveins.nativetest;

import java.io.File;

/**
 * Runs inside Android's own Java runtime (dalvikvm64 of the system image, under QEMU: tests/run-tests.sh --arm64) with the
 * app's real libneonveins.so and classes. There is no Android framework process, so nothing that needs a Context, a Surface
 * or a sensor can run; this covers loading, the method table, the arguments that cross between Java and C++, and storage.
 */
public final class RuntimeTest {
    private static int checks, failures;
    private static void check(boolean ok, String what) { checks++; if (!ok) { failures++; System.out.println("  FAIL " + what); } }

    public static void main(String[] args) throws Exception {
        System.out.println("  " + System.getProperty("java.vm.name") + " " + System.getProperty("java.vm.version") + " on " + System.getProperty("os.arch"));
        String store = args[0] + "/runtime-test/localStorage.nv";
        new File(store).delete();

        Native.sync();   // loads the library: JNI_OnLoad finds Host and Native and registers all methods
        check(true, "the library is loaded");
        check(Native.waitForJs(5), "nothing to wait for without a game");
        Native.emit("before", "{}", null);

        Native.init(null, store); // no Context here: only storage and events work
        check(new File(store).length() == 8, "the store is created: " + new File(store).length() + " bytes");
        Native.emit("text", "{\"value\":\"漢😀\"}", new byte[] { 1, 2, 3 });
        Native.pointer(0, 2, 10.5f, 20.5f, 1, 0, 0, 1, true, 123.5);
        Native.pad(7, true, "Pad 漢", new float[17], new float[4], 1);
        Native.pad(7, true, "too short", new float[3], new float[1], 1); // must not crash or leave an exception behind
        Native.pad(7, false, "", null, null, 0);
        Native.resize(100, 100); Native.detach(); Native.pause(); Native.resume(); // before start: ignored
        check(Native.frame(), "a frame without a surface does nothing");

        check(Native.start("", 0, new String[] { "host/host.js", "host/selftest.js" }), "the JavaScript engine starts"); // V8 on its own thread
        check(Native.waitForJs(5), "no script runs before there is a surface");
        Native.pause(); Native.resume(); Native.sync();
        check(!Native.attach(null, 100, 100), "no surface: refused, not crashed");
        System.gc();
        Thread.sleep(200);
        System.out.println("RuntimeTest: " + checks + " checks, " + failures + " failed");
        System.out.flush();
        Runtime.getRuntime().halt(failures == 0 ? 0 : 1); // like the app, which ends its process
    }
}
