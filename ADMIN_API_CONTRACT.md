# EduPulse Admin & Public Bootstrap API Contract

Base URL: `http://localhost:5000/api/v1`  
Timezone: `Asia/Kolkata` (`+05:30`) | Money: integer **paise** (`INR`) | Auth: `Authorization: Bearer <adminAccessToken>`

---

## Error Format & Codes
All non-2xx responses return:
```json
{ "error": { "code": "FORBIDDEN", "message": "You do not have permission to perform this action." } }
```
Common codes: `UNAUTHORIZED` (`401`), `FORBIDDEN` (`403`), `NOT_FOUND` (`404`), `VALIDATION_ERROR` (`422`/`400`), `INVALID_CREDENTIALS` (`401`), `ALREADY_PAID` (`409`), `ALREADY_CONVERTED` (`409`), `FILE_TOO_LARGE` (`413`), `UNSUPPORTED_IMAGE` (`422`).

---

## RBAC Matrix
| Role | Read Access | Write Access |
|---|---|---|
| `SUPER_ADMIN` | All modules + System Health + Settings | All modules + Settings |
| `STAFF` | All operational modules | Students, Enquiries, Fees, Notices |
| `FACULTY` | All operational modules | Batches, Sessions, Attendance, Exams, Badges |

*(Settings & System Health routes `/admin/settings/*` and `/admin/system/health` are restricted to `SUPER_ADMIN`.)*

---

## 1. Public Bootstrap

### `GET /public/config` (Unauthenticated)
```json
{
  "branding": {
    "instituteName": "EduPulse Academy",
    "institutePhone": "+91 612 250 1234",
    "instituteEmail": "support@edupulse.in",
    "lightLogoUrl": null,
    "darkLogoUrl": null,
    "primaryBrandColor": "#2563EB",
    "customDomain": null
  },
  "auth": {
    "googleLoginEnabled": false,
    "appleLoginEnabled": false,
    "phoneOtpEnabled": true
  },
  "modules": {
    "onlineExamsEnabled": true,
    "liveClassesZoomEnabled": false,
    "transportModuleEnabled": false,
    "focusModeEnabled": true,
    "gamifiedBadgesEnabled": true,
    "whatsappRemindersEnabled": false
  }
}
```

---

## 2. Admin Auth & Profile

- `POST /admin/auth/login` | Body: `{ "email": "admin@edupulse.in", "password": "Admin@123" }`  
  `200`: `{ "accessToken": "...", "refreshToken": "...", "admin": { "id": "...", "name": "Super Admin", "email": "admin@edupulse.in", "role": "SUPER_ADMIN" } }`
- `POST /admin/auth/refresh` | Body: `{ "refreshToken": "..." }` -> `200`: `{ "accessToken": "...", "refreshToken": "..." }`
- `POST /admin/auth/logout` (Bearer) | Body: `{ "refreshToken": "..." }` -> `204`
- `GET /admin/auth/me` (Bearer) -> `200`: `{ "id": "...", "name": "...", "email": "...", "role": "...", "lastLoginAt": "...", "createdAt": "..." }`
- `PATCH /admin/auth/me` (Bearer) | Body: `{ "name": "Updated Name" }` -> `200`
- `POST /admin/auth/change-password` (Bearer) | Body: `{ "currentPassword": "...", "newPassword": "..." }` -> `204`

---

## 3. Dashboard & Global Search

### `GET /admin/dashboard`
```json
{
  "kpis": {
    "activeStudents": { "count": 40, "sparkline": [32, 35, 37, 40] },
    "feesCollected": { "amountPaise": 300000000, "targetPct": 50 },
    "pendingDues": { "amountPaise": 300000000, "overdueCount": 8, "sparkline": [0, 0, 150000000, 150000000] },
    "todayAttendance": { "percentage": 92, "presentCount": 36, "totalCount": 39 }
  },
  "feeTrends": [
    { "month": "2026-11", "collectedPaise": 75000000, "pendingPaise": 150000000 }
  ],
  "todayLiveBatches": [
    { "id": "...", "batchId": "...", "batchName": "JEE Adv 2027 - A", "type": "CLASS", "subject": "Physics", "topic": "Electrostatics", "room": "Room 201", "faculty": "Dr. Mehta", "startTime": "...", "endTime": "...", "status": "SCHEDULED" }
  ],
  "upcomingDues": [
    { "installmentId": "...", "studentId": "...", "studentName": "Aarav Sharma", "rollNo": "EP-2027-001", "batchName": "JEE Adv 2027 - A", "title": "Installment 3", "amountPaise": 3750000, "dueDate": "2026-12-05", "status": "DUE_SOON" }
  ]
}
```

### `GET /admin/search?q=Aarav`
`200`: `{ "students": [...], "batches": [...], "receipts": [...] }`

---

## 4. Students & Enquiries (`SUPER_ADMIN`, `STAFF` writes)

- `GET /admin/students?batchId=&q=&page=1&limit=25` -> `{ "total": 40, "page": 1, "limit": 25, "items": [...] }`
- `POST /admin/students` | Body: `{ "name", "batchId", "mobile", "email"?, "guardianName", "password"?, "language"?, "idCardValidTill"? }` -> `201` (auto-generates `rollNo`)
- `GET /admin/students/:id` -> `200` 360° profile (`profile`, `streak`, `installments`, `receipts`, `recentAttendance`, `examResults`, `badges`)
- `PATCH /admin/students/:id` -> `200`
- `POST /admin/students/:id/reset-password` | Body: `{ "newPassword": "..." }` -> `204`
- `GET /admin/enquiries?stage=` -> `{ "items": [...] }`
- `POST /admin/enquiries` -> `201`
- `PATCH /admin/enquiries/:id` -> `200`
- `POST /admin/enquiries/:id/convert` | Body: `{ "batchId", "totalFeePaise", "installmentCount", "firstDueDate"?, "interval": "MONTHLY"|"QUARTERLY", "customDueDates"?, "password"? }` -> `201` `{ "student": {...}, "installmentCount": 4 }`

---

## 5. Batches, Sessions & Attendance (`SUPER_ADMIN`, `FACULTY` writes)

- `GET /admin/batches` -> `{ "items": [...] }`
- `POST /admin/batches` | Body: `{ "name", "course", "academicYear", "isActive"? }` -> `201`
- `PATCH /admin/batches/:id` -> `200`
- `GET /admin/sessions?batchId=&from=&to=` -> `{ "items": [...] }`
- `POST /admin/sessions` | Body: `{ "batchId", "type": "CLASS"|"STUDY_SPRINT"|"TEST", "subject", "topic", "room"?, "faculty"?, "startTime", "endTime", "status"? }` -> `201`
- `PATCH /admin/sessions/:id` -> `200`
- `DELETE /admin/sessions/:id` -> `204`
- `GET /admin/attendance?batchId=&date=&sessionId=` -> `{ "items": [...] }`
- `POST /admin/attendance/bulk` | Body: `{ "sessionId", "records": [{ "studentId", "status": "PRESENT"|"LATE"|"ABSENT"|"EXCUSED" }], "notifyAbsent": true }` -> `200` `{ "updated": 15 }`

---

## 6. Exams & Badges (`SUPER_ADMIN`, `FACULTY` writes)

- `GET /admin/exams?batchId=` -> `{ "items": [...] }`
- `POST /admin/exams` | Body: `{ "batchId", "title", "subject", "date": "YYYY-MM-DD", "maxScore": 300, "isPublished"?: false }` -> `201`
- `PATCH /admin/exams/:id` -> `200`
- `POST /admin/exams/:id/scores` | Body:
  ```json
  {
    "publish": true,
    "scores": [
      {
        "studentId": "...",
        "score": 248,
        "sections": [
          { "subject": "Physics", "score": 88, "maxScore": 100, "correct": 24, "incorrect": 2, "unattempted": 4 }
        ]
      }
    ]
  }
  ```
  `200`: `{ "examId": "...", "processed": 15, "published": true }` (auto-calculates percentage, rank, batchSize, and evaluates auto-badges).
- `GET /admin/badges` -> `{ "items": [...] }`
- `POST /admin/badges` | Body: `{ "code", "title", "description", "icon": "sun"|"flame"|"trophy"|"rocket"|"medal" }` -> `201`
- `POST /admin/badges/award` | Body: `{ "studentId", "badgeId" }` -> `200`

---

## 7. Fees & Notices (`SUPER_ADMIN`, `STAFF` writes)

- `GET /admin/fees/installments?studentId=&status=` -> `{ "items": [...] }`
- `POST /admin/fees/installments` | Body: `{ "studentId", "title", "amountPaise", "dueDate": "YYYY-MM-DD" }` -> `201`
- `POST /admin/fees/collect` | Body: `{ "installmentId", "method": "UPI"|"CASH"|"CARD"|"BANK_TRANSFER", "paymentId"? }` -> `200` (returns receipt with sequential `EPA-XXXX`)
- `GET /admin/receipts/:id/pdf` -> `200` `application/pdf`
- `POST /admin/fees/remind` | Body: `{ "installmentIds"?: [...], "studentIds"?: [...] }` -> `200` `{ "notifiedStudents": 5 }`
- `GET /admin/notices` -> `{ "items": [...] }`
- `POST /admin/notices` | Body: `{ "title", "body", "category", "priority": "NORMAL"|"URGENT", "batchId"?: null, "sendPush": true }` -> `201`
- `PATCH /admin/notices/:id` -> `200`
- `DELETE /admin/notices/:id` -> `204`

---

## 8. Settings & Read-Only System Health (`SUPER_ADMIN` only)

Secret fields in `GET` responses are ALWAYS returned as `{ "isSet": boolean, "masked": "••••••••1234" | null }`. Sending a masked value or omitting it in `PATCH` preserves the existing encrypted secret.

1. **Branding:**
   - `GET /admin/settings/branding` | `PATCH /admin/settings/branding`
   - `POST /admin/settings/branding/logo` (`multipart/form-data`: `file` + `mode: "light"|"dark"`, PNG/JPEG/WebP/SVG ≤2MB) -> `200` `{ "mode": "light", "url": "..." }`
2. **Auth & Security:**
   - `GET /admin/settings/auth` | `PATCH /admin/settings/auth` (`googleLoginEnabled`, `appleLoginEnabled`, `phoneOtpEnabled`, `firebaseApiKey`, `firebaseProjectId`, `googleClientId`, `appleClientId`)
3. **Payment Gateways:**
   - `GET /admin/settings/payments` | `PATCH /admin/settings/payments` (`razorpayMode`: `"TEST"|"LIVE"`, `razorpayKeyId`, `razorpayKeySecret`, `razorpayWebhookSecret`)
   - `POST /admin/settings/payments/razorpay/test` -> `200` `{ "ok": true, "mode": "TEST", "latencyMs": 12, "message": "..." }`
4. **System Health (Strictly Read-Only):**
   - `GET /admin/system/health` -> `200`:
     ```json
     {
       "database": { "status": "UP", "latencyMs": 3 },
       "server": { "status": "UP", "uptimeSeconds": 120, "nodeVersion": "v20.18.0", "environment": "development", "memoryMb": { "rss": 95, "heapUsed": 48 } },
       "cronJobs": [
         { "jobName": "fee-status-sync", "schedule": "0 0 * * *", "status": "IDLE", "lastRunAt": null, "nextRunAt": null, "lastDurationMs": null, "lastError": null }
       ]
     }
     ```
5. **Communications & SMTP:**
   - `GET /admin/settings/communications` | `PATCH /admin/settings/communications`
   - `POST /admin/settings/communications/smtp/test` -> `200` `{ "ok": true, "message": "..." }`
6. **Module Feature Toggles:**
   - `GET /admin/settings/modules` | `PATCH /admin/settings/modules` (`onlineExamsEnabled`, `liveClassesZoomEnabled`, `transportModuleEnabled`, `focusModeEnabled`, `gamifiedBadgesEnabled`, `whatsappRemindersEnabled`, `weeklyFocusGoalMinutes`)


---

## 9. Admin User Management (`SUPER_ADMIN` only)

- `GET /admin/users` -> `{ "items": [...] }`
- `POST /admin/users` | Body: `{ "name", "email", "password", "role": "SUPER_ADMIN"|"STAFF"|"FACULTY", "isActive"?: true }` -> `201`
- `PATCH /admin/users/:id` | Body: `{ "name"?, "role"?, "isActive"?, "password"? }` -> `200`


---

## 10. Study Materials, Videos, Gate QR, Leaves, Doubts & Assignments

### Study Materials (`/admin/materials`)
- `GET /admin/materials?batchId=&subject=&q=` -> `{ "items": [...] }`
- `POST /admin/materials` (`SUPER_ADMIN`, `FACULTY`) `multipart/form-data`: `file` (PDF <= 15MB), `title`, `subject`, `topic`?, `batchId`?, `notifyStudents` -> `201`
- `GET /admin/materials/:id/download` -> `200` `application/pdf`
- `DELETE /admin/materials/:id` (`SUPER_ADMIN`, `FACULTY`) -> `204`

### Hybrid Live Classes & Zoom Settings
- `POST /admin/sessions` & `PATCH /admin/sessions/:id` accept optional `meetingUrl`, `meetingProvider` (`ZOOM` | `MEET` | `YOUTUBE_LIVE` | `CUSTOM`), `autoCreateZoom` (`boolean`).
- `GET /admin/settings/live-classes` | `PATCH /admin/settings/live-classes` (`SUPER_ADMIN` only): `liveClassesZoomEnabled`, `zoomAccountId`, `zoomClientId`, `zoomClientSecret` (encrypted/masked).

### Recorded Video Lectures (`/admin/videos`)
- `GET /admin/videos?batchId=&subject=` -> `{ "items": [...] }`
- `POST /admin/videos` (`SUPER_ADMIN`, `FACULTY`) | Body: `{ "batchId"?, "subject", "topic"?, "title", "videoProvider": "YOUTUBE"|"VIMEO"|"S3"|"CUSTOM", "videoUrl", "thumbnailUrl"?, "durationSeconds"?, "isPublished"?, "notifyStudents"? }` -> `201`
- `PATCH /admin/videos/:id` | `DELETE /admin/videos/:id`

### Gate QR Verification
- `POST /admin/gate/verify-qr` | Body: `{ "qrPayload": "..." }` -> `200` `{ "valid": true, "verifiedAt": "...", "student": { "id", "name", "rollNo", "batch", "course", "avatarUrl", "validTill", "hasOverdueFee" } }`

### Leave Requests (`/admin/leaves`)
- `GET /admin/leaves?status=PENDING|APPROVED|REJECTED` -> `{ "items": [...] }`
- `PATCH /admin/leaves/:id` | Body: `{ "status": "APPROVED"|"REJECTED", "adminRemark"? }` -> `200`

### Doubts Q&A (`/admin/doubts`)
- `GET /admin/doubts?batchId=&status=OPEN|ANSWERED|CLOSED` -> `{ "items": [...] }`
- `POST /admin/doubts/:id/replies` | Body: `{ "message": "..." }` -> `201`
- `PATCH /admin/doubts/:id` | Body: `{ "status": "OPEN"|"ANSWERED"|"CLOSED" }` -> `200`

### Assignments (`/admin/assignments`)
- `GET /admin/assignments?batchId=` -> `{ "items": [...] }`
- `POST /admin/assignments` (`SUPER_ADMIN`, `FACULTY`) | Body: `{ "batchId"?, "subject", "title", "description", "attachmentUrl"?, "dueDate": "YYYY-MM-DD", "maxScore"?, "notifyStudents"? }` -> `201`
- `DELETE /admin/assignments/:id` -> `204`
- `GET /admin/assignments/:id/submissions` -> `{ "items": [...] }`
- `PATCH /admin/assignments/submissions/:id` | Body: `{ "score"?, "feedback"? }` -> `200`
