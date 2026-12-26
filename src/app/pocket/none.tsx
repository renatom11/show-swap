// What the Worker has in place of ./PocketApp.tsx (next.config.ts). The saved copy is on a phone, and only there does the page know which
// address it stands for: the server never draws more than this line, the same one that PocketApp begins with. So the whole saved show
// takes no room among the 3 MB. ./none.test.ts holds the two against each other.
import { Logo } from "@/components/Logo";

export const PocketApp = () => <div className="page"><Logo className="text-xl" /><p className="mt-6 text-muted">Opening the copy on this phone…</p></div>;
