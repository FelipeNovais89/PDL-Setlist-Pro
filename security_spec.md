# Firestore Security Specification - PDL Setlist Pro

## Data Invariants
1. **User Privacy**: Users can only see and modify their own data (songs and setlists).
2. **Identification**: Every song and setlist must be explicitly linked to a user via the `users/{userId}` hierarchy.
3. **Immutability**: `created_at` fields should not be modified after creation.
4. **Validation**: All data must conform to the schema defined in `firebase-blueprint.json`.
5. **Connectivity Check**: A specific document `/test/connection` is used purely for verifying backend connectivity.

## The "Dirty Dozen" Payloads (Red Team Test Cases)

1. **Identity Theft (Song)**: Authenticated User A tries to read Song of User B.
   - Path: `/users/USER_B_ID/songs/SONG_ID`
   - Expected: `PERMISSION_DENIED`
2. **Identity Spoofing (Create)**: User A tries to create a setlist under User B's path.
   - Path: `/users/USER_B_ID/setlists/new_id`
   - Expected: `PERMISSION_DENIED`
3. **Ghost Field Injection**: Adding an `isAdmin: true` field to a song document.
   - Data: `{ title: "Test", original_key: "C", content: "...", isAdmin: true }`
   - Expected: `PERMISSION_DENIED` (Strict schema validation)
4. **ID Poisoning**: Using a 2KB string as a document ID.
   - Path: `/users/USER_A_ID/songs/[LONG_STRING]`
   - Expected: `PERMISSION_DENIED` (isValidId check)
5. **PII Leakage Attempt**: Trying to list ALL users in the database.
   - Operation: `list /users`
   - Expected: `PERMISSION_DENIED`
6. **Query Scraping**: Authenticated user tries to list songs without a `where` clause (if any were multi-tenant).
   - Expected: `PERMISSION_DENIED` (if not scoped to userId)
7. **Temporal Fraud**: Setting `created_at` to a date in the future.
   - Data: `{ created_at: "2030-01-01..." }`
   - Expected: `PERMISSION_DENIED` (Server timestamp check)
8. **Malicious Update**: User tries to change another user's `original_key`.
   - Path: `/users/USER_B_ID/songs/SONG_ID`
   - Expected: `PERMISSION_DENIED`
9. **Resource Exhaustion**: Sending a 2MB song title.
   - Expected: `PERMISSION_DENIED` (Size constraints)
10. **State Corruption**: Creating a setlist with invalid `song_ids` (not a list).
    - Expected: `PERMISSION_DENIED`
11. **Verification Bypass**: User with unverified email tries to write data (if required).
    - Expected: `PERMISSION_DENIED`
12. **Public Scavenging**: Unauthenticated user tries to read `/test/connection`.
    - Expected: `PERMISSION_DENIED` (Should require auth or specific rule)

## Test Environment Setup
We will use `@firebase/rules-unit-testing` or similar for verification if available in the environment, otherwise manual logic verification against these cases.
