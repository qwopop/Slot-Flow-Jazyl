"use client";

import { useEffect } from "react";
import { captureAttribution, trackEvent } from "@/lib/attribution";

/** Records the landing view once per browser session, with the UTM parameters of the visit. Renders nothing. */
export function Attribution() {
  useEffect(() => {
    captureAttribution();
    try {
      if (sessionStorage.getItem("sf_lv")) return;
      sessionStorage.setItem("sf_lv", "1");
    } catch {
      /* count it anyway */
    }
    trackEvent("landing_view");
  }, []);
  return null;
}
