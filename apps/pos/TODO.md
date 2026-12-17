# Counter POS: to-do

Tick an item only when it is built, reviewed, tested by hand and committed.
**NEW** = found missing while making this list.

## 1. Before the one-counter pilot at PSB

### Build, in this order
- [x] 1.1 Past bills (F8): find, view, reprint marked DUPLICATE; print bills whose first print failed, even after a restart
- [x] 1.2 Hold a bill and bring it back
- [x] 1.3 Recover the unfinished bill after a power cut or crash
- [x] 1.4 Returns against the original bill, with refund and credit note; undo a return the same day (undo asked 16 Dec)
- [x] 1.5 Cancel a wrong bill the same day, keeping its number and the reason (**NEW**)
- [x] 1.6 End of day: cash, UPI and card totals, expected against counted cash
- [x] 1.36 Sales data on the counter: today, yesterday, this week, this month or any dates; sales, bills, average bill, and cash/UPI/card split (asked 15 Dec)
- [x] 1.37 Item explorer on the counter: browse and search all items with photo, barcode, price, GST and units sold; add one to the bill. Browse by category, subcategory and brand, using the same ones as Martly; also filter by veg/non-veg and price (asked 15 Dec). Stock, low and OOS filters join it with 2.15 and 2.16
- [ ] 1.38 On a real counter PC with the packaged app: pull the plug mid-bill and check the bill comes back; close the POS and open it again straight away
- [x] 1.7 Opening cash, and cash put in or taken out during the day (**NEW**)
- [x] 1.8 A scan that isn't in the list stays on the bill as a red row, and payment waits until it's billed or removed. No error sound: counters don't have speakers (decided 17 Dec; optional later) (**NEW**)
- [x] 1.9 Item not in the list: bill it with a typed name, price and GST, and keep a list to fix later (**NEW**)
- [x] 1.10 Loose items sold by weight: typed weight, e.g. 0.750 kg; a manager sets the price per kilo in Items (F5, then F3)
- [x] 1.11 MRP separate from selling price, and "You saved" on the receipt (**NEW**)
- [x] 1.12 One barcode with two MRPs (old and new stock): ask which one (**NEW**)
- [ ] 1.13 Import PSB's product list from the old `.sql`, then clean up barcodes, GST and HSN; match items to Martly products so they get a category and brand
- [ ] 1.39 Barcodes for the 1,493 of PSB's 2,652 stocked items that have none (from the `.sql`, then by scanning packs in the shop)
- [ ] 1.40 GST rates for the 737 stocked items without one; then decide whether an item with no rate may be billed at all (today it is, at 0% and marked)
- [x] 1.41 More than one barcode per item, e.g. old and new packs: F8 adds and removes them on the counter; kept through Martly loads
- [x] 1.42 A way back in when the only manager forgets their PIN (a printed recovery code, F2 on the login screen); another manager can give a new one, but with one manager only someone with access to the counter's database can (**NEW**)
- [x] 1.14 Update prices on the counter until Martly sync is ready; Item checks (F6) lists price changes, barcodes added, and items without a barcode, GST rate or photo; managers add barcodes by scanning (F8)
- [x] 1.15 Automatic daily backup to a second place, with a tested restore (**NEW**)

### Keep the counter safe
- [x] 1.16 Ask before closing the window with a bill open
- [x] 1.17 Allow only one copy of the POS to run per counter (**NEW**)
- [x] 1.18 Warn when the computer's date looks wrong; bill dates and numbers depend on it
- [x] 1.19 Keep an error log we can read when PSB reports a problem (Settings → Problems log)

### Receipt and GST (confirm with PSB's accountant)
- [ ] 1.20 GST summary by rate, or HSN on every line
- [ ] 1.43 Credit notes: confirm the layout and numbering (`C1/CN2627/0001`), and that one made by mistake may be cancelled the same day, keeping its number
- [ ] 1.21 CGST and SGST can differ by 1 paisa on a line: acceptable? (**NEW**)
- [x] 1.22 FSSAI number, phone and return policy on the receipt (**NEW**)
- [ ] 1.23 Is e-invoicing needed for PSB's business customers?: only above ₹5 crore turnover a year
- [ ] 1.47 Accountant: a business buyer from another state, taking goods at the counter, gets CGST + SGST (place of supply Tamil Nadu, IGST Act s.10(1)(c)): confirm

### Checks
- [ ] 1.24 Scan the UPI QR with a real phone and check name and amount
- [ ] 1.25 Save a UPI bill and a card bill by hand in the POS
- [x] 1.26 Review the last printing fixes and the Mac delete key
- [ ] 1.27 Restore the `expo` lines in `pnpm-lock.yaml`
- [x] 1.44 Returns, before ticking 1.4 and 1.5: by hand, undo a return (F4), a UPI return, cancel a bill (F3) and a power cut while sending UPI money
- [x] 1.45 A shift left open when the POS is never closed overnight: the next morning carries on in it until someone logs in again: now logs out at 5 a.m.
- [x] 1.46 Note in the shift summary how often the drawer was opened without a sale (F9) (**NEW**)
- [ ] 1.28 Printer simulator: test page, printer off, F10 afterwards

### At the shop
- [ ] 1.29 Build the Linux installer; start the POS when the computer starts
- [ ] 1.30 TVS scanner: speed, Enter at the end, scans refused during payment
- [ ] 1.31 TVS printer: Tamil, paper width, cutter, cash drawer, paper running out
- [ ] 1.32 F-keys, including F11, work on the counter's Linux
- [ ] 1.33 How the customer sees the UPI QR: second screen, turned screen or printed (**NEW**)
- [ ] 1.34 Cashier training and a one-page key guide
- [ ] 1.35 Pilot plan: run beside the old POS, and how to go back (**NEW**)

## 2. Before all four counters

- [ ] 2.1 Martly sync down: products, prices, store barcodes, photos, categories, subcategories, brands. Also the shop's details and rules: name, Tamil name, address, phone, email, website, GSTIN, FSSAI, UPI ID, logo, receipt footer, return days, cash limit (add the missing ones to Martly's store). Settings then shows them read-only, "from Martly"; counter code, printer and backup folder stay on the counter (asked 17 Dec)
- [ ] 2.2 Martly sync up: sales, returns and stock, safe to resend
- [ ] 2.3 Show sync status and unsent bills on the counter (**NEW**)
- [ ] 2.4 Each counter signs in to Martly with its own key; refuse two counters with the same code (**NEW**)
- [ ] 2.5 A login for each cashier (asked 16 Dec). Built with 1.6 and 1.7: own name and PIN, cashier and manager roles, names on bills, receipts and returns, cash counted per shift, works offline. Still to do: lock the screen when left alone; one cashier list for all four counters (each has its own now)
- [x] 2.6 Manager approval for discounts, price changes, returns and cancelled bills: a cashier's discount over the limit (Settings, default 5%) needs a manager's PIN
- [x] 2.7 Discounts on an item (%) or the whole bill (F8 in payment); GST on what is left, returns give back what was paid
- [x] 2.8 Record of removed items, cleared bills and drawer openings, to spot theft: F6 Counter record, and on the shift summary
- [x] 2.9 Open the drawer without a sale, with a reason: F6, a cashier needs a manager's PIN
- [x] 2.10 Business bills with the customer's name and GSTIN (F4 in payment): CGST + SGST, place of supply Tamil Nadu. No IGST: PSB doesn't send goods to other states; revisit if they ever do (the buyer's state is saved)
- [ ] 2.11 Sales data for the whole shop in Martly admin: today, yesterday, this week and so on, by counter, item and payment type, online and counter together (asked 15 Dec)
- [ ] 2.12 GST report for the accountant (GSTR-1 data): in Martly admin, for the whole shop (all counters and online), once sales sync (2.1, 2.2); each sale already queues HSN, rates, discounts and the buyer's GSTIN
- [ ] 2.13 Over-the-air releases: publish a new POS version once and every counter gets it without a visit (asked 16 Dec; needs 1.29). Download in the background and install only when the POS is closed or restarted, never during a bill; signed updates; back up the counter's data before the update; try it on one counter first; go back to the old version if it fails; show the version on the counter and which version each counter runs
- [ ] 2.15 Stock position: counter sales reduce the stock shown in Martly admin, and cashiers can look up an item's stock on the counter (asked 15 Dec; needs 2.1 and 2.2). Decided 17 Dec: stock is kept in Martly only; every counter and online see the same latest count once sync is on; the POS shows it (F5) and never keeps a count of its own
- [ ] 2.16 Low stock and out of stock (OOS): lists and alerts that include counter sales, with a low-stock level per item. Martly admin counts both today at one fixed level of 5 (asked 15 Dec). Decided 17 Dec: levels, lists and alerts in Martly admin; the POS gets Low and OOS filters in F5 and a warning (not a block) when billing an item that is out of stock, with sync
- [ ] 2.17 Analytics: best and slow sellers, busy hours, sales by category, subcategory and brand, profit margin, comparison with earlier periods (asked 15 Dec). Decided 17 Dec: in Martly admin for the whole shop, after sync; margin needs cost prices in Martly (check they are recorded)
- [ ] 2.14 Return an item at a different counter from the one that sold it (**NEW**)
- [ ] 2.18 App icon for Martly POS (asked 17 Dec)
- [ ] 2.19 Martly logo somewhere in the app (asked 17 Dec)
- [ ] 2.20 Polish the look of the screens (asked 17 Dec)
- [ ] 2.21 Better menu options (asked 17 Dec)
- [ ] 2.22 Speed: faster screens, scans and search (asked 17 Dec)

## 3. Later

- [x] 3.1 Customers by phone number: F3 in payment, the whole number or its last 4 digits (pick the name from a list), on the bill as the last 4 digits, name remembered, Past bills finds them by number. In Martly after sync: match the number to the Martly customer so their history includes counter bills; loyalty (3.2) and the wallet build on it, and spending them at the counter needs a live balance check
- [x] 3.1a Customers window (F2 on the counter): find by number, its last digits or name; points, bills, spent, last visit; Enter opens their bills; managers fix a name (F3). F2 no longer jumps to the barcode box: typing does that
- [x] 3.2 Loyalty points on the counter: earned per ₹100 paid in money, F2 in payment spends them (1 point = ₹1, least to spend, most % of the bill, in Settings), returns and cancels give back points paid and take back points earned, undo puts them back; a ledger row per change. Each counter keeps its own balances until Martly sync: don't go live with points on more than one counter before then. With sync: Martly keeps the balance per customer per business (never mixed with other shops), and spending checks it live. Still to do: bring over old balances (needs the .sql). If PSB wants cards: a member number Martly issues, unique within the store, pointing to the phone (the phone stays the identity across Martly)
- [ ] 3.2a Accountant: points spent are taken as a payment (GST on the full bill), as Martly does; confirm, or treat them as a discount
- [ ] 3.3 Customer credit (khata) and payments against it (**NEW**)
- [ ] 3.4 Offers: buy 2 get 1, combo, price by quantity (**NEW**)
- [ ] 3.5 Weighing-scale labels with the weight or price in the barcode
- [ ] 3.6 Quick buttons for items without a barcode: vegetables, carry bags (**NEW**)
- [ ] 3.7 Save without printing; bill by WhatsApp or SMS
- [ ] 3.8 Automatic UPI confirmation through a payment gateway
- [ ] 3.9 Expiry dates and batches (**NEW**)
- [ ] 3.10 Print shelf and barcode labels (**NEW**)
- [ ] 3.11 Receive supplier stock: Martly admin has a stock-receive page; check it covers what PSB needs (**NEW**)
- [ ] 3.12 Home delivery bills, and online orders collected at the counter (**NEW**)
- [ ] 3.13 Tamil screens for cashiers (**NEW**)
- [ ] 3.14 Keys to match PSB's old POS

## 4. Decisions and things needed

- [ ] 4.1 Price and scope agreed with PSB in writing
- [ ] 4.2 PSB's old `.sql` product file
- [ ] 4.3 PSB's UPI ID, soundbox (yes/no) and card machine model
- [ ] 4.4 Tamil names on the receipt: both languages, English only, or a setting
- [ ] 4.5 May counter stock go below zero? (recommended: yes, never block a sale)
- [ ] 4.6 May items switched off online still sell at the counter?
- [ ] 4.7 Separate counter-sale record in Martly, or reuse orders? (recommended: separate)
- [ ] 4.8 Photo of the old POS's key chart

## Done

- [x] Offline billing saved on the counter, with bill numbers per counter and financial year
- [x] Store barcodes in Martly (`5ba8330b`)
- [x] Search by name, Tamil name or last digits (`80ef149e`)
- [x] Product photos, tap to enlarge (`09c395f7`)
- [x] Keyboard billing, `6*` quantities, clearer receipt (`ad2e6d22`)
- [x] Last bill card with change to give back (`f74008c7`)
- [x] Cash, UPI QR, card and split payments (`e1caa243`; real-phone check is 1.24)
- [x] Code review fixes: scans during payment, print queue, saved bill details, counter code (`dada8d65`)
