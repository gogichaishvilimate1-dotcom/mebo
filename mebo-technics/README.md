# Mebo Technics (Vercel Deployment)

This project is configured for online deployment on **Vercel** with no local `npm start` server required.

## 1. Deploy to Vercel
1. Push this folder to a GitHub/GitLab/Bitbucket repository (or import via Vercel CLI).
2. In [Vercel](https://vercel.com), click **Add New → Project** and import the repository.
3. Keep the default Framework Preset (**Other**). Vercel automatically serves `public/index.html` and runs `api/videos.js` and `api/stream/[id].js` as Serverless Functions.

## 2. Add Environment Variables in Vercel
Go to **Project Settings → Environment Variables**, add the variables for **Production** (and Preview if desired), then **Redeploy**:

### Required
- `GOOGLE_DRIVE_FOLDER_ID` = `1TEu99wMNd-nV8hqgMOLUbJtc-MXyygIV`

### Option A — Public Folder ("Anyone with the link: Viewer")
- `GOOGLE_DRIVE_API_KEY` = your Google Cloud API key (restricted to **Google Drive API**, with **Application restrictions: None**).

### Option B — Private Folder (Service Account)
Share the Drive folder with your service account email (`client_email`) as **Viewer**, then set **either**:
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` (keep `\n` line breaks or paste the full PEM key)

Or paste the full JSON key into:
- `GOOGLE_SERVICE_ACCOUNT_JSON`

## Local Development (Optional)
```bash
npm install
npx vercel dev
```
