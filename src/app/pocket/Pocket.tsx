"use client";
// Only a door. The page is made on the server, and there next.config.ts gives ./none.tsx for PocketApp: if the page took PocketApp itself, the
// real one would never get into the files for the phone. From a client component the phone gets the real one and only the Worker the stand-in.
export { PocketApp } from "@/app/pocket/PocketApp";
