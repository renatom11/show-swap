// The restrooms, the food, the stage and the like as somewhere to walk to or from. In a route they stand where a booth's label would: "@food",
// which no booth can be called (cleanLabel in src/lib/floormap).
import { LANDMARK_LABEL, type LandmarkKind } from "@/lib/floormap";

export const spotOf = (kind: LandmarkKind): string => `@${kind}`;
export const kindOf = (label: string): LandmarkKind | null => (label.startsWith("@") ? (label.slice(1) as LandmarkKind) : null);
/** In the middle of a sentence: "the restrooms", or the booth as it is written. */
export function spotName(label: string): string {
  const kind = kindOf(label);
  return !kind ? label : kind === "grading" ? "the grading table" : `the ${LANDMARK_LABEL[kind].toLowerCase()}`;
}
export const isOrAre = (label: string) => (kindOf(label) === "restrooms" ? "are" : "is");
export const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
