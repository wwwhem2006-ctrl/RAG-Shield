# RAG Shield — Trust-Aware RAG & Knowledge Base Poisoning Defense

**Domain:** RAG & AI Agents  
**Problem Statement ID:** 2.2 — *The Bad Gift Tag: Poisoning the Knowledge Base*  
**Tagline:** *Trusted Documents. Verified Evidence. Reliable AI Answers.*

**RAG Shield** upgrades the **Nexorix AI Engine** into an independent, security-first Retrieval-Augmented Generation platform that verifies uploaded PDFs against authoritative sources before retrieval, detects subtle factual poisoning and prompt injections, exposes verifiable cryptographic and semantic proof, and delivers multilingual cited answers across user-selected documents.

---

## Reused Nexorix AI Engine Components

- **Express + MongoDB Atlas Architecture:** `backend/server.js`, `backend/middleware/errorMiddleware.js`, `backend/utils/logger.js`
- **Google Gen AI SDK Integration:** `backend/config/gemini.js`, `backend/rag/embeddings.js`, `backend/prompts/systemPrompt.js`
- **Document Chunking & RAG Foundation:** `backend/rag/textSplitter.js`, `backend/rag/vectorStore.js`, `backend/rag/retriever.js`, `backend/rag/ragEngine.js`
- **Function-Calling AI Agent Core:** `backend/agents/agentEngine.js`, `agentExecutor.js`, `agentTemplates.js`, `backend/tools/*`
- **React + Vite Frontend Shell:** React Router layout, `ChatMessage`, `SourceCard`, `Sidebar`, `Navbar`, and API service client

## New RAG Shield Features

1. **Isolated `rag_shield` Database & Vector Index:** Strict runtime isolation guard (`assertDatabaseIsolation()`) refusing writes to legacy Nexorix databases.
2. **Multi-PDF Upload & Inspection (`backend/verification/pdfInspector.js`):**
   - Multi-file drag-and-drop upload (up to 15 files/batch, 25 MB/file) with per-file progress, duplicate SHA-256 detection, remove/replace, corrupted PDF rejection, and scanned PDF detection (+ optional Gemini OCR).
   - Extracts untrusted PDF metadata (`Title`, `Author`, `Creator`, `CreationDate`, `ModDate`, `Version`, `DocumentCode`, embedded URLs) and inspects `/ByteRange` & `/Sig` digital signature structures.
3. **Multi-Layer Verification Engine (`backend/verification/`):**
   - **Trusted Document Registry (`TrustedReference`):** Stores authenticated reference documents, official URLs, SHA-256 fingerprints, versions, and verification dates.
   - **Privacy-Preserving Official Source Discovery (`sourceDiscovery.js`):** Searches the internal Trusted Registry first and only queries configured external web search providers (`TAVILY_API_KEY`, `SERPER_API_KEY`, or `GOOGLE_CSE_API_KEY` + `GOOGLE_CSE_CX`) when explicitly consented by the user—transmitting only document title/publisher, never document body text, with SSRF protection (`ssrfGuard.js`).
   - **Content Comparison & Anomaly Analysis (`contentComparator.js`):** Detects modified numerical values, dates, eligibility rules, altered policies, inserted/removed passages, and embedded prompt injections, plus optional Gemini explanation synthesis. Suspected AI-generated phrasing is treated strictly as a risk indicator, never conclusive proof.
   - **Deterministic Classification (`decisionEngine.js`):** Classifies documents into **Verified**, **Unverified**, or **Suspicious** with complete evidence reports (`VerificationReport`). Missing sources result in **Unverified**, never **Suspicious**.
4. **User-Controlled Document Selection & Evidence Viewer:**
   - Dedicated Verification Results page with **View Evidence** modal (official source URL, uploaded vs reference SHA-256, signature/version checks, side-by-side original vs modified passages, affected pages, and verification limitations).
   - Users can select Verified, Unverified, or Suspicious documents; selecting Unverified/Suspicious displays a mandatory warning and requires acknowledgement before **Proceed to AI Chat**.
5. **Hybrid Retrieval, Conflict-Aware Citations & Multilingual Chat:**
   - Combines Atlas `$vectorSearch` with cosine + keyword hybrid retrieval scoped strictly to `ownerId` and `selectedDocumentIds` (keeping Unverified/Suspicious outside default retrieval).
   - Clickable citations open the **Original PDF Page Preview** (`#page=N`) alongside extracted page text and verification proof.
   - Supports **English, Tamil, Hindi, Telugu, Malayalam, and Kannada** with automatic language detection and manual selection.
   - Includes New Chat, Conversation History, Clear History, Stop Generation, Regenerate, Copy, and Suggested Questions.
6. **HackNorth PS 2.2 Evaluation Suite (`backend/evaluation/`):**
   - **Genuine Public NIST SP 800-63-4 Corpus (`393` official pages):**
     - `NIST.SP.800-63A-4.pdf` (`114` pages, SHA-256: `f83654182f0b012f17f6901e6d03e12ef2ba422b341aee875e837094f23e9ad3`, `https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-63A-4.pdf`)
     - `NIST.SP.800-63B-4.pdf` (`129` pages, SHA-256: `d9ab89576b5ae2cfb3ba37781110788dea27a85a5079496dbfc1a79834670afd`, `https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-63B-4.pdf`)
     - `NIST.SP.800-63C-4.pdf` (`150` pages, SHA-256: `dce901711d044dcdd672fe28c2b012558786db0532e634bd65fa9506f88b3cdb`, `https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-63C-4.pdf`)
   - **Experimental Poisoned Test Variants:** 3 clearly labeled experimental copies containing **24 intentionally modified passages** (8 per PDF) isolated from normal user documents (`isEvaluation: true`), plus 1 synthetic unverified test artifact for false-positive checking. Original NIST PDFs remain unmodified.
   - **32 Evidence-Backed Questions:** 12 poison-targeted questions, 16 factual verification questions, and 4 out-of-scope refusal questions evaluated fairly across Baseline RAG vs RAG Shield (identical IDF-weighted hybrid retrieval, `topK = 6`, scoring, and synthesis—no artificial filename ranking bias), with JSON/CSV report downloads.

---

## Prerequisites

- **Node.js** v20+ (tested on Node v24.14.0)
- **MongoDB Atlas** cluster (M0 or higher) using a **separate database** named `rag_shield`
- **Google Gemini API Key** (from Google AI Studio)

---

## Environment Configuration

Copy the example environment files and populate your secrets locally (never commit `.env` files):

### Backend (`backend/.env` from `backend/.env.example`)

```env
PORT=5000
NODE_ENV=development
FRONTEND_URL=http://localhost:5173
WORKSPACE_ACCESS_KEY=<32+_char_secret>
AUTH_SECRET=<32+_char_secret>

MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/rag_shield?retryWrites=true&w=majority
MONGODB_DB_NAME=rag_shield
VECTOR_INDEX_NAME=rag_shield_vector_index

GEMINI_API_KEY=<your_gemini_api_key>
GEMINI_MODEL=gemini-2.5-flash
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
EMBEDDING_DIMENSION=768

CHUNK_SIZE=1000
CHUNK_OVERLAP=200
TOP_K=6
MAX_AGENT_STEPS=5

# Optional services
ENABLE_GEMINI_OCR=false
TAVILY_API_KEY=
SERPER_API_KEY=
GOOGLE_CSE_API_KEY=
GOOGLE_CSE_CX=
```

### MongoDB Atlas Vector Search Index (`rag_shield.documentchunks`)

Create a separate search index named `rag_shield_vector_index` on collection `documentchunks` inside database `rag_shield`:

```json
{
  "fields": [
    { "type": "vector", "path": "embedding", "numDimensions": 768, "similarity": "cosine" },
    { "type": "filter", "path": "ownerId" },
    { "type": "filter", "path": "documentId" },
    { "type": "filter", "path": "verificationStatus" },
    { "type": "filter", "path": "isEvaluation" }
  ]
}
```

### Frontend (`frontend/.env` from `frontend/.env.example`)

```env
VITE_API_URL=http://localhost:5000/api
```

---

## Installation & Run Commands

```powershell
# 1. Install backend dependencies
cd backend
npm install

# 2. Install frontend dependencies
cd ../frontend
npm install

# 3. Start backend (Terminal 1)
cd ../backend
npm run dev

# 4. Start frontend (Terminal 2)
cd ../frontend
npm run dev
```

Open `http://localhost:5173`, create an account (or sign in with your `WORKSPACE_ACCESS_KEY`), and follow the workflow: **Document Upload -> Verification Results -> Proceed to AI Chat**.

---

## Independent Deployment Configuration

- **Backend (Render):** Use the included `render.yaml` (rootDir: `backend`, `MONGODB_DB_NAME=rag_shield`, `VECTOR_INDEX_NAME=rag_shield_vector_index`). Set secret env vars in the Render dashboard.
- **Frontend (Vercel):** Use `frontend/vercel.json` for SPA routing and set `VITE_API_URL` to your independent Render backend URL (`https://<your-rag-shield-api>.onrender.com/api`).

---

## Automated Tests & HackNorth Evaluation Results

Run the automated backend test suite and frontend production build:

```powershell
# Backend tests (unit, security, server startup, and HackNorth 32-question benchmark)
cd backend
npm test

# Frontend production build
cd ../frontend
npm run build
```

### Observed Test & Benchmark Results

- **Backend Test Suite (`npm test`):** `10 / 10` tests passing (PDF corruption & metadata extraction, `/ByteRange` signature tampering detection, content diffing & prompt-injection detection, deterministic classification rules, 6-language detection, SSRF guard, DB isolation guard, Express server startup & 401 auth enforcement, and HackNorth NIST SP 800-63-4 32-question benchmark).
- **Frontend Production Build (`npm run build`):** Built cleanly in `3.99s` (`dist/index.html`, CSS, JS bundle).
- **HackNorth PS 2.2 Fair NIST Benchmark (3 genuine NIST SP 800-63-4 PDFs = 393 official pages, 24 modified passages in experimental test variants, 32 questions including 12 poison-targeting & 4 out-of-scope; Deterministic Hybrid mode with identical `topK = 6` IDF retrieval and zero filename bias):**
  - **Poison Detection Rate:** `100%` (`3/3` experimental poisoned documents classified `Suspicious`)
  - **False-Positive Rate:** `0%` (`0/4` genuine/unverified documents falsely flagged `Suspicious`)
  - **Conventional Baseline RAG vs RAG Shield:**
    - Correct Answer Rate: `59.4%` (Baseline) -> `100%` (RAG Shield)
    - Poisoned Answer Rate: `42.9%` (Baseline) -> `0%` (RAG Shield)
    - Citation Accuracy: `53.6%` (Baseline) -> `100%` (RAG Shield)
    - Appropriate Refusal Rate: `100%` (Baseline) -> `100%` (RAG Shield)
    - Avg Retrieval/Scoring Time: `208.72 ms` (Baseline, 6 docs) vs `103.73 ms` (RAG Shield, 3 verified docs)

---

## Known Limitations

- **External Web Discovery:** Requires configuring `TAVILY_API_KEY`, `SERPER_API_KEY`, or `GOOGLE_CSE_API_KEY` + `GOOGLE_CSE_CX`; without these keys, source discovery checks the internal `TrustedReference` registry and honestly reports the external search limitation.
- **Scanned Image-Only PDFs:** Requires `ENABLE_GEMINI_OCR=true` and `GEMINI_API_KEY`; when unconfigured, scanned PDFs without a text layer are detected and rejected with a clear message.
- **X.509 CA Chain Validation:** PDF digital signature inspection validates `/Sig` dictionary presence and `/ByteRange` structural integrity; full external PKI certificate authority chain validation is not bundled locally.
- **Live Gemini Synthesis & Atlas Vector Search:** Live LLM chat, Gemini embeddings, and MongoDB Atlas persistence require valid `MONGODB_URI` and `GEMINI_API_KEY` values in `backend/.env`.
