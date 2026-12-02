/**
 * 3D globe for the Globle game (react-globe.gl). Colours guessed countries by distance and flies the camera to each guess.
 */
import { useEffect, useMemo, useRef } from "react";
import Globe from "react-globe.gl";
import earthDayTexture from "../assets/earth-day.webp";
import earthNightTexture from "../assets/earth-night.webp";
import territoryFeatures from "../data/territories.json";
import { getCountryCenter, getHeatColor } from "../game/logic.js";
function getCameraForCountry(country) {
  const [west, south, east, north] = country.bbox;
  if (Math.abs(east - west) > 180) {
    const center = getCountryCenter(country);
    return {
      lat: center.lat,
      lng: center.lon,
      altitude: 1.2,
    };
  }
  const extent = ((c) => {
    const [w, s, e, n] = c.bbox;
    const latSpan = Math.abs(n - s);
    const midLat = (s + n) / 2;
    const lngSpan = Math.abs(e - w) * Math.cos((midLat * Math.PI) / 180);
    return Math.max(latSpan, lngSpan);
  })(country);
  return {
    lat: (south + north) / 2,
    lng: (west + east) / 2,
    altitude: Math.min(1.5, Math.max(0.13, extent / 25)),
  };
}
export default function GlobeView({ guesses, dark, focus, size }) {
  const globeRef = useRef(null);
  const containerRef = useRef(null);
  const polygons = useMemo(() => {
    const heatByName = {};
    guesses.forEach((guess) => {
      heatByName[guess.n] = guess.heat;
    });
    const territories = territoryFeatures.filter((territoryFeature) =>
      guesses.some((guess) => guess.n === territoryFeature.properties.SOVEREIGNT),
    );
    return {
      list: [...guesses.map((g) => g.country), ...territories],
      colour: (feature) => {
        if (feature.properties.TYPE === "Territory") {
          return "#BBBBBB";
        }
        return heatByName[feature.properties.NAME] || getHeatColor(20000);
      },
    };
  }, [guesses]);
  function flyTo(pov) {
    const globe = globeRef.current;
    if (!globe) {
      return;
    }
    globe.controls().autoRotate = false;
    globe.pointOfView(pov, 250);
  }
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe) {
      return;
    }
    const controls = globe.controls();
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1;
    const introTimer = setTimeout(() => {
      globeRef.current?.pointOfView({
        lat: 0,
        lng: 0,
        altitude: 1.5,
      });
    }, 400);
    const stopRotation = () => {
      controls.autoRotate = false;
    };
    const container = containerRef.current;
    container.addEventListener("mouseup", stopRotation);
    container.addEventListener("touchend", stopRotation);
    return () => {
      clearTimeout(introTimer);
      container.removeEventListener("mouseup", stopRotation);
      container.removeEventListener("touchend", stopRotation);
    };
  }, []);
  const lastGuessName = guesses.length ? guesses[guesses.length - 1].n : "";
  useEffect(() => {
    if (!lastGuessName) {
      return;
    }
    flyTo(getCameraForCountry(guesses[guesses.length - 1].country));
  }, [lastGuessName]);
  useEffect(() => {
    if (!focus) {
      return;
    }
    const match = guesses.find((guess) => guess.n === focus.name);
    if (match) {
      flyTo(getCameraForCountry(match.country));
    }
  }, [focus && focus.k]);
  return (
    <div
      ref={containerRef}
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        overflow: "hidden",
        position: "relative",
        boxShadow: "0 14px 30px rgba(62,100,205,.35), inset 0 0 0 0 transparent",
        clipPath: `circle(${size / 2}px at ${size / 2}px ${size / 2}px)`,
      }}
    >
      <Globe
        ref={globeRef}
        width={size}
        height={size}
        backgroundColor="rgba(0,0,0,0)"
        globeImageUrl={dark ? earthNightTexture : earthDayTexture}
        polygonsData={polygons.list}
        polygonCapColor={(feature) => polygons.colour(feature)}
        polygonSideColor={() => "rgba(0,0,0,.12)"}
        polygonStrokeColor={() => "rgba(0,0,0,.25)"}
        polygonAltitude={0.008}
        polygonLabel={(feature) =>
          `<b style="font-family:Nunito,sans-serif">${feature.properties.ADMIN}</b>`
        }
        polygonsTransitionDuration={300}
        atmosphereColor={dark ? "#5B4FA8" : "#7FB2F8"}
        atmosphereAltitude={0.12}
      />
    </div>
  );
}
