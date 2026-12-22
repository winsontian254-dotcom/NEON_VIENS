package com.neonveins.nativetest;

import android.view.KeyEvent;
import android.view.MotionEvent;

import com.sun.net.httpserver.HttpServer;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** Tests of the Java classes that contain no Android code, on the JVM of this machine (android.jar only supplies constants). */
public final class PlatformTest {
    private static int checks, failures;
    private static void check(boolean ok, String what) { checks++; if (!ok) { failures++; System.out.println("  FAIL " + what); } }
    private static void near(double a, double b, double by, String what) { check(Math.abs(a - b) <= by, what + ": " + a + " instead of " + b); }

    public static void main(String[] args) throws Exception {
        String log = "12:00:00.001 I Neon Veins Native 0.1 (1), phone\n12:00:00.002 I BJS - launched\n12:00:01.000 I Graphics: Adreno\n12:00:02.000 I 2.0 s: frames · menus: 60 a second\n12:00:02.100 I memory 300 MB\n12:00:03.000 E broken\n12:00:03.000 W odd\n";
        check(LogStore.report(log).split("\n").length == 5 && !LogStore.report(log).contains("launched") && !LogStore.report(log).contains("odd") && LogStore.report("").isEmpty(), "the report has the speed, memory and error lines of the log");
        orientation(); keys(); check(Watch.field("Name:\tx\nVmHWM:\t  972800 kB\nVmRSS:\t 1024 kB\n", "VmHWM") == 950 && Watch.field("", "VmHWM") == 0, "memory from /proc"); gamepads(); http();
        System.out.println("PlatformTest: " + checks + " checks, " + failures + " failed");
        System.exit(failures == 0 ? 0 : 1);
    }

    /* ---- the angles must rebuild the rotation they came from: R = Rz(alpha) Rx(beta) Ry(gamma) ---- */
    private static double[] mul(double[] a, double[] b) { double[] r = new double[9]; for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) for (int k = 0; k < 3; k++) r[3 * i + j] += a[3 * i + k] * b[3 * k + j]; return r; }
    private static double[] matrix(double a, double b, double g) {
        a = Math.toRadians(a); b = Math.toRadians(b); g = Math.toRadians(g);
        double[] z = { Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1 }, x = { 1, 0, 0, 0, Math.cos(b), -Math.sin(b), 0, Math.sin(b), Math.cos(b) }, y = { Math.cos(g), 0, Math.sin(g), 0, 1, 0, -Math.sin(g), 0, Math.cos(g) };
        return mul(mul(z, x), y);
    }
    private static float[] floats(double[] d) { float[] f = new float[9]; for (int i = 0; i < 9; i++) f[i] = (float) d[i]; return f; }

    private static void orientation() {
        Random random = new Random(1);
        double worst = 0; boolean ranges = true;
        for (int i = 0; i < 20000; i++) {
            double[] m = matrix(random.nextDouble() * 360, random.nextDouble() * 360 - 180, random.nextDouble() * 180 - 90), o = Orientation.angles(floats(m)), back = matrix(o[0], o[1], o[2]);
            for (int k = 0; k < 9; k++) worst = Math.max(worst, Math.abs(m[k] - back[k]));
            ranges &= o[0] >= 0 && o[0] < 360.001 && o[1] >= -180 && o[1] <= 180 && o[2] >= -90 && o[2] <= 90;
        }
        check(worst < .002, "orientation: rotations are rebuilt, worst error " + worst);
        check(ranges, "orientation: ranges of the browser");
        double[] flat = Orientation.angles(new float[] { 1, 0, 0, 0, 1, 0, 0, 0, 1 });
        check(flat[0] == 0 && flat[1] == 0 && flat[2] == 0, "orientation: flat on the table");
        double[] landscape = Orientation.angles(floats(matrix(30, 0, -80))); // held like a gamepad, looking a little up
        near(landscape[0], 30, .01, "orientation: landscape alpha"); near(landscape[2], -80, .01, "orientation: landscape gamma");
        double[] upright = Orientation.angles(new float[] { 1, 0, 0, 0, 0, -1, 0, 1, 0 });
        near(upright[1], 90, .01, "orientation: upright");
    }

    private static void keys() {
        check("KeyW".equals(KeyCodes.code(KeyEvent.KEYCODE_W, 17)), "W");
        check("KeyW".equals(KeyCodes.code(KeyEvent.KEYCODE_Z, 17)), "the W place of a French keyboard is KeyW");
        check("KeyW".equals(KeyCodes.code(KeyEvent.KEYCODE_W, 0)), "W without a scan code");
        check("Escape".equals(KeyCodes.code(KeyEvent.KEYCODE_ESCAPE, 1)) && "Escape".equals(KeyCodes.code(KeyEvent.KEYCODE_BACK, 1)), "Esc, also when it arrives as Back");
        check(KeyCodes.code(KeyEvent.KEYCODE_BACK, 0) == null && KeyCodes.code(KeyEvent.KEYCODE_BACK, 158) == null, "Back is not a key");
        check(KeyCodes.code(KeyEvent.KEYCODE_VOLUME_UP, 115) == null && KeyCodes.code(KeyEvent.KEYCODE_POWER, 116) == null, "volume and power stay with Android");
        String[][] game = { // the codes the game reads: Android key, scan code
            { "Space", "" + KeyEvent.KEYCODE_SPACE, "57" }, { "ShiftLeft", "" + KeyEvent.KEYCODE_SHIFT_LEFT, "42" }, { "ControlLeft", "" + KeyEvent.KEYCODE_CTRL_LEFT, "29" }, { "AltLeft", "" + KeyEvent.KEYCODE_ALT_LEFT, "56" },
            { "Tab", "" + KeyEvent.KEYCODE_TAB, "15" }, { "Enter", "" + KeyEvent.KEYCODE_ENTER, "28" }, { "NumpadEnter", "" + KeyEvent.KEYCODE_NUMPAD_ENTER, "96" }, { "Backspace", "" + KeyEvent.KEYCODE_DEL, "14" }, { "Digit1", "" + KeyEvent.KEYCODE_1, "2" }, { "Digit0", "" + KeyEvent.KEYCODE_0, "11" },
            { "ArrowUp", "" + KeyEvent.KEYCODE_DPAD_UP, "103" }, { "ArrowDown", "" + KeyEvent.KEYCODE_DPAD_DOWN, "108" }, { "ArrowLeft", "" + KeyEvent.KEYCODE_DPAD_LEFT, "105" }, { "ArrowRight", "" + KeyEvent.KEYCODE_DPAD_RIGHT, "106" }, { "Minus", "" + KeyEvent.KEYCODE_MINUS, "12" }, { "Equal", "" + KeyEvent.KEYCODE_EQUALS, "13" },
            { "NumpadSubtract", "" + KeyEvent.KEYCODE_NUMPAD_SUBTRACT, "74" }, { "NumpadAdd", "" + KeyEvent.KEYCODE_NUMPAD_ADD, "78" }, { "Slash", "" + KeyEvent.KEYCODE_SLASH, "53" }, { "Backquote", "" + KeyEvent.KEYCODE_GRAVE, "41" }, { "KeyP", "" + KeyEvent.KEYCODE_P, "25" }, { "KeyL", "" + KeyEvent.KEYCODE_L, "38" }, { "KeyM", "" + KeyEvent.KEYCODE_M, "50" }, { "F12", "" + KeyEvent.KEYCODE_F12, "88" }, { "Delete", "" + KeyEvent.KEYCODE_FORWARD_DEL, "111" } };
        for (String[] k : game) {
            check(k[0].equals(KeyCodes.code(Integer.parseInt(k[1]), Integer.parseInt(k[2]))), k[0] + " by scan code");
            check(k[0].equals(KeyCodes.code(Integer.parseInt(k[1]), 0)), k[0] + " by key code");
        }
        check("w".equals(KeyCodes.key("KeyW", 'w')) && "W".equals(KeyCodes.key("KeyW", 'W')) && " ".equals(KeyCodes.key("Space", ' ')), "printed keys");
        check("Shift".equals(KeyCodes.key("ShiftLeft", 0)) && "Enter".equals(KeyCodes.key("NumpadEnter", 10)) && "ArrowUp".equals(KeyCodes.key("ArrowUp", 0)) && "Escape".equals(KeyCodes.key("Escape", 27)), "named keys");
    }

    private static Gamepad pad(Map<Integer, Gamepad.Range> ranges) { return new Gamepad(ranges::get); }
    private static void move(Gamepad p, Map<Integer, Float> v) { p.motion(a -> v.getOrDefault(a, 0f)); }

    private static void gamepads() {
        Gamepad.Range stick = new Gamepad.Range(-1, 1, .1f), trigger = new Gamepad.Range(0, 1, 0);
        Map<Integer, Gamepad.Range> xbox = new HashMap<>();
        for (int a : new int[] { MotionEvent.AXIS_X, MotionEvent.AXIS_Y, MotionEvent.AXIS_Z, MotionEvent.AXIS_RZ, MotionEvent.AXIS_HAT_X, MotionEvent.AXIS_HAT_Y }) xbox.put(a, stick);
        xbox.put(MotionEvent.AXIS_BRAKE, trigger); xbox.put(MotionEvent.AXIS_GAS, trigger);
        Gamepad p = pad(xbox);
        move(p, Map.of(MotionEvent.AXIS_X, -1f, MotionEvent.AXIS_Y, .5f, MotionEvent.AXIS_Z, .05f, MotionEvent.AXIS_RZ, 1f, MotionEvent.AXIS_GAS, .7f, MotionEvent.AXIS_HAT_X, 1f));
        check(Arrays.equals(p.axes, new float[] { -1, .5f, 0, 1 }), "sticks, with the dead zone: " + Arrays.toString(p.axes));
        near(p.buttons[7], .7, .001, "right trigger"); check(p.buttons[6] == 0 && p.buttons[15] == 1 && p.buttons[14] == 0, "left trigger and D-pad");
        p.key(KeyEvent.KEYCODE_BUTTON_R2, true); check(p.buttons[7] == 1, "the trigger's key counts as fully pressed"); p.key(KeyEvent.KEYCODE_BUTTON_R2, false); near(p.buttons[7], .7, .001, "and the axis stays");
        check(!p.key(KeyEvent.KEYCODE_W, true), "other keys are left alone");
        Set<Integer> used = new HashSet<>();
        for (int k : new int[] { KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_BUTTON_B, KeyEvent.KEYCODE_BUTTON_X, KeyEvent.KEYCODE_BUTTON_Y, KeyEvent.KEYCODE_BUTTON_L1, KeyEvent.KEYCODE_BUTTON_R1, KeyEvent.KEYCODE_BUTTON_L2, KeyEvent.KEYCODE_BUTTON_R2, KeyEvent.KEYCODE_BUTTON_SELECT, KeyEvent.KEYCODE_BUTTON_START, KeyEvent.KEYCODE_BUTTON_THUMBL, KeyEvent.KEYCODE_BUTTON_THUMBR, KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_BUTTON_MODE }) {
            check(Gamepad.button(k) == used.size(), "button " + used.size() + " of the standard layout"); used.add(Gamepad.button(k));
        }
        check(used.size() == 17, "17 different buttons");
        p.release(); boolean quiet = true; for (float v : p.buttons) quiet &= v == 0; for (float v : p.axes) quiet &= v == 0; check(quiet, "released when the app loses the focus");

        Map<Integer, Gamepad.Range> other = new HashMap<>(); // right stick on RX / RY, triggers on Z / RZ that rest at -1
        for (int a : new int[] { MotionEvent.AXIS_X, MotionEvent.AXIS_Y, MotionEvent.AXIS_RX, MotionEvent.AXIS_RY, MotionEvent.AXIS_Z, MotionEvent.AXIS_RZ }) other.put(a, new Gamepad.Range(-1, 1, 0));
        p = pad(other);
        move(p, Map.of(MotionEvent.AXIS_RX, .5f, MotionEvent.AXIS_RY, -.5f, MotionEvent.AXIS_Z, -1f, MotionEvent.AXIS_RZ, 1f));
        check(p.axes[2] == .5f && p.axes[3] == -.5f && p.buttons[6] == 0 && p.buttons[7] == 1, "the other axis layout");

        Map<Integer, Gamepad.Range> both = new HashMap<>(xbox); // right stick on Z / RZ, real trigger axes, and RX / RY for something else
        both.put(MotionEvent.AXIS_RX, stick); both.put(MotionEvent.AXIS_RY, stick);
        p = pad(both); move(p, Map.of(MotionEvent.AXIS_Z, .5f, MotionEvent.AXIS_RX, -1f)); check(p.axes[2] == .5f, "Z / RZ wins when there are trigger axes");
        p = pad(new HashMap<>()); move(p, Map.of()); check(p.axes[0] == 0 && p.buttons[6] == 0, "a device without axes");
    }

    private static Http.Answer ask(Http http, int id, String url, String method, byte[] body, String... headers) throws Exception {
        AtomicReference<Http.Answer> out = new AtomicReference<>(); CountDownLatch done = new CountDownLatch(1);
        http.send(id, url, method, headers, body, (i, a) -> { check(i == id, "the answer has the request's id"); out.set(a); done.countDown(); });
        check(done.await(20, TimeUnit.SECONDS), method + " " + url + " is answered");
        return out.get();
    }

    private static void http() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        AtomicReference<String> seen = new AtomicReference<>("");
        server.createContext("/echo", x -> {
            byte[] in = x.getRequestBody().readAllBytes();
            seen.set(x.getRequestMethod() + " " + x.getRequestHeaders().getFirst("Authorization") + " " + x.getRequestHeaders().getFirst("Content-Type") + " " + x.getRequestHeaders().getFirst("Content-Length"));
            x.getResponseHeaders().add("X-Two", "a"); x.getResponseHeaders().add("X-Two", "b");
            x.sendResponseHeaders(200, in.length == 0 ? -1 : in.length); x.getResponseBody().write(in); x.close();
        });
        server.createContext("/fail", x -> { x.getRequestBody().readAllBytes(); x.getResponseHeaders().add("WWW-Authenticate", "Basic realm=\"x\""); byte[] b = "{\"error\":\"wrong 漢\"}".getBytes(StandardCharsets.UTF_8); x.sendResponseHeaders(401, b.length); x.getResponseBody().write(b); x.close(); });
        server.createContext("/moved", x -> { x.getResponseHeaders().add("Location", "/echo"); x.sendResponseHeaders(302, -1); x.close(); });
        server.createContext("/cut", x -> { x.sendResponseHeaders(200, 1000); x.getResponseBody().write(new byte[10]); x.getResponseBody().flush(); x.close(); });
        CountDownLatch asked = new CountDownLatch(1), release = new CountDownLatch(1);
        server.createContext("/slow", x -> { asked.countDown(); try { release.await(20, TimeUnit.SECONDS); } catch (InterruptedException e) { } x.sendResponseHeaders(200, -1); x.close(); });
        server.setExecutor(java.util.concurrent.Executors.newCachedThreadPool()); server.start();
        String base = "http://127.0.0.1:" + server.getAddress().getPort();
        Http http = new Http();
        byte[] body = "{\"score\":5,\"name\":\"漢\"}".getBytes(StandardCharsets.UTF_8);
        for (String method : new String[] { "PUT", "POST", "DELETE" }) {
            Http.Answer a = ask(http, 1, base + "/echo", method, body, "Authorization", "Bearer x", "Content-Type", "application/json");
            check(a.status == 200 && Arrays.equals(a.body, body), method + " with a body"); check(seen.get().equals(method + " Bearer x application/json " + body.length), method + " headers: " + seen.get());
            if (method.equals("PUT")) check(a.headers.stream().filter("X-two"::equalsIgnoreCase).count() == 2, "repeated headers");
        }
        Http.Answer a = ask(http, 2, base + "/echo", "DELETE", null); check(a.status == 200 && a.body.length == 0 && seen.get().startsWith("DELETE"), "DELETE without a body");
        a = ask(http, 3, base + "/fail", "GET", null); check(a.status == 401 && new String(a.body, StandardCharsets.UTF_8).equals("{\"error\":\"wrong 漢\"}"), "an error answer keeps its body");
        a = ask(http, 3, base + "/fail", "PUT", body); check(a.status == 401 && new String(a.body, StandardCharsets.UTF_8).equals("{\"error\":\"wrong 漢\"}"), "also when a body was sent and the server asks for a login: " + a.status + " " + a.error);
        a = ask(http, 4, base + "/moved", "GET", null); check(a.status == 200 && a.url.equals(base + "/echo"), "redirect: " + a.url);
        a = ask(http, 5, base + "/cut", "GET", null); check(a.status == 0 && a.body.length == 0 && !a.error.isEmpty(), "an answer that is cut off is an error: " + a.status + " " + a.error);
        a = ask(http, 6, "http://127.0.0.1:1/", "GET", null); check(a.status == 0 && !a.error.isEmpty(), "nobody there: " + a.error);
        a = ask(http, 7, "https://not a host/", "GET", null); check(a.status == 0, "nonsense address: " + a.error);
        boolean[] answered = { false }; http.send(8, base + "/slow", "GET", new String[0], null, (i, x) -> answered[0] = true);
        check(asked.await(10, TimeUnit.SECONDS), "slow request started"); http.abort(8); Thread.sleep(300); release.countDown(); Thread.sleep(300); check(!answered[0], "an aborted request is not answered"); http.abort(99);
        server.stop(0);
    }
}
