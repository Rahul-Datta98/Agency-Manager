# Meridian Studio ERP

Full-featured marketing agency ERP built with React, TypeScript, Tailwind CSS, Firebase (Spark free-tier Auth + Firestore), PWA offline support, and Gemini AI Copilot.

## Local Development

```bash
npm install
cp .env.example .env
# Add your GEMINI_API_KEY in .env (optional, required for AI Copilot)
npm run dev
```

Run tests, type-check, and production build:

```bash
npm test
npm run lint
npm run build
```

## Push to GitHub

```bash
git init -b main
git add .
git commit -m "Initial production release of Meridian Studio ERP"
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

## Deploy to Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
2. Vercel automatically detects `vercel.json`:
   - **Framework**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
   - **Serverless API Routes**: `/api/health`, `/api/ai/proposal`, `/api/ai/report`, `/api/ai/creative`
3. In **Vercel Project Settings → Environment Variables**, add:
   - `GEMINI_API_KEY` (required for AI Copilot endpoints)
   - Optional `VITE_FIREBASE_*` overrides if deploying against a different Firebase project (otherwise `firebase-applet-config.json` is used automatically).
4. In **Firebase Console → Authentication → Settings → Authorized domains**, add your `*.vercel.app` (and custom) domain so Google Sign-In works in production.
5. Deploy `firestore.rules` to your Firebase project (`firebase deploy --only firestore:rules`) if switching to a new Firebase project.
