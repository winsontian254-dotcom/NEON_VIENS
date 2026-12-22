package com.neonveins.nativetest;

import android.view.KeyEvent;

/** Android key codes to the browser's KeyboardEvent.code (the place on the keyboard) and .key (what it types). No Android code runs here, so tests/ can use it. */
final class KeyCodes {
    private KeyCodes() { }

    /** Linux scan code to KeyboardEvent.code: this is what a browser uses, so W A S D stay together on every keyboard layout. */
    private static final String[] SCAN = new String[128];
    /** Android key code to KeyboardEvent.code, for keys without a scan code (remote controls, injected events). */
    private static final String[] CODE = new String[200];

    private static void row(int scan, String... codes) { System.arraycopy(codes, 0, SCAN, scan, codes.length); }

    static {
        row(1, "Escape", "Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0", "Minus", "Equal", "Backspace", "Tab");
        row(16, "KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP", "BracketLeft", "BracketRight", "Enter", "ControlLeft");
        row(30, "KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon", "Quote", "Backquote", "ShiftLeft", "Backslash");
        row(44, "KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash", "ShiftRight", "NumpadMultiply", "AltLeft", "Space", "CapsLock");
        row(59, "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "NumLock", "ScrollLock");
        row(71, "Numpad7", "Numpad8", "Numpad9", "NumpadSubtract", "Numpad4", "Numpad5", "Numpad6", "NumpadAdd", "Numpad1", "Numpad2", "Numpad3", "Numpad0", "NumpadDecimal");
        row(86, "IntlBackslash", "F11", "F12");
        row(96, "NumpadEnter", "ControlRight", "NumpadDivide");
        row(100, "AltRight");
        row(102, "Home", "ArrowUp", "PageUp", "ArrowLeft", "ArrowRight", "End", "ArrowDown", "PageDown", "Insert", "Delete");
        row(125, "MetaLeft", "MetaRight", "ContextMenu");

        for (int i = 0; i < 26; i++) CODE[KeyEvent.KEYCODE_A + i] = "Key" + (char) ('A' + i);
        for (int i = 0; i < 10; i++) { CODE[KeyEvent.KEYCODE_0 + i] = "Digit" + i; CODE[KeyEvent.KEYCODE_NUMPAD_0 + i] = "Numpad" + i; }
        for (int i = 0; i < 12; i++) CODE[KeyEvent.KEYCODE_F1 + i] = "F" + (i + 1);
        CODE[KeyEvent.KEYCODE_ESCAPE] = "Escape"; CODE[KeyEvent.KEYCODE_ENTER] = "Enter"; CODE[KeyEvent.KEYCODE_NUMPAD_ENTER] = "NumpadEnter"; CODE[KeyEvent.KEYCODE_DPAD_CENTER] = "Enter";
        CODE[KeyEvent.KEYCODE_SPACE] = "Space"; CODE[KeyEvent.KEYCODE_TAB] = "Tab"; CODE[KeyEvent.KEYCODE_DEL] = "Backspace"; CODE[KeyEvent.KEYCODE_FORWARD_DEL] = "Delete";
        CODE[KeyEvent.KEYCODE_DPAD_UP] = "ArrowUp"; CODE[KeyEvent.KEYCODE_DPAD_DOWN] = "ArrowDown"; CODE[KeyEvent.KEYCODE_DPAD_LEFT] = "ArrowLeft"; CODE[KeyEvent.KEYCODE_DPAD_RIGHT] = "ArrowRight";
        CODE[KeyEvent.KEYCODE_SHIFT_LEFT] = "ShiftLeft"; CODE[KeyEvent.KEYCODE_SHIFT_RIGHT] = "ShiftRight"; CODE[KeyEvent.KEYCODE_CTRL_LEFT] = "ControlLeft"; CODE[KeyEvent.KEYCODE_CTRL_RIGHT] = "ControlRight";
        CODE[KeyEvent.KEYCODE_ALT_LEFT] = "AltLeft"; CODE[KeyEvent.KEYCODE_ALT_RIGHT] = "AltRight"; CODE[KeyEvent.KEYCODE_META_LEFT] = "MetaLeft"; CODE[KeyEvent.KEYCODE_META_RIGHT] = "MetaRight"; CODE[KeyEvent.KEYCODE_CAPS_LOCK] = "CapsLock";
        CODE[KeyEvent.KEYCODE_MINUS] = "Minus"; CODE[KeyEvent.KEYCODE_EQUALS] = "Equal"; CODE[KeyEvent.KEYCODE_LEFT_BRACKET] = "BracketLeft"; CODE[KeyEvent.KEYCODE_RIGHT_BRACKET] = "BracketRight"; CODE[KeyEvent.KEYCODE_BACKSLASH] = "Backslash";
        CODE[KeyEvent.KEYCODE_SEMICOLON] = "Semicolon"; CODE[KeyEvent.KEYCODE_APOSTROPHE] = "Quote"; CODE[KeyEvent.KEYCODE_GRAVE] = "Backquote"; CODE[KeyEvent.KEYCODE_COMMA] = "Comma"; CODE[KeyEvent.KEYCODE_PERIOD] = "Period"; CODE[KeyEvent.KEYCODE_SLASH] = "Slash";
        CODE[KeyEvent.KEYCODE_MOVE_HOME] = "Home"; CODE[KeyEvent.KEYCODE_MOVE_END] = "End"; CODE[KeyEvent.KEYCODE_PAGE_UP] = "PageUp"; CODE[KeyEvent.KEYCODE_PAGE_DOWN] = "PageDown"; CODE[KeyEvent.KEYCODE_INSERT] = "Insert";
        CODE[KeyEvent.KEYCODE_NUMPAD_ADD] = "NumpadAdd"; CODE[KeyEvent.KEYCODE_NUMPAD_SUBTRACT] = "NumpadSubtract"; CODE[KeyEvent.KEYCODE_NUMPAD_MULTIPLY] = "NumpadMultiply"; CODE[KeyEvent.KEYCODE_NUMPAD_DIVIDE] = "NumpadDivide"; CODE[KeyEvent.KEYCODE_NUMPAD_DOT] = "NumpadDecimal";
    }

    /** Null for keys the app leaves to Android (volume, power, media). */
    static String code(int keyCode, int scanCode) {
        String known = keyCode >= 0 && keyCode < CODE.length ? CODE[keyCode] : null;
        if (scanCode > 0 && scanCode < SCAN.length && SCAN[scanCode] != null && (known != null || keyCode == KeyEvent.KEYCODE_BACK && scanCode == 1)) return SCAN[scanCode]; // some keyboards send Esc as Back
        return known;
    }

    static String key(String code, int unicode) {
        if (code.startsWith("Shift")) return "Shift";
        if (code.startsWith("Control")) return "Control";
        if (code.startsWith("Alt")) return "Alt";
        if (code.startsWith("Meta")) return "Meta";
        if (code.equals("NumpadEnter")) return "Enter";
        if (code.equals("Space")) return " ";
        switch (code) { case "Enter": case "Tab": case "Escape": case "Backspace": case "Delete": return code; default: }
        if (unicode > 31 && unicode != 127) return new String(Character.toChars(unicode));
        return code;
    }
}
