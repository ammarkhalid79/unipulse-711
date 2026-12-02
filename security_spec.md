# Phase 0: Security Specification & Payload-First TDD

## 1. Core Data Invariants
1. **Self-Role Isolation**: A user can never create or update their own `role` to `organizer`, `advisor`, or `admin` (except the verified bootstrap admin email during initial provisioning).
2. **PII Isolation**: `users/{uid}` contains `email`. Only the profile owner, an advisor, or an admin may read (`get`) a user profile. Only advisors and admins may `list` users.
3. **Verified Identity Gate**: Every write operation requires `request.auth != null && request.auth.token.email_verified == true`.
4. **Immutable Audit & Identity Fields**: `createdAt`, `uid`, `email`, and `actorUid` are immutable after creation; `auditLogs` cannot be updated or deleted by any client.
5. **Event Workflow Integrity**: Only advisors/admins can transition an event from `submitted` to `approved`. Once `completed`, an event cannot be modified except by an `admin`.
6. **Registration Uniqueness & Master Gate**: Registrations live at `events/{eventId}/registrations/{uid}` and validate parent event existence. Feedback is permitted only when the attendee's registration has `checkedIn == true`.
7. **Venue Lock Exclusivity**: `venueSlots/{venueId_date_hour}` cannot be overwritten (`allow create` only when absent).
8. **Strict Key & Size Enforcement**: Every collection uses `hasAll` + `hasOnly` on create, `affectedKeys().hasOnly()` on update, `isValidId()` on path variables, and `.size()` limits on all strings and lists.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Privilege Escalation on Create**: Student submits `POST /users/{uid}` with `{ role: "admin" }`. -> **MUST DENY**.
2. **Self-Role Upgrade on Update**: Student updates `users/{uid}` changing `role` from `"student"` to `"organizer"`. -> **MUST DENY**.
3. **Shadow Ghost Field Injection**: User updates `users/{uid}` adding `{ isVerifiedAdmin: true }`. -> **MUST DENY**.
4. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `users/{uid}`. -> **MUST DENY**.
5. **PII Scraping (`get` & `list`)**: Student A tries to `get(/users/studentB)` or `list(/users)`. -> **MUST DENY**.
6. **Fake Server Timestamp**: User creates `users/{uid}` with client-forged `createdAt` not equal to `request.time`. -> **MUST DENY**.
7. **ID Poisoning**: User attempts to write `users/<1500-char-invalid-id>` with special characters. -> **MUST DENY**.
8. **Event Approval Bypass**: Organizer attempts to transition `events/{id}.status` from `"submitted"` to `"approved"`. -> **MUST DENY**.
9. **Double-Booked Venue Slot Overwrite**: Organizer attempts to `update` an existing `venueSlots/{slotId}` to steal a slot. -> **MUST DENY**.
10. **Feedback Without Check-In**: Student with `checkedIn: false` attempts to write `events/{id}/feedback/{uid}`. -> **MUST DENY**.
11. **Audit Log Tampering**: Admin or user attempts to `update` or `delete` an `auditLogs/{logId}` document. -> **MUST DENY**.
12. **Terminal Event Mutation**: Organizer attempts to modify a `completed` event's `capacity` or `status`. -> **MUST DENY**.
