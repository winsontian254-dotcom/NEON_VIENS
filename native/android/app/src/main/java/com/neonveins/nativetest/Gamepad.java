package com.neonveins.nativetest;

import android.view.KeyEvent;
import android.view.MotionEvent;

/** One controller, translated to the browser's "standard" gamepad (17 buttons, 4 axes). No Android code runs here, so tests/ can use it. */
final class Gamepad {
    /** What the device reports about an axis. */
    static final class Range {
        final float min, max, flat;
        Range(float min, float max, float flat) { this.min = min; this.max = max; this.flat = flat; }
    }
    interface Ranges { Range get(int axis); }   // null when the device does not have the axis
    interface Values { float get(int axis); }

    static final int LT = 6, RT = 7, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;

    final float[] buttons = new float[17], axes = new float[4];
    private final float[] keys = new float[17], analog = new float[17];
    private final Range[] stick = new Range[4];
    private final int[] stickAxis = new int[4];
    private final int leftTrigger, rightTrigger;
    private final Range leftRange, rightRange;
    private final boolean hat;

    Gamepad(Ranges ranges) {
        Range z = ranges.get(MotionEvent.AXIS_Z), rz = ranges.get(MotionEvent.AXIS_RZ);
        Range rx = ranges.get(MotionEvent.AXIS_RX), ry = ranges.get(MotionEvent.AXIS_RY);
        boolean lt = ranges.get(MotionEvent.AXIS_LTRIGGER) != null, brake = ranges.get(MotionEvent.AXIS_BRAKE) != null;
        // The right stick is Z / RZ on nearly every Android controller. Some drivers put it on RX / RY and the triggers on Z / RZ:
        // those have both pairs and no other trigger axes.
        boolean onR = rx != null && ry != null && (z == null || rz == null || !lt && !brake);
        stickAxis[0] = MotionEvent.AXIS_X; stickAxis[1] = MotionEvent.AXIS_Y;
        stickAxis[2] = onR ? MotionEvent.AXIS_RX : MotionEvent.AXIS_Z; stickAxis[3] = onR ? MotionEvent.AXIS_RY : MotionEvent.AXIS_RZ;
        for (int i = 0; i < 4; i++) stick[i] = ranges.get(stickAxis[i]);
        leftTrigger = lt ? MotionEvent.AXIS_LTRIGGER : brake ? MotionEvent.AXIS_BRAKE : onR && z != null ? MotionEvent.AXIS_Z : -1;
        rightTrigger = ranges.get(MotionEvent.AXIS_RTRIGGER) != null ? MotionEvent.AXIS_RTRIGGER : ranges.get(MotionEvent.AXIS_GAS) != null ? MotionEvent.AXIS_GAS : onR && rz != null ? MotionEvent.AXIS_RZ : -1;
        leftRange = leftTrigger < 0 ? null : ranges.get(leftTrigger);
        rightRange = rightTrigger < 0 ? null : ranges.get(rightTrigger);
        hat = ranges.get(MotionEvent.AXIS_HAT_X) != null;
    }

    /** Index in the standard layout, or -1 when the key is not a controller button. */
    static int button(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_BUTTON_A: return 0;
            case KeyEvent.KEYCODE_BUTTON_B: return 1;
            case KeyEvent.KEYCODE_BUTTON_X: return 2;
            case KeyEvent.KEYCODE_BUTTON_Y: return 3;
            case KeyEvent.KEYCODE_BUTTON_L1: return 4;
            case KeyEvent.KEYCODE_BUTTON_R1: return 5;
            case KeyEvent.KEYCODE_BUTTON_L2: return LT;
            case KeyEvent.KEYCODE_BUTTON_R2: return RT;
            case KeyEvent.KEYCODE_BUTTON_SELECT: return 8;
            case KeyEvent.KEYCODE_BUTTON_START: return 9;
            case KeyEvent.KEYCODE_BUTTON_THUMBL: return 10;
            case KeyEvent.KEYCODE_BUTTON_THUMBR: return 11;
            case KeyEvent.KEYCODE_DPAD_UP: return UP;
            case KeyEvent.KEYCODE_DPAD_DOWN: return DOWN;
            case KeyEvent.KEYCODE_DPAD_LEFT: return LEFT;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return RIGHT;
            case KeyEvent.KEYCODE_BUTTON_MODE: return 16;
            default: return -1;
        }
    }

    boolean key(int keyCode, boolean down) {
        int i = button(keyCode);
        if (i < 0) return false;
        keys[i] = down ? 1 : 0;
        combine();
        return true;
    }

    void motion(Values v) {
        for (int i = 0; i < 4; i++) axes[i] = stick[i] == null ? 0 : centred(v.get(stickAxis[i]), stick[i]);
        if (leftRange != null) analog[LT] = pressed(v.get(leftTrigger), leftRange);
        if (rightRange != null) analog[RT] = pressed(v.get(rightTrigger), rightRange);
        if (hat) {
            float x = v.get(MotionEvent.AXIS_HAT_X), y = v.get(MotionEvent.AXIS_HAT_Y);
            analog[LEFT] = x < -.5f ? 1 : 0; analog[RIGHT] = x > .5f ? 1 : 0;
            analog[UP] = y < -.5f ? 1 : 0; analog[DOWN] = y > .5f ? 1 : 0;
        }
        combine();
    }

    /** Everything released: the app lost the focus and will not see the releases. */
    void release() {
        java.util.Arrays.fill(keys, 0); java.util.Arrays.fill(analog, 0); java.util.Arrays.fill(axes, 0);
        combine();
    }

    private void combine() { for (int i = 0; i < buttons.length; i++) buttons[i] = Math.max(keys[i], analog[i]); } // triggers report both a key and an axis

    /** -1..1 with the device's own dead zone taken out. */
    private static float centred(float v, Range r) {
        float mid = (r.min + r.max) / 2, half = (r.max - r.min) / 2;
        if (half <= 0 || Math.abs(v - mid) <= r.flat) return 0;
        return Math.max(-1, Math.min(1, (v - mid) / half));
    }

    /** 0..1: some triggers rest at -1. */
    private static float pressed(float v, Range r) {
        float span = r.max - r.min;
        if (span <= 0 || v - r.min <= r.flat) return 0;
        return Math.max(0, Math.min(1, (v - r.min) / span));
    }
}
