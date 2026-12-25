# What the apps write

Looked up 24 December 2026 on public pages, without an account. "Real file" is an export somebody published. Where nothing was found it
says so: do not fill a gap with a guess. Order of the columns does not matter to the importer, spelling does.

| App | Headings | Where seen | How sure |
|---|---|---|---|
| Collectr (2025) | Portfolio Name, Category, Set, Product Name, Card Number, Rarity, Variance, Grade, Card Condition, Average Cost Paid, Quantity, Market Price (As of 2025-05-08), Watchlist, Date Added | Real file, github.com/valuetrainerpro/valuetrainerpro `export.csv` | High |
| Collectr (2026) | The same, with Price Override after Market Price and Notes at the end. Export needs PRO | Real file of Aug 2026, github.com/ojandali93/truepoint-server `fixtures/export (1).csv` | High |
| TCGplayer app | Quantity, Name, Simple Name, Set, Card Number, Set Code, Printing, Condition, Language, Rarity, Product ID, SKU, Price, Price Each | Real file, github.com/pmerrild/ptcg_collection | High |
| TCGplayer seller | TCGplayer Id, Product Line, Set Name, Product Name, Title, Number, Rarity, Condition, TCG Market Price, TCG Direct Low, TCG Low Price With Shipping, TCG Low Price, Total Quantity, Add to Quantity, TCG Marketplace Price, Photo URL | Search result of magic-sorter.com and help.tcgplayer.com; pages not opened | Medium |
| PriceCharting | id, product-name, console-name, price-in-pennies, include-string, condition-string, sku, notes, cost-basis-in-pennies, quantity, date-entered, date-purchased, grading-company, grading-cert-id, folder | Real file of Aug 2026, github.com/lootlabs412/loot-labs | High |
| Dragon Shield | A line `"sep=,"`, then Folder Name, Quantity, Trade Quantity, Card Name, Set Code, Set Name, Card Number, Condition, Printing, Language, Price Bought, Date Bought, LOW, MID, MARKET | Several converters on GitHub that agree | High |
| Sorted | List Type, List Name, Collection, Format, Board, Quantity, Card Name, Set Code, Set Name, Card Number, Condition, Printing, Rarity, Language, Price Bought, Date Bought, Parent List Type, Parent List Name, Current Price (tcgplayer_marketsellprice), two cover images | Real file, github.com/sinus0486/card-collection-tracker | High |
| TCG Collector | TCG region, Expansion, Card number, Card number sorting order, Card name, Rarity, Card variant, Card language, Card condition, Note, Quantity | Real file, github.com/shiftregister-vg/card-craft | High |
| ManaBox | Name, Set code, Set name, Collector number, Foil, Rarity, Quantity, ManaBox ID, Scryfall ID, Purchase price, Misprint, Altered, Condition, Language, Purchase price currency | Forum posts and converters that agree | Good |
| Moxfield | Count, Tradelist Count, Name, Edition, Condition, Language, Foil, Tags, Last Modified, Collector Number, Alter, Proxy, Purchase Price | Its help text, quoted on Codidact | Good |
| Deckbox | Count, Tradelist Count, Name, Edition, Card Number, Condition, Language, Foil, Signed, Artist Proof, Altered Art, Misprint, Promo, Textless, My Price | Forum posts that agree | Good |
| Card Ladder, upload template | Date Purchased, Quantity, Player, Year, Set, Variation, Number, Category, Condition, Investment, Estimated Value, Ladder ID, Date Sold, Sold Price, Notes | Search result of cardladder.zendesk.com 11942281221783 | Medium |
| Card Ladder, export | Only "Subject" and "Current Value" are named by a third party (pcvaults.com) | | **Not confirmed** |
| eBay active listings | Item number, Title, Variation details, Custom label (SKU), Available quantity, Format, Currency, Start price, …, Current price, Sold quantity, … | Posts in eBay's community, some years old | Medium |
| Ludex | Year, Classification, Series, Set, Card Name, Card Number, Parallel, Grader, Grade Value | help.ludex.com; two articles disagree | Medium |
| Rare Candy | Sources disagree on whether an export exists | | **Not confirmed** |
| CollX, Market Movers, PSA "My Inventory" | An export exists, its headings were not found | | **Not confirmed** |
| Alt, Beckett, Pokellector | No export found | support.alt.xyz 9213547, forum posts | None |

Traps in the real files: PriceCharting counts in pennies and its condition is always "Normal wear"; TCGplayer's "Price" is for all the
copies together; TCG Collector's "region" is a language, not a category; Collectr's market price can have four decimals, and its heading says the day.

A shop's own spreadsheet: a condition under "Grade" ("NM", "LP", "Raw NM") is the condition, "SGC 9" stays a grade. `sku` and `place` (Loc,
Location, Bin, Case) go to `shop_marks`, which only the owner and whoever helps at their table read. A bare
"12" under "Bin" is "Bin 12"; an amount is no place, and in a column of amounts "40" is none either. A row that only says "POKEMON" or "--- hockey ---", and the
headings again, are no cards; a name alone is one. "YR" is the year, and "'89", "89" and "4" (for "04") are read as one. Columns
nothing was done with are in `ImportResult.unused`, and the check names them with the money that was left out.
