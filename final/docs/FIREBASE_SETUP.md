# Connecting FindMatch to Firebase

About 15 minutes, free plan (Spark). You need a Google account. When done, every
phone and laptop shares the same items, accounts, claims and lost reports.

## 1. Create the project
1. Go to https://console.firebase.google.com and sign in.
2. Click **Create a project** (or **Add project**).
3. Name it, for example `findmatch-research`, and click **Continue**.
4. Google Analytics: turn it **off** (not needed), then **Create project**.

## 2. Turn on the database (Firestore)
1. Left menu: **Build → Firestore Database → Create database**.
2. Location: pick **asia-southeast1 (Singapore)**, the closest to Cebu. This cannot be changed later.
3. Choose **Start in production mode**, then **Create**.

## 3. Paste the security rules
(Paste them again whenever `firestore.rules` changes, for example after a new feature.)
1. In Firestore, open the **Rules** tab.
2. Delete everything in the box.
3. Open `D:\Research Final\firestore.rules` in VS Code, copy all of it, and paste it in.
4. Click **Publish**.

## 4. Turn on sign-in
1. Left menu: **Build → Authentication → Get started**.
2. **Sign-in method** tab → **Email/Password** → enable the first switch → **Save**.
3. **Add new provider** → **Anonymous** → enable → **Save** (this is for guest login).

## 5. Get the config keys
1. Click the gear icon next to **Project Overview → Project settings**.
2. Scroll to **Your apps** and click the web icon **`</>`**.
3. App nickname: `findmatch-web`. Leave "Firebase Hosting" unchecked. Click **Register app**.
4. You will see a `firebaseConfig = { ... }` block. Copy it and send it to Claude,
   or fill it in yourself (step 6).

## 6. Put the keys in the app
1. In `D:\Research Final`, copy `.env.example` and name the copy `.env`.
2. Replace each `your_...` value with the matching value from `firebaseConfig`:

| `.env` line | `firebaseConfig` field |
|---|---|
| `VITE_FIREBASE_API_KEY` | `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` |
| `VITE_FIREBASE_STORAGE_BUCKET` | `storageBucket` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
| `VITE_FIREBASE_APP_ID` | `appId` |

3. Keep `VITE_ADMIN_EMAILS=bccresearchadmin@usjr.edu.ph`.
4. Restart the app (`npm run dev`, or `npm run build` then `npm run preview`).
   The `.env` file is never uploaded to GitHub.

## 7. Create and verify the admin account
1. Open the app → **Create account** with `bccresearchadmin@usjr.edu.ph`.
2. Firebase sends a verification email to that inbox. Click the link.
3. Log out and log back in. Admin access only works after the email is verified.
4. On this first admin login, the app loads the 50-item dataset into Firebase by
   itself (a few seconds). Check **Browse**: it should show 50 items.

## 8. Check that it is shared
Open the app on a second device or browser, continue as guest or make a student
account, and open **Browse**. The same 50 items should be there.

## If something goes wrong
- **"Missing or insufficient permissions"**: the rules in step 3 were not published,
  or the admin email in step 7 is not verified yet.
- **Browse is empty after the admin logs in**: the admin email is not verified; verify,
  log out and in again, or use **Register Item → Load included dataset**.
- **Guest login fails**: Anonymous sign-in (step 4) is off.
- **Data is still not shared** (the Admin page has no "Firebase mode" note): the `.env`
  file is missing, misnamed (`.env.txt`), or the app was not restarted.
