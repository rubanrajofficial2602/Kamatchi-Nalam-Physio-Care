# Security Specification — Kamatchi Nalam Physio Care

## 1. Data Invariants
1. **Master Gate & PII Isolation**: Patient contact details (`patientName`, `patientPhone`, `patientEmail`, `notes`) reside strictly in `/appointments/{appointmentId}`. Public slot availability reads use `/slotLocks/{slotId}`, which contains zero PII.
2. **Atomic Booking Lock**: Creating an `/appointments/{appointmentId}` document requires the corresponding `/slotLocks/{appointmentDate}_{slotKey}` document to be created in the same atomic batch (`existsAfter` + `getAfter` validation), preventing double bookings and orphaned slots.
3. **Owner-Bound Appointment Queries**: Non-admin users can only `get` and `list` appointments where `resource.data.userId == request.auth.uid`.
4. **Verified Identity & Admin Role Verification**: All client writes require `request.auth != null && request.auth.token.email_verified == true`. Admin privileges require either verified runtime admin email (`rubanrajofficial2602@gmail.com`) or existence in `/admins/{uid}`.
5. **Terminal State Locking & Admin Rescheduling**: Once an appointment reaches `completed` or `cancelled`, non-admins cannot modify it. Patients can only transition their own `pending` or `confirmed` appointment to `cancelled` (updating only `status` and `updatedAt`). Admins can edit patient/clinical fields or reschedule non-cancelled appointments only alongside an atomic `slotLocks` check, and can edit blocked slot reasons or delete records.
6. **Testimonial Moderation & Editing**: Public queries can only read `status == 'approved'` testimonials. Non-admins can only submit testimonials with `status == 'pending'`. Only admins can edit testimonial content, set `status` to `'approved'` or `'hidden'`, or delete reviews.
7. **Split CMS Isolation**: Public website copy/services/media reside in `/clinicCmsPublic/main` (`allow get: if isValidId(docId) && (docId == 'public' || docId == 'main' || isAdmin())`, `allow write: if isAdmin()`), whereas sensitive billing fees, UPI merchant IDs, and desk notices reside strictly in `/clinicCmsDesk/main` (`allow read, write: if isAdmin()`).
8. **Admin-Only Clinical & Financial Ledgers**: All operational collections (`/clinicPatients`, `/deskBookings`, `/clinicSlotBlocks`, `/clinicInvoices`, `/clinicClinicalNotes`, `/clinicAssessments`, `/clinicExpenses`, `/clinicIncomes`, `/clinicInventory`) strictly deny unauthenticated and non-admin access, validate strict key allowlists (`hasAll` + `hasOnly`), enforce string/array size limits, protect immutable `createdAt`, and validate server timestamps (`request.time`).

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Appointment Create**: `auth: null` -> create `/appointments/apt1`.
2. **Unverified Email Spoof**: `auth: { uid: 'u1', token: { email: 'rubanrajofficial2602@gmail.com', email_verified: false } }` -> read/list `/appointments` or `/clinicPatients`.
3. **Identity Spoofing on Create**: `auth: { uid: 'u1', email_verified: true }` -> create `/appointments/apt1` with `userId: 'u2'`.
4. **Shadow Field Injection**: Create `/clinicPatients/p1` or `/appointments/apt1` with extra key `isVipOverride: true`.
5. **Client Timestamp Forgery**: Create `/clinicPatients/p1` or `/appointments/apt1` with `createdAt` != `request.time`.
6. **Privilege Escalation on Appointment Create**: Patient creates `/appointments/apt1` with `status: 'confirmed'` instead of `'pending'`.
7. **Cross-User Appointment Read**: `u1` attempts `get` or `list` on `/appointments` belonging to `u2`.
8. **Orphaned Appointment Without SlotLock**: Create `/appointments/apt1` without creating `/slotLocks/{date}_{slotKey}` in the same batch.
9. **Post-Completion State Tampering**: Patient attempts to update `status` on an already `completed` appointment.
10. **Non-Admin Clinical Ledger Read/Write**: Signed-in patient `u1` attempts to `list` `/clinicPatients` or read `/clinicCmsDesk/main` or `/clinicInvoices`.
11. **Self-Promotion to Admin**: Non-admin `u1` attempts to write `/admins/u1`.
12. **Resource Poisoning / Oversized Payload**: `patientName` > 120 chars, `appointmentId` > 128 chars, invalid ID characters, or unbounded arrays on `/clinicInvoices` or `/clinicClinicalNotes`.
