# ⚡ SmartWrite AI

> **Context-Aware Content Generation & Auto-Update Engine**
> Hackathon MVP — Full-stack Node.js + React + GPT-4o + RAG

---

## 🚀 What it does

| Feature | Description |
|---|---|
| **FAQ Ranker** | Ranks your support FAQs by view count + helpful votes + engagement score. Real-time voting, AI answer refresh, category filtering. |
| **AI Content Generator** | Generate brand-accurate blogs, docs, landing pages, or FAQ answers in seconds — grounded in your company knowledge base (RAG). |
| **Content Auto-Updater** | Paste old content + describe new features → AI detects outdated sections and rewrites them precisely. |
| **Knowledge Base** | Manage your company's product info, brand voice, pricing, and audience data — used as RAG context for all AI operations. |

---

## 🏗 Architecture

```
smartwrite-ai/
├── backend/          Express.js REST API
│   ├── server.js       Entry point + middleware
│   ├── database.js     Zero-dependency JSON file store (swap for PostgreSQL)
│   ├── routes/
│   │   ├── faq.js      FAQ CRUD + ranking + voting
│   │   ├── content.js  AI generation + auto-update
│   │   └── knowledge.js  Knowledge base CRUD
│   └── services/
│       └── openai.js   GPT-4o + RAG context injection
└── frontend/         React 18 + Vite + Tailwind CSS
    └── src/components/
        ├── FAQDashboard.jsx
        ├── ContentGenerator.jsx
        ├── ContentUpdater.jsx
        └── KnowledgeBase.jsx
```

**FAQ Ranking Score Formula:**
```
score = (view_count × 0.3) + (helpful_votes × 1.0) − (not_helpful_votes × 0.5)
```

**RAG Pipeline:**
```
User prompt → keyword extraction → knowledge base search
→ top-4 relevant entries → injected into system prompt → GPT-4o → output
```

---

## ⚡ Quick Start

### Prerequisites
- Node.js 18+
- OpenAI API key

### 1. Backend

```bash
cd backend
cp .env.example .env
# Edit .env → add your OPENAI_API_KEY
npm install
npm start
# → API running at http://localhost:3001
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
# → App running at http://localhost:5173
```

### 3. Open the app

Navigate to **http://localhost:5173** and you'll see 10 pre-seeded FAQs and 5 knowledge base entries ready to go.

---

## 📡 API Reference

### FAQs

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/faqs` | List ranked FAQs (params: `category`, `sort`, `search`, `limit`, `offset`) |
| `GET` | `/api/faqs/stats` | Dashboard stats (total views, satisfaction rate, top FAQ) |
| `GET` | `/api/faqs/:id` | Single FAQ |
| `POST` | `/api/faqs` | Create FAQ (`question`, `answer`, `category`, `tags`, `aiGenerate`) |
| `PATCH` | `/api/faqs/:id` | Update FAQ |
| `DELETE` | `/api/faqs/:id` | Delete FAQ |
| `POST` | `/api/faqs/:id/view` | Increment view count + recalculate score |
| `POST` | `/api/faqs/:id/vote` | Vote (`body: { vote: "helpful" | "not_helpful" }`) |
| `POST` | `/api/faqs/:id/ai-refresh` | AI-regenerate the answer using knowledge base |

### Content

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/content/generate` | Generate content (body: `productName`, `features`, `targetAudience`, `contentType`, `tone`, `keywords`) |
| `POST` | `/api/content/update` | Auto-update content (body: `existingContent`, `featureChanges`, `productName`) |
| `GET` | `/api/content/history` | Content generation history |
| `GET` | `/api/content/history/:id` | Single history entry |
| `DELETE` | `/api/content/history/:id` | Delete entry |

### Knowledge Base

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/knowledge` | List entries (params: `type`, `search`) |
| `POST` | `/api/knowledge` | Add entry (`title`, `content`, `type`, `tags`) |
| `PATCH` | `/api/knowledge/:id` | Update entry |
| `DELETE` | `/api/knowledge/:id` | Delete entry |

### Content Types

| Value | Output |
|---|---|
| `blog` | SEO blog post with title, sections, CTA |
| `documentation` | Technical docs with step-by-step instructions |
| `landing_page` | Hero, feature highlights, social proof, CTA copy |
| `faq_answer` | 2-4 sentence accurate support response |

---

## 🧠 Key Differentiators vs ChatGPT / Jasper

1. **Company knowledge as RAG** — output is grounded in YOUR data, not generic hallucinations
2. **Auto-update existing content** — no other tool detects outdated sections and surgically rewrites them
3. **FAQ ranking intelligence** — combines views + votes into a score, surfaces what your users actually need
4. **All-in-one content ops** — generate, maintain, and rank from one interface

---

## 🔧 Tech Stack

| Layer | Tech |
|---|---|
| Backend | Node.js, Express.js |
| Database | JSON file store (zero-dep; swap for PostgreSQL + pgvector for production RAG) |
| AI | OpenAI GPT-4o |
| RAG | Keyword-scored retrieval from knowledge base |
| Frontend | React 18, Vite, Tailwind CSS, Lucide icons |
| Markdown | react-markdown |

---

## 📈 Roadmap (post-hackathon)

- [ ] Vector embeddings (pgvector / Pinecone) for true semantic RAG
- [ ] Multi-workspace / team support
- [ ] Scheduled content audits (cron + auto-update)
- [ ] Integrations: Notion, Confluence, Ghost CMS
- [ ] SEO scoring and keyword gap analysis
- [ ] Brand voice fine-tuning on your historical content

---

Built with ❤️ for the hackathon. Powered by GPT-4o + RAG.
