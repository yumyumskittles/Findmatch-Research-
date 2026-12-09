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

## Storage
- **Local Mode (default):** with no `.env` file every record is kept in the browser
  (IndexedDB). Nothing to set up.
- **Firebase mode:** copy `.env.example` to `.env`, paste your Firebase values
  (VITE_FIREBASE_*), create a Firestore database (test mode is fine) and restart.
  Collections: foundItems, searchLogs, verifications, evalQueries, meta.

## Pipeline (matches Chapter 3 of the paper)
1. Preprocessing: JPG/PNG check (type + magic bytes), resize to 800 px, 3x3 Gaussian
   noise reduction, gray-world color balance and contrast stretch.
2. Feature extraction: HSV histogram + dHash (baseline), CLIP image embedding of the
   whole photo and a 2x2 tile grid, sentence embedding of the description, and
   distinctive marks (sticker, scratch, logo, label, pin...) pulled from the text.
3. Matching: Final = 0.6 x S_image + 0.4 x S_text, mark bonuses/penalties.
4. Ranked results: Top-5 shown first, with score breakdown.
5. User verification: "This is mine, request verification" or "Not mine". Staff can
   set an item back to available on the Register page.
6. Evaluation: baseline vs image-only vs text-only vs combined on the same queries;
   Top-1, Top-5, MRR, 95% Wilson CI, McNemar's test, CSV export, SUS calculator.

## Pages
- Search: upload photo + description, choose mode, see ranked candidates.
- Register Item: staff intake, single or bulk, re-index, delete.
- Results: last ranked list.
- Evaluation: test queries (generate from sample data or add your own) and results.
- About: how the method works.

## Files
- src/lib/imageProcessor.ts  preprocessing + baseline features
- src/lib/localAI.ts         CLIP + text models in the browser
- src/lib/api.ts             image comparison and mark matching; tunable numbers at top
- src/lib/matcher.ts         search pipeline for the four configurations
- src/lib/evaluation.ts      Top-1/Top-5/MRR, Wilson CI, McNemar, SUS
- src/lib/db.ts              Firestore or local IndexedDB storage
- src/lib/textMarks.ts       finds stickers/scratches/logos in descriptions
