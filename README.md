# EduPulse API (`edupulse-api`)

Standalone Express.js + TypeScript + Zod + PostgreSQL + Prisma backend for the **EduPulse Student App (v1.1)** and **EduPulse Admin Panel**.

## Prerequisites
- Node.js 20 LTS (or Node 22)
- Docker & Docker Compose (for local PostgreSQL) or a hosted PostgreSQL URL (Supabase/Neon/RDS)

## Quick Start

```bash
# 1. Start local PostgreSQL
docker compose up -d

# 2. Configure environment
cp .env.example .env

# 3. Install dependencies & generate Prisma client
npm install
npx prisma generate

# 4. Run database migrations & seed realistic data
npx prisma migrate dev --name init
npm run prisma:seed

# 5. Typecheck & start dev server
npm run typecheck
npm run dev
```

API runs on `http://localhost:5000` (`GET /health`).

## Seeded Accounts
- **Student (Aarav Sharma):** Roll No `EP-2027-001` | Mobile `+919876543210` | Password `Student@123` | Dev OTP `123456`
- **Super Admin:** `admin@edupulse.in` / `Admin@123`
- **Staff:** `staff@edupulse.in` / `Staff@123`
- **Faculty:** `faculty@edupulse.in` / `Faculty@123`

## Companion Files
- `ADMIN_API_CONTRACT.md` — Full Admin, Settings, System Health & Public Bootstrap API reference for building the Vite + React Admin Panel.
- `requests/api.http` — Ready-to-run VS Code REST Client requests.
"# eduPulse-Backend" 
