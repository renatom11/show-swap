import { expect, it } from "vitest";
import { isSmallTalk } from "./small-talk";

it.each(["Thanks, see you!", "Thank you so much!", "You’re welcome", "Hi!", "Have a great day 🙂", "No problem, see you tomorrow", "OK", "👍", "Thanks for stopping by!"])("is small talk: %s", (t) => { expect(isSmallTalk(t)).toBe(true); });
it.each(["Yes", "Tomorrow.", "40 business days.", "Thanks, it is $40", "See you at 3", "Hi, yes I still have it", "Thanks, booth B1", "See you tomorrow?", "Sorry, sold", "No"])("is an answer: %s", (t) => { expect(isSmallTalk(t)).toBe(false); });
