package com.neonveins.nativetest;

/** The rotation of the phone as the browser's DeviceOrientationEvent angles (Z-X'-Y'' order, degrees). No Android code runs here, so tests/ can use it. */
final class Orientation {
    private Orientation() { }

    /** @param r a 3 x 3 rotation matrix by rows, device to world, as SensorManager.getRotationMatrixFromVector gives it
     *  @return alpha 0..360, beta -180..180, gamma -90..90 */
    static double[] angles(float[] r) {
        double alpha, beta, gamma;
        if (r[8] > 0) {                 // cos(beta) > 0
            alpha = Math.atan2(-r[1], r[4]);
            beta = Math.asin(clamp(r[7]));
            gamma = Math.atan2(-r[6], r[8]);
        } else if (r[8] < 0) {          // cos(beta) < 0: the screen faces down
            alpha = Math.atan2(r[1], -r[4]);
            beta = -Math.asin(clamp(r[7]));
            beta += beta >= 0 ? -Math.PI : Math.PI;
            gamma = Math.atan2(r[6], -r[8]);
        } else if (r[6] > 0) {          // gamma is exactly -90
            alpha = Math.atan2(-r[1], r[4]);
            beta = Math.asin(clamp(r[7]));
            gamma = -Math.PI / 2;
        } else if (r[6] < 0) {
            alpha = Math.atan2(r[1], -r[4]);
            beta = -Math.asin(clamp(r[7]));
            beta += beta >= 0 ? -Math.PI : Math.PI;
            gamma = -Math.PI / 2;
        } else {                        // beta is exactly +-90: alpha and gamma turn about the same axis
            alpha = Math.atan2(r[3], r[0]);
            beta = r[7] > 0 ? Math.PI / 2 : -Math.PI / 2;
            gamma = 0;
        }
        if (alpha < 0) alpha += 2 * Math.PI;
        return new double[] { Math.toDegrees(alpha), Math.toDegrees(beta), Math.toDegrees(gamma) };
    }

    private static double clamp(double v) { return Math.max(-1, Math.min(1, v)); }
}
