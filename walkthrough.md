# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 4

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unvalidated Image URI in Receipt HTML | `src/utils/printEngine.ts` | 18 | Custom logo `src` strings from config or local storage were placed into thermal receipt `<img>` tags without protocol validation or HTML attribute escaping. | Medium | Fixed | Added `sanitizeSafeImageSrc` (`src/utils/helpers.ts:65`) allowing only local `assets/...` or `data:image/*` URIs, applied it in `src/utils/logoProcessor.ts` and `src/utils/printEngine.ts:18`, and escaped the `src` attribute with `escHtml`. |
| Obsolete Offline HTML Snapshot & Redirect | `index.html`, `src/components/Header.tsx`, `src/components/views/SettingsView.tsx` | — | A legacy standalone HTML download link ("أوفلاين") bypassed Firebase authentication, cloud rules, and Web Audio feedback when opened directly in a browser. | Medium | Fixed | Removed `public/TZS_TechZoneStore_Standalone.html`, the `file://` redirect in `index.html`, and all download links so every user opens the live authenticated cloud application. |
| Dead Legacy Backend Config Fields | `src/types.ts`, `src/utils/storage.ts` | — | Unused legacy sync fields (`supaUrl`, `supaKey`, `autoSync`) and dead push/pull helpers remained in types and local storage defaults. | Low | Fixed | Removed the unused config keys and legacy sync functions so only the active Firebase project configuration is used. |
| First-Run Admin Claim & Username Auth Boundary | `firestore.rules`, `src/utils/cloudSync.ts` | 72–138 | Supporting username/password sign-in without hardcoding admin credentials required a race-free way for the owner to set the initial admin account without leaving self-registration open. | High | Fixed | Added an immutable one-time `systemBootstrap/admin` sentinel rule requiring an atomic batch with `users/{uid}` creation, blocked updates/deletes on the sentinel, and gated all ongoing staff creation behind existing Admin credentials. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Server-Side Role Access Control | `firestore.rules` | Default-deny fallback blocks unauthenticated reads/writes; `isActiveStaff()`, `isAdmin()`, `isCashier()`, and `isTechnician()` check verified `users/{uid}` records and `active == true`. |
| Cashier Price & Discount Enforcement | `firestore.rules`, `src/App.tsx`, `src/components/views/PosView.tsx` | Server rules enforce `discountPct <= 5`, block invoice modifications/returns by cashiers, and prevent cashiers/technicians from increasing inventory stock or changing product prices. |
| Immutable Audit Trail | `firestore.rules`, `src/utils/cloudSync.ts` | `auditLogs` rules allow `create` only with `actorUid == request.auth.uid` and `serverCreatedAt == request.time`, and enforce `allow update, delete: if false`. |
| Admin Session Isolation During Staff Creation | `src/utils/cloudSync.ts` | `createStaffUserWithPasswordCloud` provisions employee Auth accounts inside a temporary secondary Firebase App instance (`initializeApp` -> `createUserWithEmailAndPassword` -> `signOut` -> `deleteApp`) so the active Admin session is never replaced or interrupted. |
| Thermal Receipt & Print HTML Escaping | `src/utils/printEngine.ts`, `src/utils/helpers.ts` | All customer names, phone numbers, product titles, serial numbers, notes, and shop metadata pass through `escHtml()` before rendering in thermal print HTML or Settings live preview. |
| Dependency Security Check (`bun audit`) | `package.json`, `bun.lock` | Audited lockfile packages. One transitive Node-only advisory in `@grpc/grpc-js@1.9.16` (pulled via `firebase` Node compatibility subpackages) does not enter the Vite browser client bundle; all direct app runtime dependencies reported zero exploitable browser advisories. |

## PoC Verification

### 1. Malicious Image URI / Attribute Injection in Thermal Print Output

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Image URI & Attribute Injection |
| Impact | Medium |
| Affected File | `src/utils/printEngine.ts:18` |
| Test Scenario | `receiptCfg.logoDataUrl = "javascript:alert(1)\" onerror=\"alert(1)"` |

#### How It Was Fixed
Added `sanitizeSafeImageSrc` in `src/utils/helpers.ts` (lines 65–75) to reject any URI that does not strictly match a relative `./assets/...` path or an explicit `data:image/(png|jpeg|jpg|webp|svg+xml);(base64|charset=utf-8),` URI, returning the bundled safe `TZS_THERMAL_LOGO` asset instead. Applied the same check inside `getScreenLogoUrl` and `getThermalLogoUrl` (`src/utils/logoProcessor.ts`) and wrapped the attribute in `escHtml()` (`src/utils/printEngine.ts:26`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tampered `receiptCfg.logoDataUrl` enters `getThermalLogoUrl(cfg)` (`src/utils/logoProcessor.ts:23`) | Passed to validator |
| 2 | `sanitizeSafeImageSrc` (`src/utils/helpers.ts:65`) tests regexes against `javascript:alert(1)...`; both patterns fail | Rejected, falls back to safe `./assets/tzs-logo-thermal.png` |
| 3 | `renderThermalLogoBlock` (`src/utils/printEngine.ts:26`) renders `<img src="${escHtml(logoSrc)}" ...>` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Neither non-image protocols (`javascript:`, `http:`) nor HTML attribute breakout quotes can reach the printed or previewed `<img>` element.

### 2. Second-Admin Escalation Attempt After First-Run Bootstrap

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthorized Privilege Escalation |
| Impact | High |
| Affected File | `firestore.rules:72-138` |
| Test Scenario | Authenticated non-admin user attempts `setDoc(doc(db, 'users', uid), { role: 'admin', ... })` or attempts to overwrite `systemBootstrap/admin` after initial setup |

#### How It Was Fixed
Created the one-time immutable `systemBootstrap/admin` sentinel (`firestore.rules:72-83`) that can only be created once (`allow update, delete: if false`) atomically alongside the initial admin's `users/{uid}` document (`!exists(.../systemBootstrap/admin) && existsAfter(.../systemBootstrap/admin)` at `firestore.rules:127-128`). Subsequent user creations require `isAdmin()`, verified owner Google email (`kremyseer360@gmail.com`), or a verified admin-created `teamInvites` claim.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Non-admin UID submits `users/{uid}` create request with `role: 'admin'` | Enters `match /users/{userId}` `allow create` rule (`firestore.rules:113`) |
| 2 | Rule checks `isAdmin()` (false), `isOwnerEmail()` (false), `!exists(.../systemBootstrap/admin)` (false once claimed), and `isValidInviteClaim()` (false) | All create branches evaluate to false |
| 3 | Attacker tries modifying `systemBootstrap/admin`; `allow update, delete: if false` (`firestore.rules:82`) rejects | **Handled Safely** |

#### Conclusion
**Fix Verified** - Once initial admin setup completes (or the verified owner logs in), no subsequent user can self-register as an administrator or alter existing role assignments on the server.
