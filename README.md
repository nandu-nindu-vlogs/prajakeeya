# 🏛 ಪ್ರಜಾಕೀಯ | Prajakeeya
## Zero-Corruption Digital Governance System

---

## 🚀 Quick Start (2 commands)

```bash
# 1. Install all dependencies
cd prajakeeya
npm run install:all

# 2. Start everything (server + client)
npm run dev
```

- **Frontend**: http://localhost:5173
- **API**: http://localhost:3001

---

## 🔑 Demo Login Accounts

| Role | Email | Password |
|------|-------|----------|
| Citizen / ನಾಗರಿಕ | citizen1@gmail.com | citizen123 |
| Officer / ಅಧಿಕಾರಿ | officer1@prajakeeya.gov | officer123 |
| Admin / ನಿರ್ವಾಹಕ | admin@prajakeeya.gov | admin123 |
| Auditor / ಲೆಕ್ಕ | auditor@prajakeeya.gov | auditor123 |

---

## 🎯 Demo Flow (5 minutes to wow)

### 1. Citizen Journey
- Login as **citizen1@gmail.com**
- Go to **My Files** → see existing applications with real-time status
- Click **Submit** → file a new application
- Watch the immutable ledger record the action

### 2. Officer Action
- Login as **officer1@prajakeeya.gov**
- See pending files waiting for action
- **Approve or Reject** with a note
- Every action is hash-chained in the ledger

### 3. Fraud Detection (Most Impressive!)
- Login as **officer1**
- Go to **Beneficiaries** → click **Add**
- Try adding Aadhaar `4444-5555-6666` in "PM Kisan Samman Nidhi"
- 🚨 System instantly blocks it as a **DUPLICATE** — ghost beneficiary detected!

### 4. 3-Way Financial Match
- Login as **admin@prajakeeya.gov**
- Go to **Finance** → try creating a PO > remaining budget
- 🚨 Budget ceiling enforcement blocks it!
- On existing POs: Confirm GR → Submit Invoice with wrong amount → 3-Way Match FAILS!

### 5. Sealed Bidding
- Go to **Tenders** → submit a bid on Road Repair Contract
- As admin: click **Auto-Score & Award** → sealed bids revealed and auto-scored

### 6. Chain Integrity Verification
- Login as **auditor@prajakeeya.gov**
- Go to **Transparency** → click **Verify Chain**
- ✅ "Chain intact — no tampering detected"

---

## 🏗 Architecture

```
prajakeeya/
├── server/              # Node.js + Express API
│   ├── db/             # SQLite schema + seed data
│   ├── middleware/     # JWT auth + RBAC
│   ├── routes/         # All API endpoints
│   └── services/       # Ledger (hash chain) + Anomaly detection
└── client/             # React + Vite + Tailwind
    └── src/
        ├── pages/      # All UI pages
        ├── components/ # Reusable components
        ├── context/    # Auth context
        └── api/        # API calls
```

## 🔒 Corruption-Proof Mechanisms

1. **Immutable Ledger** — SHA-256 hash chain, every write creates a block
2. **Zero Discretion** — SLA auto-escalates if officer doesn't act in 48h
3. **Ghost-Proof** — Aadhaar deduplication blocks duplicate beneficiaries
4. **Sealed Bids** — Encrypted until deadline, auto-scored by algorithm
5. **3-Way Match** — PO + Goods Receipt + Invoice must all match
6. **AI Anomaly Detection** — Rapid approvals, vendor concentration, budget alerts
7. **RBAC** — Role-based access, no one sees what they shouldn't

---

Built for Prajakeeya · ಭ್ರಷ್ಟಾಚಾರ ರಹಿತ ಡಿಜಿಟಲ್ ಆಡಳಿತ

## 🧭 Accountability, responsibility and transparency suite

**Language:** every screen has a ಕನ್ನಡ / English switch (top bar and sign-in page). The choice is saved in the browser.

| Area | What it does | Where |
|---|---|---|
| Delay compensation (Sakala) | Late files owe the citizen ₹20/day (cap ₹500) and the same is recorded as a penalty on the officer | `/accountability`, file page |
| Auto-escalation | Every 15 min, files past their time limit move officer → supervisor → department head | server cron |
| Reasoned rejection | A rejection must cite a rule from a fixed list | file page |
| Appeals | A rejected citizen appeals; a different officer decides | file page, `/accountability` |
| Public scorecard | On-time rate, rejections, appeals lost, ratings, penalties per officer and department | `/scorecard` |
| Whistleblower channel | Anonymous, encrypted tips; only the auditor can read; every read is logged | `/whistleblower` |
| Citizen charter | Documents, fee, time limit and responsible officer for each service | `/charter` |
| Proof of work + milestone payments | Geotagged photo per milestone, officer inspection, payment only after verification | `/works` |
| Delegation log | Officers hand files to a substitute while on leave | `/accountability` |
| Contractor rating & blacklist | Score from delays, failed inspections, objections, mismatches; auto-debar below 50 | `/works` |
| Beneficial ownership | Contractors declare owners; conflicts with officials and shared owners are flagged | `/works` |
| Sealed bids | Bid amounts are AES-encrypted until the deadline; award only after opening | `/procurement` |
| Social audit, participatory budgeting, promise tracker, budget map | Public pages for residents | `/social-audit`, `/pb`, `/promises`, `/budget` |
| Open data | OCDS 1.1 JSON/CSV export, procurement red flags, daily ledger anchors | `/open-data` |

New demo accounts: department heads `head.revenue@prajakeeya.gov` (also `.pwd`, `.health`, `.education`, `.welfare`, `.water`) and `officer4@prajakeeya.gov`, all with password `officer123`.

### MLA / MP constituencies and calls

- Citizens choose their MLA (assembly) and MP (Lok Sabha) constituency when they register. The MP constituency is filled in from the MLA one.
- Projects, Budget Tracker, Promise Tracker, Social Audit and Ward Budget Voting have a constituency filter that starts on the citizen's own MLA area.
- `/representatives` shows each MLA and MP with a one-month public calendar: call hours, sessions (no calls), and public meetings.
- Citizens can book a 20-minute phone or video call only with their own MLA or MP, about a serious issue from a fixed list, with a description of at least 30 characters. One open call per representative at a time.
- The MLA or MP confirms (video calls get a Jitsi link), declines with a reason, or marks the call done with what was agreed. Every step is written to the ledger, and counts of calls held and declined are public.
- Demo representative logins: `mla.jayanagar@prajakeeya.gov` and `mp.bengalurusouth@prajakeeya.gov`, password `rep123`. `citizen1@gmail.com` lives in Jayanagar (Bengaluru South).

### Keys and settings

Secrets are kept outside the database. Set them as environment variables, or let the server create them in `server/keys/` (git-ignored) on first start:

- `BID_SEAL_KEY`: encrypts bid amounts until opening
- `LEDGER_HMAC_KEY`: signs every ledger block, so a database writer cannot rebuild the chain
- `WHISTLE_KEY`: encrypts whistleblower tips
- `LEDGER_ANCHOR_WEBHOOK` (optional): where the daily ledger head hash is also posted; it is always appended to `server/anchors/anchors.jsonl`
- `NOTIFY_WEBHOOK` (optional): SMS/WhatsApp gateway for status notifications
