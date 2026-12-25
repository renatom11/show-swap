/** Every tap that sends something carries an id of its own in this header. */
export const TAP_HEADER = "x-tap";
/** Said to the window when the server has answered a tap, but for the kinds that the phone keeps by itself: its copy may be old now. */
export const TAPPED = "showswap:tapped";
/** Said to the window when the server has answered a question about a tap: there is signal again. */
export const SIGNAL = "showswap:signal";
