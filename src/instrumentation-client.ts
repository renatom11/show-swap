import { install } from "@/components/signal/wire";

// Never in the way of a page: without it everything works as Next.js does it.
try { install(); } catch {}
