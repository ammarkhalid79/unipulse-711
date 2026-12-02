# Deployment & Firebase Setup Guide

This application builds as a static Vite SPA (`dist/`) and deploys cleanly to **Vercel** backed by **Firebase Authentication**, **Cloud Firestore**, and **Firebase Storage**.

---

## 1. Firebase Project Setup

1. Create or open your project in the [Firebase Console](https://console.firebase.google.com/).
2. **Enable Authentication Providers**:
   - Go to **Authentication → Sign-in method**.
   - Enable **Email/Password** (required for university email sign-up, verification, and password reset).
   - Enable **Google** (configure a support email).
3. **Create Cloud Firestore Database**:
   - Go to **Firestore Database → Create database** and select your region (e.g., `asia-south1` or `asia-northeast1`).
4. **Enable Firebase Storage**:
   - Go to **Storage → Get started** to provision the default bucket (`<project-id>.firebasestorage.app`).
5. **Register Web App**:
   - Go to **Project Settings → General → Your apps → Web (`</>`)**.
   - Copy `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, and `appId`.

---

## 2. Environment Variables (Local & Vercel)

Copy `.env.example` to `.env.local` for local development, and configure the same variables in **Vercel → Project Settings → Environment Variables**:

```env
VITE_FIREBASE_API_KEY="..."
VITE_FIREBASE_AUTH_DOMAIN="your-project.firebaseapp.com"
VITE_FIREBASE_PROJECT_ID="your-project"
VITE_FIREBASE_STORAGE_BUCKET="your-project.firebasestorage.app"
VITE_FIREBASE_MESSAGING_SENDER_ID="..."
VITE_FIREBASE_APP_ID="..."
# Optional: Leave blank for the default Firestore database "(default)"
VITE_FIREBASE_DATABASE_ID=""

# Restrict sign-ups and Google Sign-In to university email domain(s)
# Example: "nu.edu.pk,students.nu.edu.pk"
VITE_UNIVERSITY_EMAIL_DOMAIN="university.edu.pk"

# Optional comma-separated bootstrap admin email(s)
VITE_BOOTSTRAP_ADMIN_EMAIL="admin@university.edu.pk"
```

---

## 3. Add Your Vercel Domain to Firebase Authorized Domains

Firebase blocks OAuth popups (`signInWithPopup`) and verification redirects from unlisted domains.
1. Deploy your project to Vercel (`vercel --prod` or via GitHub integration).
2. Copy your production domain (e.g., `unipulse-campus.vercel.app`) and any preview/custom domain.
3. In **Firebase Console → Authentication → Settings → Authorized domains**, click **Add domain** and add your Vercel domain(s).

---

## 4. Deploy Security Rules & Composite Indexes

Install the Firebase CLI (`npm install -g firebase-tools`) and run:

```bash
firebase login
firebase use <your-firebase-project-id>

# Deploy Firestore rules, indexes, and Storage rules
firebase deploy --only firestore:rules,firestore:indexes,storage
```

> **Security Review Note**: Review `firestore.rules` before broad rollout. In particular, check the `isBootstrapAdmin()` email in `firestore.rules` and ensure it matches your designated institutional super-admin email.

---

## 5. Creating the First Admin User

Because `firestore.rules` strictly prevents users from self-assigning `admin` or `advisor` roles, use either method below to provision your first administrator:

### Option A: Bootstrap Email (Recommended for Initial Setup)
1. Ensure your admin email is listed in `isBootstrapAdmin()` inside `firestore.rules` (and optionally in `VITE_BOOTSTRAP_ADMIN_EMAIL`).
2. Deploy `firestore.rules`.
3. Sign in via **Google Sign-In** (or Email/Password after clicking the verification link) using that email. Your `users/{uid}` document is automatically created with `role: "admin"`.
4. Use **Users & Roles (`/users`)** inside the app to promote other Advisors, Organizers, and Admins.

### Option B: Firebase Console or Admin Script
1. Have the user sign up and verify their email (which creates `users/{uid}` with `role: "student"`).
2. Either:
   - Open **Firebase Console → Firestore Database → `users` → `{uid}`** and change `role` from `"student"` to `"admin"`, **OR**
   - Run the Admin SDK helper script with a downloaded Firebase service account key:
     ```bash
     GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/bootstrap-admin.mjs <user-email-or-uid>
     ```

---

## 6. Email Reminders via Vercel Cron & Resend (`/api/send-reminders`)

`vercel.json` schedules `/api/send-reminders` daily (`0 3 * * *` UTC / `08:00 AM` PKT) to email reminders to confirmed attendees of `published` events starting within the next `REMINDER_LOOKAHEAD_HOURS` (default `36` hours).

Configure these **server-only** environment variables in **Vercel → Project Settings → Environment Variables** (never prefix them with `VITE_`):

```env
CRON_SECRET="<generate-with-openssl-rand-hex-32>"
RESEND_API_KEY="re_..."
RESEND_FROM_EMAIL="UniPulse Events <noreply@yourdomain.com>"
FIREBASE_PROJECT_ID="your-project"
FIREBASE_DATABASE_ID=""
FIREBASE_CLIENT_EMAIL="firebase-adminsdk-xxxxx@your-project.iam.gserviceaccount.com"
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
APP_URL="https://your-app.vercel.app"
REMINDER_LOOKAHEAD_HOURS="36"
```

- Vercel automatically sends `Authorization: Bearer <CRON_SECRET>` when invoking scheduled cron endpoints when `CRON_SECRET` is configured.
- Reminders are deduplicated per attendee via `/events/{eventId}/remindersSent/{uid}` so re-running the endpoint never sends duplicate emails.

