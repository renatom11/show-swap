// Requests for a second pair of eyes whose doors have closed, and pictures past their time. Server only.
import { after } from "next/server";
import { tidyEyes } from "@/lib/data";

/** After the response has gone out. Safe on every page view: cheap when there is nothing to do. */
export function tidyEyesLater(): void {
  after(() => {
    try {
      tidyEyes();
    } catch (err) {
      console.error("tidying second looks failed", err);
    }
  });
}
