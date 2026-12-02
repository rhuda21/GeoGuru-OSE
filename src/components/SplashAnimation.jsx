/**
 * Animated splash: a globe with three pins dropping onto it.
 */
import { useEffect, useRef, useState } from "react";

const SPLASH_CANVAS = 1080;

const SPLASH_CENTER_X = 540;

const SPLASH_CENTER_Y = 524;

const SPLASH_PIN_SPREAD = 332;

const SPLASH_PINS = [
  {
    ox: -0.4,
    oy: -0.42,
    s: 1.16,
    fx: -640,
    fy: -560,
    tilt: -40,
  },
  {
    ox: 0.62,
    oy: -0.14,
    s: 0.74,
    fx: 720,
    fy: -520,
    tilt: 34,
  },
  {
    ox: 0.1,
    oy: 0.4,
    s: 1.02,
    fx: -240,
    fy: -820,
    tilt: -18,
  },
];

const clamp01 = (x) => {
  if (x < 0) {
    return 0;
  }
  if (x > 1) {
    return 1;
  }
  return x;
};

const easeOutCubic = (t) => 1 - (1 - t) ** 3;

const easeInQuad = (t) => t * t;

export function SplashAnimation({ size }) {
  const [elapsed, setElapsed] = useState(0);
  const rafRef = useRef(0);
  useEffect(() => {
    const startTime = performance.now();
    const tick = (now) => {
      setElapsed((now - startTime) / 1000);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);
  const isIntro = elapsed < 2.2;
  const phase = isIntro ? elapsed / 2.2 : ((elapsed - 2.2) % 1.8) / 1.8;
  const bob = Math.sin(2 * Math.PI * 1 * phase);
  const pinElements = SPLASH_PINS.map((pin, index) => {
    const anchor = ((p) => ({
      x: SPLASH_CENTER_X + p.ox * SPLASH_PIN_SPREAD,
      y: SPLASH_CENTER_Y + p.oy * SPLASH_PIN_SPREAD,
    }))(pin);
    let dropT = null;
    let squashT = null;
    let rippleT = null;
    if (isIntro) {
      const dropDuration = 0.3;
      const dropStart = 0.04 + index * 0.13;
      const dropProgress = (phase - dropStart) / dropDuration;
      if (dropProgress <= 0) {
        return null;
      }
      const afterLanding = phase - (dropStart + dropDuration);
      dropT = dropProgress < 1 ? dropProgress : null;
      squashT = dropProgress >= 1 ? afterLanding / 0.34 : null;
      rippleT = dropProgress >= 1 ? clamp01(afterLanding / 0.26) : null;
    } else {
      const rippleProgress = (phase - (0.12 + 0.13 * index)) / 0.3;
      rippleT = rippleProgress > 0 && rippleProgress < 1 ? rippleProgress : null;
    }
    const drop =
      dropT != null
        ? ((t, pinDef, target) => {
            const progress = clamp01(t);
            const startX = target.x + pinDef.fx;
            const startY = target.y + pinDef.fy;
            return {
              x: startX + (target.x - startX) * easeOutCubic(progress),
              y:
                startY +
                (target.y - startY) * easeInQuad(progress) -
                190 * Math.sin(Math.PI * progress),
              rot: pinDef.tilt * (1 - easeOutCubic(progress)),
              scale: 0.66 + 0.34 * easeOutCubic(progress),
            };
          })(dropT, pin, anchor)
        : null;
    const squash =
      squashT != null
        ? ((t) => {
            const decay = Math.exp(-6.5 * t);
            const wobble = Math.cos(9 * t);
            return {
              sx: 1 + 0.24 * decay * wobble,
              sy: 1 - 0.3 * decay * wobble,
              rot: 7 * decay * Math.sin(9 * t),
            };
          })(squashT)
        : {
            sx: 1,
            sy: 1,
            rot: 0,
          };
    const pinX = drop ? drop.x : anchor.x;
    const pinY = drop ? drop.y : anchor.y;
    const pinScale = pin.s * (drop ? drop.scale : 1);
    const pinRotation = (drop ? drop.rot : 0) + squash.rot;
    const opacity = drop ? 0.3 * easeInQuad(clamp01(dropT)) : 0.3;
    const shadowScale = (drop ? 1.9 - 0.9 * easeInQuad(clamp01(dropT)) : 1) * pin.s;
    const rippleSize =
      rippleT != null && rippleT > 0 && rippleT < 1 ? 24 + 230 * easeOutCubic(rippleT) : 0;
    return (
      <div
        key={index}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: anchor.x - 62 * shadowScale,
            top: anchor.y - 12 * shadowScale,
            width: 124 * shadowScale,
            height: 30 * shadowScale,
            borderRadius: "50%",
            background: "radial-gradient(closest-side, rgba(10,40,70,0.55), rgba(10,40,70,0))",
            opacity,
          }}
        />
        {rippleSize > 0 && (
          <div
            style={{
              position: "absolute",
              left: anchor.x - rippleSize / 2,
              top: anchor.y - rippleSize / 4,
              width: rippleSize,
              height: rippleSize / 2,
              border: "5px solid rgba(226,32,40,1)",
              borderRadius: "50%",
              opacity: 0.5 * (1 - rippleT) ** 1.5,
            }}
          />
        )}
        <img
          src={`/images/splash/pin-icon.png`}
          alt=""
          draggable={false}
          style={{
            position: "absolute",
            left: pinX - (162 * pinScale) / 2,
            top: pinY - 216 * pinScale,
            width: 162 * pinScale,
            height: 216 * pinScale,
            transform: `translateZ(0) rotate(${pinRotation}deg) scale(${squash.sx}, ${squash.sy})`,
            transformOrigin: "50% 100%",
            filter: "drop-shadow(0 8px 12px rgba(120,10,18,0.28))",
          }}
        />
      </div>
    );
  });
  return (
    <div
      style={{
        position: "relative",
        width: size,
        height: size,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: SPLASH_CANVAS,
          height: SPLASH_CANVAS,
          transform: `translate(-50%,-50%) scale(${size / SPLASH_CANVAS})`,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            transform: `translateY(${-10 * bob}px) rotate(${1.2 * bob}deg) scale(${1 + 0.008 * bob})`,
            transformOrigin: `${SPLASH_CENTER_X}px ${SPLASH_CENTER_Y}px`,
          }}
        >
          <img
            src={`/images/splash/globe-icon.png`}
            alt=""
            draggable={false}
            style={{
              position: "absolute",
              left: SPLASH_CENTER_X - 350,
              top: SPLASH_CENTER_Y - 348.5,
              width: 700,
              height: 697,
              filter: "drop-shadow(0 26px 34px rgba(12,40,70,0.20))",
            }}
          />
          {pinElements}
        </div>
      </div>
    </div>
  );
}
