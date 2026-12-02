# University Event Management System — Module Architecture

This application is organized into **8 independent domain modules** under `src/modules/<name>/` backed by shared infrastructure in `src/shared/`.

## Architectural Rules
1. **Strict Module Isolation**: Each module lives in `src/modules/<name>/` with its own `components/`, `pages/`, `hooks/`, `services/`, and `types/` directories.
2. **Single Public Entrypoint**: External consumers (like `src/App.tsx` or another module) import only from `src/modules/<name>/index.ts`, never deep internal files.
3. **Service-Layer Firestore Boundary**: All Firestore and Storage calls happen inside `services/*.ts` files using `handleFirestoreError()` from `src/shared/firebase/`. UI components never call `getDoc`/`setDoc`/`onSnapshot` directly.
4. **Shared Core (`src/shared/`)**:
   - `shared/firebase/`: Firebase initialization (`VITE_FIREBASE_*`), connection test, and structured error handler.
   - `shared/auth/`: `AuthProvider` and `useAuth()` combining Firebase Authentication with the live `users/{uid}` Firestore document.
   - `shared/guards/`: `ProtectedRoute`, `RoleGuard`, and `GuestOnlyRoute`.
   - `shared/layout/`: Role-aware `AppShell` (sidebar + top header) and navigation config.
   - `shared/ui/`: Design-system primitives (`Button`, `Card`, `Input`, `Select`, `Modal`, `Toast`, `DataTable`, `ErrorBoundary`, etc.).
   - `shared/utils/`: UTC-to-`Asia/Karachi` formatters and configurable university email domain policy.

## Module Map & Connections

| Order | Module | Path | Primary Firestore Collections | Role Access |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Auth & Users** | `src/modules/auth/` | `users/{uid}`, `settings/auth`, `auditLogs/{id}` | All roles (directory: Advisor/Admin) |
| 2 | **Events** | `src/modules/events/` | `events/{eventId}`, `societies/{id}` | All (create: Organizer; approve: Advisor/Admin) |
| 3 | **Registration** | `src/modules/registrations/` | `events/{eventId}/registrations/{uid}`, `events/{eventId}/waitlist/{uid}` | Student, Organizer, Advisor, Admin |
| 4 | **Venues & Booking** | `src/modules/venues/` | `venues/{id}`, `venueSlots/{venueId_date_hour}` | Organizer, Advisor, Admin |
| 5 | **Attendance** | `src/modules/attendance/` | `events/{eventId}/registrations/{uid}` | Organizer, Advisor, Admin |
| 6 | **Notifications** | `src/modules/notifications/` | `notifications/{id}` | All roles |
| 7 | **Feedback & Certificates** | `src/modules/certificates/` | `events/{eventId}/feedback/{uid}`, `certificates/{id}` | Checked-in Attendees, Organizer, Admin |
| 8 | **Admin & Reports** | `src/modules/admin/` | `auditLogs/{id}`, cross-collection aggregations | Admin |

## Inter-Module Data Flow
- `auth` exposes `useAuth()` via `src/shared/auth` so every module knows `profile.uid`, `profile.role`, `profile.department`, `profile.semester`, and `profile.societyIds`.
- `events` references `venues/{venueId}` and triggers `venues` slot transactions (`venueSlots/{venueId_date_hour}`) on booking.
- `registrations` runs Firestore transactions against `events/{eventId}` (`registeredCount`) and writes `events/{eventId}/registrations/{uid}`.
- `attendance` validates QR `ticketToken` on `registrations/{uid}` and marks `checkedIn = true` atomically.
- `certificates` verifies `checkedIn === true` before accepting `feedback/{uid}` or issuing `certificates/{id}`.
- `notifications` and `auditLogs` record key lifecycle transitions across modules.
