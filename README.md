# Ketav-Li (כתב-לי) — Hybrid AI Academic Notebook & Personal Handwriting Synthesizer

[![Live Demo](https://img.shields.io/badge/Live_Demo-Firebase_Hosting-093626?logo=firebase&logoColor=A3E635)](https://gen-lang-client-0853485410.web.app)
[![Demo Video](https://img.shields.io/badge/Demo_Video-YouTube_(1:48)-DC2626?logo=youtube&logoColor=white)](https://youtu.be/YdWHDXIBC60)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-166534.svg)](./LICENSE)
[![Built with Firebase AI Logic](https://img.shields.io/badge/Firebase_AI_Logic-Hybrid_Inference_(Gemini_Nano_4_%E2%87%84_Cloud)-FFCA28?logo=firebase&logoColor=black)](https://firebase.google.com/docs/ai-logic/hybrid)
[![Built with Antigravity](https://img.shields.io/badge/Built_with-Google_Antigravity-093626)](#how-it-was-built)

> **Built for Google `#BuildHybridAI 2026`** — An intelligent, bilingual (English & Hebrew) digital notebook that learns your **personal biometric Handwriting DNA** (Hebrew, English, and 2D LaTeX Mathematics) and pairs it with **Ink**, a living study companion powered by the **Firebase AI Logic Hybrid Inference Web SDK (`firebase/ai`)**.
>
> - **🌐 Live Demo:** https://gen-lang-client-0853485410.web.app
> - **🎬 1:48 Live Demo Video:** https://youtu.be/YdWHDXIBC60

---

## Why Ketav-Li + Firebase AI Logic Hybrid Inference?

University students write thousands of pages of lecture notes, formulas, and problem sets. Cloud-only AI tools expose private study journals, add latency, and rack up server bills; purely local models can't inspect high-resolution handwritten equations or 50-page lecture PDFs.

**Ketav-Li solves both using `firebase/ai` Hybrid Inference:**
1. **⚡ On-Device (`InferenceMode.PREFER_ON_DEVICE` & `ONLY_ON_DEVICE` via Chrome Gemini Nano 4):**
   - Summarizes lecture pages, generates Socratic hints, creates active-recall flashcards, and answers quick study questions **offline on the student's device at \$0 cost and 0ms network latency**.
   - When the student enables **Strict Local-Only Privacy Mode**, Ketav-Li enforces `InferenceMode.ONLY_ON_DEVICE` before dispatch — guaranteeing private notes never leave the browser.
2. **☁️ Seamless Cloud Fallback (`InferenceMode.PREFER_IN_CLOUD` via Firebase Cloud Gemini 2.5):**
   - Automatically hands off **long multi-page PDFs (`> 6,000` chars)**, **multimodal handwritten math crops** (paired with the student's visual Handwriting DNA Reference Sheet), and **formal STEM proofs** to **Gemini 2.5 Flash / Pro** in the cloud — or falls back gracefully whenever Gemini Nano is unavailable on a device.
3. **✍️ Personal Biometric Handwriting Synthesis:**
   - Every AI summary, formula sheet, or Ink explanation can be rendered and exported as styled A4 PDF pages **in the student's own real handwriting** (with cross-script genetic glyph synthesis, semi-cursive ligatures, and recursive 2D math AST layout).

---

## Runtime Firebase Architecture (Where Judges Can Inspect the Code)

| Firebase Product | Runtime File(s) | How It Is Used at Runtime |
| :--- | :--- | :--- |
| **Firebase AI Logic Hybrid SDK (`firebase/ai`)** | [`src/firebase.ts`](./src/firebase.ts), [`src/engine/firebaseHybridAi.ts`](./src/engine/firebaseHybridAi.ts) | Initializes `getAI(firebaseApp, { backend: new GoogleAIBackend() })` and calls `getGenerativeModel(ai, hybridParams)`, `model.initializeDeviceModel()`, `generateContentStream()`, and `generateContent()` using `InferenceMode.PREFER_ON_DEVICE`, `ONLY_ON_DEVICE`, and `PREFER_IN_CLOUD`. |
| **Live `InferenceSource` Telemetry** | [`src/engine/firebaseHybridAi.ts`](./src/engine/firebaseHybridAi.ts), [`src/components/PersonalModelPickerModal.tsx`](./src/components/PersonalModelPickerModal.tsx) | Reads `response.inferenceSource` (`ON_DEVICE` vs `IN_CLOUD`) on every response, displaying a live execution badge (`⚡ On-Device · Gemini Nano` vs `☁️ Cloud · Gemini 2.5`) on Ink replies, Document Summaries, and the Hybrid Telemetry HUD. |
| **Hybrid Document-to-Handwriting Summarizer** | [`src/screens/DocumentConversionScreen.tsx`](./src/screens/DocumentConversionScreen.tsx), [`src/engine/userAiProviders.ts`](./src/engine/userAiProviders.ts) | Summarizes short notes offline on-device (`PREFER_ON_DEVICE`) and hands long PDFs/images to Firebase Cloud (`PREFER_IN_CLOUD`), rendering the result directly in the user's learned handwriting. |
| **Firebase App Check** | [`src/firebase.ts`](./src/firebase.ts) | Protects Gemini API calls via `initializeAppCheck` (`ReCaptchaV3Provider`) with built-in `FIREBASE_APPCHECK_DEBUG_TOKEN` support for localhost / judge testing. |
| **Firebase Authentication & Cloud Firestore** | [`src/firebase.ts`](./src/firebase.ts), [`src/engine/cloudSync.ts`](./src/engine/cloudSync.ts), [`firestore.rules`](./firestore.rules) | Google Sign-In + offline-first delta sync for notebooks and AES-256-GCM end-to-end encrypted Personal Handwriting Vaults. |

---

## Quick Start for Judges & Local Testing (60 Seconds)

### Prerequisites
- **Node.js 22+**
- **Google Chrome Desktop (v139+)** (recommended to test on-device **Gemini Nano 4**; any modern browser works via automatic Firebase Cloud fallback).

### 1. Install & Run
```bash
npm install --legacy-peer-deps
npm run dev
```
Open **`http://localhost:3000`** and switch the UI language toggle (`EN` / `עב`) in the top/sidebar header to **English (`EN`)** if desired.

### 2. Optional: Enable Chrome On-Device Gemini Nano 4
To see live **`⚡ On-Device · Gemini Nano`** execution in Chrome Desktop:
1. Open `chrome://flags/#optimization-guide-on-device-model` → set to **Enabled BypassPerfRequirement**.
2. Open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` (or `#prompt-api-for-gemini-nano`) → set to **Enabled**, then relaunch Chrome.
3. In Ketav-Li, open **Ink (`I` or `Alt+I`) → Models → `⚡ Init On-Device Nano`** to warm up Gemini Nano via `model.initializeDeviceModel()`.
4. *(If testing against your own Firebase project with App Check enforced, set `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN="true"` in `.env` and register the console-printed debug token under **Firebase Console → App Check**).*

### 3. Automated Verification
```bash
npm run lint    # Strict TypeScript check (tsc --noEmit)
npm test        # 180+ unit tests (Hybrid AI routing, Handwriting DNA, 2D Math AST, SM-2, E2EE)
npm run build   # Production Vite + PWA build
```

---

## עברית — כתב-לי (`Ketav-Li`)

מחברת אקדמית חכמה דו-לשונית המשלבת **סינתזת כתב יד ביומטרית אישית (`Handwriting DNA`)** בעברית, אנגלית ומתמטיקה דו-ממדית (LaTeX AST), עורך מחברות ב-120Hz עם תמיכה בעט חכם, המרת מסמכים ו-PDF לדפי A4 בכתב ידך, והסוכן החי **Ink** המופעל היברידית על גבי **Firebase AI Logic (`Gemini Nano 4` על המכשיר ⇄ `Gemini 2.5` בענן)**.

## License

Licensed under the **GNU Affero General Public License v3.0 (`AGPL-3.0`)** — see [`LICENSE`](./LICENSE) for full details. All original intellectual property rights remain with the creator.
