/**
 * What a person typed, or an app exported, without the characters nobody can see and typed on purpose: control characters, and signs that turn the
 * text around them, so that a name could read as another one. Line breaks, tabs, and what holds an emoji together (U+200D) stay.
 * Everything read from a form goes through here (str, text and formText), and so does every import (clean). Not a password: that has to stay as it was.
 */
export const plainText = (s: string): string => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, "");
