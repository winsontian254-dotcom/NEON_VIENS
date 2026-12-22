package com.neonveins.nativetest;

import android.content.Context;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.KeyEvent;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;

import org.json.JSONException;
import org.json.JSONObject;

/** The on-screen keyboard. It types into an invisible native text field and the game's interface shows the text, so every keyboard feature (suggestions, swiping, Chinese input) works. */
final class TextInput {
    private final EditText field;
    private final Runnable closed;
    private boolean open, quiet, entered;

    TextInput(Context context, FrameLayout parent, Runnable whenClosed) {
        closed = whenClosed;
        field = new EditText(context) {
            /** With the keyboard on screen, Back goes to the keyboard and the activity never hears of it. */
            @Override public boolean onKeyPreIme(int code, KeyEvent e) {
                if (code != KeyEvent.KEYCODE_BACK) return super.onKeyPreIme(code, e);
                if (e.getAction() == KeyEvent.ACTION_UP && !e.isCanceled()) close();
                return true;
            }
            @Override protected void onSelectionChanged(int start, int end) { super.onSelectionChanged(start, end); if (open && !quiet) send(false); }
        };
        field.setAlpha(.01f);
        field.setCursorVisible(false);
        field.setFocusable(false);
        field.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void afterTextChanged(Editable e) { if (open && !quiet) send(false); }
        });
        field.setOnEditorActionListener((v, action, event) -> {
            if (action == EditorInfo.IME_ACTION_DONE || action == EditorInfo.IME_ACTION_GO || action == EditorInfo.IME_ACTION_SEND) { entered = true; close(); entered = false; return true; }
            return false;
        });
        FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT);
        p.topMargin = -4000; // out of sight, but laid out: a field without a size gets no keyboard on some phones
        parent.addView(field, p);
    }

    boolean isOpen() { return open; }

    void open(JSONObject o) {
        int type;
        switch (o.optString("type")) {
            case "password": type = InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD; break;
            case "email": type = InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS; break;
            case "number": type = InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_SIGNED | InputType.TYPE_NUMBER_FLAG_DECIMAL; break;
            default: type = InputType.TYPE_CLASS_TEXT | (o.optBoolean("multiline") ? InputType.TYPE_TEXT_FLAG_MULTI_LINE : 0);
        }
        quiet = true;
        field.setInputType(type);
        field.setImeOptions(EditorInfo.IME_FLAG_NO_FULLSCREEN | EditorInfo.IME_FLAG_NO_EXTRACT_UI | (o.optBoolean("multiline") ? EditorInfo.IME_ACTION_NONE : EditorInfo.IME_ACTION_DONE));
        field.setHint(o.optString("hint"));
        int max = o.optInt("max");
        field.setFilters(max > 0 ? new InputFilter[] { new InputFilter.LengthFilter(max) } : new InputFilter[0]);
        apply(o);
        quiet = false;
        open = true;
        field.setFocusableInTouchMode(true);
        field.requestFocus();
        keyboard().showSoftInput(field, 0);
    }

    void set(JSONObject o) { quiet = true; apply(o); quiet = false; }

    private void apply(JSONObject o) {
        String value = o.optString("value");
        if (!value.contentEquals(field.getText())) field.setText(value);
        int n = field.length(), start = o.optInt("start", -1), end = o.optInt("end", -1);
        field.setSelection(start < 0 ? n : Math.min(start, n), end < 0 ? n : Math.min(Math.max(start, end), n));
    }

    void close() {
        if (!open) return;
        open = false;
        send(true);
        keyboard().hideSoftInputFromWindow(field.getWindowToken(), 0);
        field.clearFocus();
        field.setFocusable(false);
        closed.run();
    }

    private InputMethodManager keyboard() { return (InputMethodManager) field.getContext().getSystemService(Context.INPUT_METHOD_SERVICE); }

    private void send(boolean done) {
        try {
            Native.emit("text", new JSONObject().put("value", field.getText().toString()).put("start", field.getSelectionStart()).put("end", field.getSelectionEnd()).put("done", done).put("enter", entered).toString(), null);
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }
}
