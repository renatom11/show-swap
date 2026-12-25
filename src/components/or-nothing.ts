import type { ComponentType } from "react";

const Nothing = () => null;
/**
 * For what a page loads after itself without being asked, with next/dynamic: when the signal goes before it is here, the page stays without it.
 * Otherwise the whole page breaks for want of an extra, and with it whatever it was just saying ("Hold asked").
 */
export const orNothing = <P>(load: () => Promise<ComponentType<P>>) => () => load().catch((): ComponentType<P> => Nothing);
