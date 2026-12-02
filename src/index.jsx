/**
 * Entry point: mounts the app inside an error boundary.
 */
import "@fontsource/nunito/400.css";
import "@fontsource/nunito/600.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "@fontsource/nunito/900.css";
import "@fontsource/baloo-2/600.css";
import "@fontsource/baloo-2/700.css";
import "@fontsource/baloo-2/800.css";
import "./index.css";
import { StrictMode } from "react";
import ReactDOM from "react-dom";
import GeoGuruApp from "./App";
import ErrorBoundary from "./components/ErrorBoundary";

ReactDOM.render(
  <StrictMode>
    <ErrorBoundary>
      <GeoGuruApp />
    </ErrorBoundary>
  </StrictMode>,
  document.getElementById("root"),
);
