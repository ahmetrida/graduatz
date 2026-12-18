import { useEffect, useState } from "react";
import { features, type Feature } from "../domain/selection";

export const footerRoutes = {
  "/request-programme": "Request a Programme",
  "/report-issue": "Report an Issue",
  "/privacy": "Privacy",
} as const;
export type FooterPath = keyof typeof footerRoutes;

export function featurePath(feature: Feature) {
  return "/" + feature.toLowerCase();
}

function locationState() {
  const path = location.pathname;
  const footer = Object.hasOwn(footerRoutes, path) ? path as FooterPath : null;
  const paper = path.startsWith("/pyqs/paper/") ? path.slice("/pyqs/paper/".length) : null;
  const feature = paper !== null ? "PYQs" : features.find(name => featurePath(name) === path)
    ?? (footer && features.find(name => name === history.state?.origin)) ?? "Result";
  return { feature, footer, paper, destination: !footer && history.state?.destination === true };
}

export function useRoute() {
  const [route, setRoute] = useState(locationState);
  useEffect(() => {
    function sync() {
      setRoute(locationState());
    }
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  function navigate(path: string, destination = false, focus = true) {
    if (location.pathname !== path || destination !== route.destination) {
      history.pushState({ origin: route.feature, destination }, "", path);
    }
    setRoute(locationState());
    if (focus) {
      window.scrollTo(0, 0);
      if (Object.hasOwn(footerRoutes, path)) return;
      requestAnimationFrame(() => {
        const heading = document.querySelector<HTMLElement>("main h1");
        if (!heading) return;
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
        heading.onblur = () => heading.removeAttribute("tabindex");
      });
    }
  }

  // A reload without saved choices can leave a destination flag on the selection form.
  function resumeSelection() {
    history.replaceState({ ...history.state, destination: false }, "");
    setRoute(locationState());
  }

  return { route, navigate, resumeSelection };
}
