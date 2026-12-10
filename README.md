# Nexorix AI Engine — Reusable RAG & AI Agent Platform

**Nexorix AI Engine** is a full-stack, domain-independent Retrieval-Augmented Generation (RAG) and AI Agent platform built for rapid hackathon adaptation. It combines **React + Vite**, **Node.js + Express**, **MongoDB Atlas Vector Search**, and the official **Google Gen AI SDK (`@google/genai`)** with Gemini function calling and human-in-the-loop approval gates.

---

## Key Capabilities

- **Document Ingestion & Vector Indexing:** Upload `.pdf` and `.txt` files (up to 10 MB), extract text with page tracking, split with configurable chunk size/overlap, generate Gemini embeddings, and store chunks in MongoDB Atlas.
- **Grounded RAG with Citations:** Semantic vector similarity search (`$vectorSearch`), prompt-injection-resistant context framing (`<untrusted_document_context>`), inline source citations (document name, chunk index, page number), and explicit handling when information is unavailable.
- **AI Agents with Gemini Function Calling:** Multi-step function-calling loop capped at 5 iterations by default (`MAX_AGENT_STEPS`), centralized tool registry (`knowledge_search`, `calculator`, `generate_report`, `task_manager`), and cryptographically bound approval gates before any database write.
- **Full Monitoring & SaaS UI:** Dashboard metrics, 3-mode AI Assistant (`General AI`, `RAG Mode`, `AI Agent Mode`), Knowledge Base manager with preview, AI Agents runner, Task board, Execution Logs inspector, and Settings overview.

---

## Architecture & Folder Structure

```text
Nexorix-AI-Engine/
├── frontend/               # React + Vite SaaS dashboard
├── backend/                # Express ES-module API, RAG engine, Agent engine, MongoDB models
├── sample-data/
│   └── sample-policy.txt   # Fictional workplace policy for testing RAG & Agents
├── .gitignore
└── README.md
```

---

## Prerequisites

- **Node.js** v20+ (tested on Node v24.14.0)
- **MongoDB Atlas** cluster (M0 free tier or higher, required for `$vectorSearch`)
- **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/)

---

## Installation & Setup

### 1. Configure Backend Environment

Copy `backend/.env.example` to `backend/.env` (or edit the existing `backend/.env`) and set your credentials:

```env
PORT=5000
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/nexorix?retryWrites=true&w=majority
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash
GEMINI_EMBEDDING_MODEL=gemini-embedding-001
EMBEDDING_DIMENSION=768
VECTOR_INDEX_NAME=document_vector_index
FRONTEND_URL=http://localhost:5173
CHUNK_SIZE=1000
CHUNK_OVERLAP=200
TOP_K=5
MAX_AGENT_STEPS=5
```

#### Valid Model Identifiers & Dimensions

| Setting | Valid Values | Notes |
| --- | --- | --- |
| `GEMINI_MODEL` | `gemini-2.5-flash`, `gemini-2.5-pro` | `gemini-2.5-flash` is recommended for low-latency chat & function calling |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` | Supports Matryoshka Representation Learning (`outputDimensionality`) |
| `EMBEDDING_DIMENSION` | `768`, `1536`, `3072` | Must match `numDimensions` in your MongoDB Atlas Vector Search index |

### 2. Configure MongoDB Atlas Vector Search Index

In MongoDB Atlas:

1. Open your cluster and go to **Atlas Search** → **Create Search Index** → **JSON Editor**.
2. Select your target database and the **`documentchunks`** collection.
3. Name the index **`document_vector_index`** (matching `VECTOR_INDEX_NAME`).
4. Paste the following index definition:

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 768,
      "similarity": "cosine"
    },
    {
      "type": "filter",
      "path": "documentId"
    }
  ]
}
```

> **Important:** If you change `EMBEDDING_DIMENSION` in `backend/.env` (e.g., to `1536` or `3072`), update `numDimensions` in the Atlas Vector Search index to the exact same integer.

### 3. Install Dependencies

```powershell
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install
```

### 4. Run the Application

Start both servers in separate terminals:

```powershell
# Terminal 1 — Backend (http://localhost:5000)
cd backend
npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd frontend
npm run dev
```

---

## Testing RAG & AI Agents with Sample Data

1. Open `http://localhost:5173` and navigate to **Knowledge Base**.
2. Upload `sample-data/sample-policy.txt`.
3. Go to **AI Assistant**, select **RAG Mode**, and ask:
   - `"What is the annual leave policy?"`
   - Verify the answer cites `sample-policy.txt` with chunk references.
4. Switch to **AI Agent Mode** (or open the **AI Agents** page), select **Task Management Agent**, and submit:
   - `"Find the leave policy, summarize it and create a follow-up task."`
5. When the agent pauses for approval on `task_manager`, click **Approve & Execute**, then verify the created task in **Tasks** and the step trace in **Execution Logs**.

---

## REST API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Backend, MongoDB Atlas, and Gemini config health check |
| `GET` | `/api/dashboard` | Live DB counts, recent activity, and service connection status |
| `GET` | `/api/settings` | Non-secret runtime configuration & registered tools |
| `POST` | `/api/documents/upload` | Upload `.pdf` or `.txt` (max 10 MB), extract, chunk, embed, and index |
| `GET` | `/api/documents` | List uploaded documents |
| `GET` | `/api/documents/:id` | Get document details and extracted text preview |
| `DELETE` | `/api/documents/:id` | Delete document and all associated vector chunks |
| `POST` | `/api/chat` | Send message in `general`, `rag`, or `agent` mode |
| `GET` | `/api/chat/conversations` | List saved conversations |
| `DELETE` | `/api/chat/conversations/:id` | Delete a conversation |
| `GET` | `/api/agents` | List available agents and registered tools |
| `POST` | `/api/agents/execute` | Execute an agent run directly |
| `POST` | `/api/agents/approve` | Approve or decline a pending tool execution (SHA-256 bound, single-use) |
| `GET` | `/api/agents/logs` | List agent execution logs and tool steps |
| `GET` | `/api/tasks` | List tasks (optional `?status=pending\|in-progress\|completed`) |
| `PATCH` | `/api/tasks/:id` | Update task status, priority, title, or description |

---

## Hackathon Customization Guide

To adapt **Nexorix AI Engine** to any hackathon problem statement (e.g., Healthcare, FinTech, Education, Logistics, Cybersecurity) without rewriting the RAG or Agent core, edit only these files:

1. **`backend/config/domain.js`** — Update `appName`, `domainName`, `description`, `systemRole`, `guidelines`, `citationRules`, and `examplePrompts`.
2. **`backend/prompts/systemPrompt.js`**, **`ragPrompt.js`**, **`agentPrompt.js`** — Customize domain-specific reasoning tone, formatting, or compliance instructions.
3. **`backend/agents/agentTemplates.js`** — Modify or add specialized agent personas and choose which tools each agent can access.
4. **`backend/tools/toolRegistry.js`** — Register new domain tools (e.g., patient lookup, invoice validator, shipment tracker) with validated schemas and `requiresApproval` flags.
5. **`frontend/src/config/appConfig.js`** — Update UI branding, domain badge, mode descriptions, and quick-start prompts.

---

## Security Notes

- Designed as a **local single-user prototype**. Do not expose publicly without adding user authentication, authorization, and tenant-level data isolation.
- Uploaded files are restricted to `.pdf` and `.txt` up to 10 MB.
- Calculator expressions use a strict recursive-descent mathematical parser (never `eval` or `Function`).
- Retrieved document chunks are wrapped in `<untrusted_document_context>` to mitigate document-based prompt injection.
- Persistent database mutations by agents (`task_manager`) require explicit user approval bound by SHA-256 hash to the exact tool name and validated arguments.
