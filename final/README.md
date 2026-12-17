# FindMatch: Lost & Found Matcher (Research Prototype)

Multimodal Image-Text Matching for Identical-Looking Lost and Found Items Using
Visual Feature Analysis and Ranked Retrieval. Briones, Camacho, Clarin.

## Run it
Double-click **Start FindMatch.bat** (installs once, then opens http://localhost:5173).

Or in a terminal inside this folder:

    npm install
    npm run dev

The first search or registration downloads the AI models once (about 100 MB, needs
internet). After that the browser caches them.

## Accounts
- Everyone must log in. **Create account** on the login screen, then **Log in**.
  **Log out** is at the top right (or in the menu on small screens).
- **Continue as guest** on the login screen gives user-side access with no account.
- **User** accounts (students) see Search, Results and About only.
- **Admin** accounts (developers / lost-and-found staff) also see Register Item and
  Evaluation, the score breakdown and the matching-mode selector.
- **Admin page (admins only):** add accounts (user or admin), change roles, remove
  accounts, see how much data is stored, and delete all found items, test queries,
  search logs or verification decisions.
- **Owner** accounts are the emails in `VITE_ADMIN_EMAILS`: always admin, and they
  cannot be demoted or removed. Admins also cannot change or remove their own account.
- In Firebase mode, "Remove" blocks the account from logging in; the login itself
  can be deleted in the Firebase console.
- An owner account is one whose email is listed in `VITE_ADMIN_EMAILS` (see
  `.env.example`). Without a `.env` file the admin email is `bccresearchadmin@usjr.edu.ph`:
  create an account with that email and your own password to get admin access.
- Local Mode keeps accounts in the browser with salted PBKDF2 password hashes.
  Firebase mode uses Firebase Authentication (enable Email/Password sign-in in the
  Firebase console).

## Dataset
The app ships with no data in the database. Admins load a dataset two ways:
- **CSV import (fastest):** Register Item, then "Import Found Items from CSV"
  (columns `filename, item_key, category, description`, optional `location, date, hidden_detail`).
  Then Evaluation, then "Import Test Queries from CSV" (columns
  `filename, item_key, description`, optional `condition`). Select the CSV and all
  photos it lists. `item_key` links each query to its found item.
- **By hand:** Register Item (single or bulk photos) and Evaluation, then "Add test query".

A ready-made 50-item set is included: as admin, open Register Item and click
**Load included dataset**. The files are in `public/datasets/core50/` (CORe50, CC BY 4.0): see
`public/datasets/core50/README.md`.

## Storage
- **Local Mode (default):** with no `.env` file every record is kept in the browser
  (IndexedDB). Nothing to set up.
- **Firebase mode:** copy `.env.example` to `.env`, paste your Firebase values
  (VITE_FIREBASE_*), create a Firestore database (test mode is fine) and restart.
  Collections: foundItems, searchLogs, verifications, evalQueries, claims,
  itemSecrets, lostReports, accounts, meta.
  Also enable Email/Password in Firebase Authentication (and Anonymous, for guests).
  Paste `firestore.rules` into Firestore > Rules so only admins can change data.
  Owner emails must verify their email address (a link is sent on sign-up)
  before they get admin access in Firebase mode.

## Pipeline (matches Chapter 3 of the paper)
1. Preprocessing: JPG/PNG check (type + magic bytes), resize to 800 px, 3x3 Gaussian
   noise reduction, gray-world color balance and contrast stretch.
2. Feature extraction: HSV histogram + dHash (baseline), CLIP image embedding of the
   whole photo plus the crop that most looks like an object (30% / 70%), sentence
   embedding of the description, and
   distinctive marks (sticker, scratch, logo, label, pin...) pulled from the text.
3. Matching: Final = 0.6 x S_image + 0.4 x S_text, mark bonuses/penalties.
4. Ranked results: Top-5 shown first, with score breakdown.
5. User verification: "This is mine, request verification" or "Not mine". Claiming asks
   the student to describe something not shown in the photo; staff compare it with the
   item's hidden detail on the Admin page and approve (item returned, hidden from
   search) or reject.
6. Evaluation: baseline vs image-only vs text-only vs combined on the same queries;
   Top-1, Top-5, MRR, 95% Wilson CI, McNemar's test, CSV export, SUS calculator.

## Claims, IDs and lost reports
- **Hidden detail:** when registering an item, staff can record one detail that only
  admins see (e.g. "name inside the cap"). It is stored apart from the item, so
  students cannot read it.
- **Claims:** "This is mine" asks for a description of something not in the photo.
  Admin > Claims to Review shows the answer beside the hidden detail. Approve marks the
  item returned (removed from search) and rejects other open claims on it.
- **ID cards:** the "ID card" category is private. Staff enter the full name printed on
  the ID; the photo is optional and admin-only. Students find IDs on the Search page by
  typing their first and last name and see only the name, place and date.
- **Lost reports:** a student with an account can save a search as a lost report.
  Each time an admin registers items, open reports are searched again; a new item that
  ranks in a report's top 3 with at least 45% is added to the report, and the student
  sees a banner and the match under My Reports. When a search has no strong match
  (top score below 50%), the student is asked to file a missing-item report.
- **SSC Office notice:** on the Admin page (Lost Reports), an admin flags a found item
  as a possible match for a report and sets a date. The student then sees a pop-up:
  "Please come to SSC OFFICE on or before <date> to verify and claim your things."
  The notice also stays on My Reports, and the admin can see whether it was read.

## Pages
- Search (all): upload photo + description, see ranked candidates. Admins can switch mode.
- Browse (all, guests too): every registered found item, newest first, with word and
  category filters and a "Show returned items" switch. ID cards are not listed here.
- Results (all): last ranked list.
- My Reports (accounts, not guests): saved lost reports and their matches.
- About (all): how the method works.
- Register Item (admin): staff intake, single, bulk or CSV, re-index, delete.
- Admin (admin): claims to review, accounts (add, remove, roles) and stored data
  (counts, delete all).
- Evaluation (admin): test queries from your dataset, accuracy tables, SUS.

## Files
- src/lib/imageProcessor.ts  preprocessing + baseline features
- src/lib/localAI.ts         CLIP + text models in the browser
- src/lib/api.ts             image comparison and mark matching; tunable numbers at top
- src/lib/matcher.ts         search pipeline for the four configurations
- src/lib/evaluation.ts      Top-1/Top-5/MRR, Wilson CI, McNemar, SUS
- src/lib/db.ts              Firestore or local IndexedDB storage
- src/lib/auth.ts            login, logout, user/admin roles
- src/lib/textMarks.ts       finds stickers/scratches/logos in descriptions
- src/lib/idCards.ts         ID card registration and name search
- src/lib/lostReports.ts     lost reports and matching new items to them
- src/lib/pickup.ts          SSC Office pickup notice text and dates
