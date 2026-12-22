package com.neonveins.nativetest;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** The network behind fetch(): every method, request bodies, the body of error answers, cancelling. No Android code runs here, so tests/ can use it. */
final class Http {
    static final class Answer {
        int status;                  // 0: no answer at all, see error
        String statusText = "", url = "", error = "";
        final List<String> headers = new ArrayList<>(); // name, value, name, value ...
        byte[] body = new byte[0];
    }
    interface Done { void done(int id, Answer answer); }

    private static final int CONNECT_MS = 15000, READ_MS = 60000, MAX_BODY = 64 * 1024 * 1024;

    private static final class Pending { volatile HttpURLConnection connection; volatile boolean aborted; }
    private final Map<Integer, Pending> pending = new ConcurrentHashMap<>();
    private final ExecutorService threads = Executors.newFixedThreadPool(4, r -> { Thread t = new Thread(r, "nv-http"); t.setDaemon(true); return t; });

    /** @param headers name, value, name, value ... */
    void send(int id, String url, String method, String[] headers, byte[] body, Done done) {
        Pending p = new Pending();
        pending.put(id, p);
        threads.execute(() -> {
            Answer a = p.aborted ? null : exchange(p, url, method, headers, body);
            pending.remove(id);
            if (a != null && !p.aborted) done.done(id, a);
        });
    }

    /** The request ends as soon as possible and `done` is not called any more. */
    void abort(int id) {
        Pending p = pending.get(id);
        if (p == null) return;
        p.aborted = true;
        HttpURLConnection c = p.connection;
        if (c != null) threads.execute(c::disconnect); // may touch the network: not on the caller's thread
    }

    private static Answer exchange(Pending p, String url, String method, String[] headers, byte[] body) {
        Answer a = new Answer();
        a.url = url;
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) java.net.URI.create(url).toURL().openConnection();
            p.connection = c;
            c.setConnectTimeout(CONNECT_MS);
            c.setReadTimeout(READ_MS);
            c.setUseCaches(false);
            c.setRequestMethod(method);
            for (int i = 0; i + 1 < headers.length; i += 2) c.addRequestProperty(headers[i], headers[i + 1]);
            if (body != null) {
                c.setDoOutput(true); // not in streaming mode: with it, a 401 is an exception instead of an answer
                try (OutputStream o = c.getOutputStream()) { o.write(body); }
            }
            int status = c.getResponseCode();
            if (status < 100) throw new IOException("not an HTTP answer");
            for (int i = 0; ; i++) {
                String k = c.getHeaderFieldKey(i), v = c.getHeaderField(i);
                if (v == null) break;
                if (k != null && !k.startsWith("X-Android-")) { a.headers.add(k); a.headers.add(v); }
            }
            InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in != null) a.body = readAll(in);
            long expected = c.getContentLengthLong(); // -1 when unknown, also for an answer that was unzipped on the way
            if (expected > a.body.length && !method.equals("HEAD")) throw new IOException("the answer was cut off after " + a.body.length + " of " + expected + " bytes");
            a.statusText = c.getResponseMessage() == null ? "" : c.getResponseMessage();
            a.url = c.getURL().toString(); // after redirects
            a.status = status;             // last: only a complete answer counts
        } catch (Exception e) {
            a.status = 0;
            a.headers.clear();
            a.body = new byte[0];
            a.error = e.getClass().getSimpleName() + (e.getMessage() == null ? "" : ": " + e.getMessage());
        } finally {
            if (c != null) c.disconnect();
        }
        return a;
    }

    private static byte[] readAll(InputStream in) throws IOException {
        try (InputStream i = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[32768];
            int n;
            while ((n = i.read(buf)) >= 0) {
                out.write(buf, 0, n);
                if (out.size() > MAX_BODY) throw new IOException("the answer is larger than 64 MB");
            }
            return out.toByteArray();
        }
    }
}
