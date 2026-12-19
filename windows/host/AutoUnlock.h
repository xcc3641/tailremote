#pragma once
#include <atomic>
#include <string>
#include <string_view>

namespace tv {
// Auto unlock: a sign-in password (or PIN) kept on this PC, encrypted with DPAPI
// under LocalSystem, typed for the viewer when a session lands on the lock screen.
bool autoUnlockAvailable();                    // host runs as LocalSystem (Remote Unlock service)
bool autoUnlockConfigured();
bool setAutoUnlockSecret(std::string_view utf8); // empty clears it
std::wstring loadAutoUnlockSecret();           // empty when unset or undecryptable
bool lockScreenShowing();
bool signInUiShowing();                        // LogonUI (password box) is up in this session
// After a failed attempt, stop typing until the secret is set again (avoids account lockout).
bool autoUnlockSuspended();
void noteAutoUnlockFailed();
// Last auto-unlock step reached, for /api/status diagnostics.
void noteAutoUnlockStage(const char* stage);
const char* autoUnlockStage();
}
