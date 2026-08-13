# R1 School - Complete API & Backend Architecture Documentation

## 1. Executive System Overview
**R1 School** backend is engineered as a enterprise hybrid architecture integrating **Supabase** (PostgreSQL, Auth, RLS, Realtime, Deno Edge Functions) and **Firebase** (Cloud Storage, Cloud Messaging, Hosting).

---

## 2. Authentication & Authorization Flow
- **Providers**: Google OAuth 2.0, Apple ID / iCloud, Facebook Login, Phone SMS (Twilio/Supabase SMS), Anonymous Guest.
- **Tokens**: RSA-256 Signed JWTs issued by Supabase Auth with custom claims (`role`, `permissions`).
- **Session Management**: Multi-device login tracking via `devices` and `sessions` tables with remote session kill capabilities.

---

## 3. Core REST & RPC Endpoints (Supabase PostgREST Layer)

### 3.1 Academic Hierarchy & Dashboard
- `GET /rest/v1/stages` - Fetch all educational stages (Stage 1, Stage 2, Stage 4).
- `GET /rest/v1/levels?stage_id=eq.{stage_id}` - List levels (Level 1..15) associated with stage.
- `GET /rest/v1/courses?select=*,subjects(*),profiles(*)` - Get list of published courses.
- `GET /rest/v1/view_student_subject_performance?student_id=eq.{user_id}` - Student evolution scorecard ("Tableau" & "Graphs").

### 3.2 Gamification & Leaderboards
- `POST /rest/v1/rpc/add_xp_to_user` - Atomically add XP, increment user level, and record ledger entry.
- `GET /rest/v1/view_global_leaderboard?limit=100` - Fetch real-time global leaderboard rankings.

### 3.3 AI Assistant (Nvidia NIM LLM Subsystem)
- `POST /functions/v1/nvidia-llm-chat` - Send query to Nvidia NIM API (`meta/llama-3.3-70b-instruct` or `deepseek-ai/deepseek-r1`). Features auto-key rotation, context building, and conversation persistence.
- `POST /rest/v1/rpc/match_course_embeddings` - Vector cosine similarity search (`pgvector`) across PDF & lesson course materials for RAG response synthesis.

### 3.4 Push Notifications (Firebase FCM Bridge)
- `POST /functions/v1/push-notifications` - Dispatches FCM notifications to registered iOS, Android, and Web devices.

---

## 4. Realtime Channels (WebSockets)
- `realtime:chat_rooms:room_id=eq.{room_id}` - Instant direct & group chat messaging.
- `realtime:notifications:user_id=eq.{user_id}` - Real-time push alerts for level-ups, grades, and friend requests.
- `realtime:leaderboards:time_frame=eq.all_time` - Live position updates on leaderboard.

---

## 5. Security & Compliance
- **Row Level Security (RLS)**: Enforced across all 50+ database tables.
- **Database Auditing**: Automatic trigger-based logging of all `INSERT`, `UPDATE`, and `DELETE` operations into `audit_logs`.
- **SQL Injection & XSS Protection**: Parameterized queries via PostgREST and input sanitization in Edge Functions.
