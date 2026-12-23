// Hard limits on an uploaded file. Parsing is synchronous on the server, so a file over a limit is refused early.
export const MAX_COLUMNS = 200;
export const MAX_ROWS = 50_000;
export const MAX_CELLS = 2_500_000; // rows x columns: 50 columns at the row limit
export const MAX_HEADING_CHARS = 200;
