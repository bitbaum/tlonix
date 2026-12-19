// Generated from the uniform contract (worlds/lib/assemble.js) by tools/build.mjs. Do not edit by hand.
// One World on the desktop: set fragmentShader to "<id>.frag.qsb", uSky to the sky behind it (a
// ShaderEffectSource), uBake to the World's bake (or to any texture when it has none), and call
// apply(SkyState.uniformsFrom(state, { aspect, fov, horizon })) when the sky's state changes.
import QtQuick

ShaderEffect {
    property vector2d uResolution: Qt.vector2d(width, height)    // frame size in pixels
    property real uTime: 0    // seconds, slow clock; frozen for stills
    property real uSeed: 0    // 0..1, constant for one day (and one World)
    property real uTier: 2    // quality tier: 0 low, 1 mid, 2 high
    property real uHorizon: 0    // height of the horizon in the frame, 0 bottom .. 1 top
    property real uFov: 0    // tan of half the vertical field of view of the standard camera
    property real uAspect: width / Math.max(1, height)    // width / height
    property vector3d uSunDir: Qt.vector3d(0, 0, 0)    // unit vector to the sun (x right, y up, z into the screen)
    property vector3d uMoonDir: Qt.vector3d(0, 0, 0)    // unit vector to the Moon
    property vector3d uKeyDir: Qt.vector3d(0, 0, 0)    // unit vector to the dominant light: sun by day, Moon by night
    property vector3d uSunColor: Qt.vector3d(0, 0, 0)    // direct sunlight, linear RGB times intensity; 0 once it has set
    property vector3d uMoonColor: Qt.vector3d(0, 0, 0)    // direct moonlight, linear RGB times intensity (eye-adapted)
    property vector3d uKeyColor: Qt.vector3d(0, 0, 0)    // the dominant light's colour times intensity
    property vector3d uAmbient: Qt.vector3d(0, 0, 0)    // light from the whole sky dome, linear
    property vector3d uSkyZenith: Qt.vector3d(0, 0, 0)    // sky colour overhead, linear
    property vector3d uSkyHorizon: Qt.vector3d(0, 0, 0)    // sky colour at the horizon, linear: what distance fades into
    property vector3d uSunGlow: Qt.vector3d(0, 0, 0)    // the warm glow around the sun's azimuth at low sun, linear
    property real uSunElev: 0    // the sun's elevation in degrees (negative below the horizon)
    property real uNight: 0    // 0 by day .. 1 in full night
    property real uMoonPhase: 0    // 0 new, 0.5 full, 1 new again
    property real uMoonIllum: 0    // the lit fraction of the Moon's disc, 0..1
    property real uCloud: 0    // cloud cover 0..1
    property real uRain: 0    // rain 0..1
    property real uSnow: 0    // snowfall 0..1
    property real uFog: 0    // fog 0..1
    property vector2d uWind: Qt.vector2d(0, 0)    // wind: x to the right, y into the screen; length 0..1
    property real uWet: 0    // how wet surfaces are, 0..1 (lingers after rain)
    property real uSnowCover: 0    // how much snow has settled, 0..1 (lingers after snowfall)
    property vector4d uPointer: Qt.vector4d(0.5, 0.5, 0, 99)    // xy pointer in frame units (0..1, y up), z 1 while present, w seconds since it moved
    property real uSkyTex: 0    // 1 when uSky holds the host's real sky, 0 when the World must use skyColor()
    property matrix4x4 uCelestial: Qt.matrix4x4()    // rotation from equatorial coordinates to view space (upper 3x3)
    property variant uSky    // the sky as it is on screen behind the World, frame-aligned, display sRGB
    property variant uBake    // this World's own bake pass (bake.frag), rendered once per seed

    function apply(u) {
        if (u.uSeed != null) uSeed = u.uSeed;
        if (u.uHorizon != null) uHorizon = u.uHorizon;
        if (u.uFov != null) uFov = u.uFov;
        if (u.uAspect != null) uAspect = u.uAspect;
        if (u.uSunDir) uSunDir = Qt.vector3d(u.uSunDir[0], u.uSunDir[1], u.uSunDir[2]);
        if (u.uMoonDir) uMoonDir = Qt.vector3d(u.uMoonDir[0], u.uMoonDir[1], u.uMoonDir[2]);
        if (u.uKeyDir) uKeyDir = Qt.vector3d(u.uKeyDir[0], u.uKeyDir[1], u.uKeyDir[2]);
        if (u.uSunColor) uSunColor = Qt.vector3d(u.uSunColor[0], u.uSunColor[1], u.uSunColor[2]);
        if (u.uMoonColor) uMoonColor = Qt.vector3d(u.uMoonColor[0], u.uMoonColor[1], u.uMoonColor[2]);
        if (u.uKeyColor) uKeyColor = Qt.vector3d(u.uKeyColor[0], u.uKeyColor[1], u.uKeyColor[2]);
        if (u.uAmbient) uAmbient = Qt.vector3d(u.uAmbient[0], u.uAmbient[1], u.uAmbient[2]);
        if (u.uSkyZenith) uSkyZenith = Qt.vector3d(u.uSkyZenith[0], u.uSkyZenith[1], u.uSkyZenith[2]);
        if (u.uSkyHorizon) uSkyHorizon = Qt.vector3d(u.uSkyHorizon[0], u.uSkyHorizon[1], u.uSkyHorizon[2]);
        if (u.uSunGlow) uSunGlow = Qt.vector3d(u.uSunGlow[0], u.uSunGlow[1], u.uSunGlow[2]);
        if (u.uSunElev != null) uSunElev = u.uSunElev;
        if (u.uNight != null) uNight = u.uNight;
        if (u.uMoonPhase != null) uMoonPhase = u.uMoonPhase;
        if (u.uMoonIllum != null) uMoonIllum = u.uMoonIllum;
        if (u.uCloud != null) uCloud = u.uCloud;
        if (u.uRain != null) uRain = u.uRain;
        if (u.uSnow != null) uSnow = u.uSnow;
        if (u.uFog != null) uFog = u.uFog;
        if (u.uWind) uWind = Qt.vector2d(u.uWind[0], u.uWind[1]);
        if (u.uWet != null) uWet = u.uWet;
        if (u.uSnowCover != null) uSnowCover = u.uSnowCover;
        if (u.uCelestial) { const m = u.uCelestial; uCelestial = Qt.matrix4x4(m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14], m[3], m[7], m[11], m[15]); }
    }
}
