#include "AutoUnlock.h"
#include <windows.h>
#include <dpapi.h>
#include <tlhelp32.h>
#include <wtsapi32.h>
#include <vector>

namespace tv {
namespace {
constexpr wchar_t kKey[] = L"SOFTWARE\\TailRemote";
constexpr wchar_t kValue[] = L"AutoUnlockSecret";
constexpr char kEntropy[] = "TailRemote.AutoUnlock.v1";
std::atomic_bool gSuspended{false};
std::atomic<const char*> gStage{"idle"};

DATA_BLOB entropyBlob() {
    return DATA_BLOB{static_cast<DWORD>(sizeof(kEntropy) - 1),
                     reinterpret_cast<BYTE*>(const_cast<char*>(kEntropy))};
}

void wipe(std::wstring& s) { SecureZeroMemory(s.data(), s.size() * sizeof(wchar_t)); s.clear(); }

bool processRunningInSession(const wchar_t* exe, DWORD session) {
    HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snap == INVALID_HANDLE_VALUE) return false;
    PROCESSENTRY32W pe{};
    pe.dwSize = sizeof(pe);
    bool found = false;
    for (BOOL ok = Process32FirstW(snap, &pe); ok && !found; ok = Process32NextW(snap, &pe)) {
        DWORD sid = 0;
        found = _wcsicmp(pe.szExeFile, exe) == 0 && ProcessIdToSessionId(pe.th32ProcessID, &sid) && sid == session;
    }
    CloseHandle(snap);
    return found;
}
} // namespace

bool autoUnlockAvailable() {
    BYTE sidBuf[SECURITY_MAX_SID_SIZE];
    DWORD size = sizeof(sidBuf);
    if (!CreateWellKnownSid(WinLocalSystemSid, nullptr, sidBuf, &size)) return false;
    BOOL member = FALSE;
    return CheckTokenMembership(nullptr, sidBuf, &member) && member;
}

bool autoUnlockConfigured() {
    DWORD type = 0, size = 0;
    return RegGetValueW(HKEY_LOCAL_MACHINE, kKey, kValue, RRF_RT_REG_BINARY, &type, nullptr, &size) == ERROR_SUCCESS &&
           size > 0;
}

bool autoUnlockSuspended() { return gSuspended.load(); }
void noteAutoUnlockFailed() { gSuspended.store(true); }
void noteAutoUnlockStage(const char* stage) { gStage.store(stage); }
const char* autoUnlockStage() { return gStage.load(); }

bool setAutoUnlockSecret(std::string_view utf8) {
    if (!autoUnlockAvailable()) return false;
    gSuspended.store(false);
    if (utf8.empty()) {
        const LSTATUS st = RegDeleteKeyValueW(HKEY_LOCAL_MACHINE, kKey, kValue);
        return st == ERROR_SUCCESS || st == ERROR_FILE_NOT_FOUND;
    }
    const int n = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, utf8.data(), int(utf8.size()), nullptr, 0);
    if (n <= 0) return false;
    std::wstring wide(n, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.data(), int(utf8.size()), wide.data(), n);
    DATA_BLOB in{static_cast<DWORD>(wide.size() * sizeof(wchar_t)), reinterpret_cast<BYTE*>(wide.data())};
    DATA_BLOB entropy = entropyBlob();
    DATA_BLOB out{};
    const bool ok = CryptProtectData(&in, L"TailRemote auto unlock", &entropy, nullptr, nullptr,
                                     CRYPTPROTECT_UI_FORBIDDEN, &out) != FALSE;
    wipe(wide);
    if (!ok) return false;
    const LSTATUS st = RegSetKeyValueW(HKEY_LOCAL_MACHINE, kKey, kValue, REG_BINARY, out.pbData, out.cbData);
    LocalFree(out.pbData);
    return st == ERROR_SUCCESS;
}

std::wstring loadAutoUnlockSecret() {
    if (!autoUnlockAvailable()) return {};
    DWORD size = 0;
    if (RegGetValueW(HKEY_LOCAL_MACHINE, kKey, kValue, RRF_RT_REG_BINARY, nullptr, nullptr, &size) != ERROR_SUCCESS ||
        size == 0) {
        return {};
    }
    std::vector<BYTE> blob(size);
    if (RegGetValueW(HKEY_LOCAL_MACHINE, kKey, kValue, RRF_RT_REG_BINARY, nullptr, blob.data(), &size) != ERROR_SUCCESS)
        return {};
    DATA_BLOB in{size, blob.data()};
    DATA_BLOB entropy = entropyBlob();
    DATA_BLOB out{};
    if (!CryptUnprotectData(&in, nullptr, &entropy, nullptr, nullptr, CRYPTPROTECT_UI_FORBIDDEN, &out)) return {};
    std::wstring secret(reinterpret_cast<const wchar_t*>(out.pbData), out.cbData / sizeof(wchar_t));
    SecureZeroMemory(out.pbData, out.cbData);
    LocalFree(out.pbData);
    return secret;
}

bool lockScreenShowing() {
    // The Windows 11 lock curtain stays on the Default desktop, so ask the session for its lock state.
    DWORD session = 0;
    if (!ProcessIdToSessionId(GetCurrentProcessId(), &session)) return false;
    WTSINFOEXW* info = nullptr;
    DWORD bytes = 0;
    if (!WTSQuerySessionInformationW(WTS_CURRENT_SERVER_HANDLE, session, WTSSessionInfoEx,
                                     reinterpret_cast<LPWSTR*>(&info), &bytes) || !info)
        return false;
    const bool locked = info->Level == 1 && info->Data.WTSInfoExLevel1.SessionFlags == WTS_SESSIONSTATE_LOCK;
    WTSFreeMemory(info);
    // LogonUI exits while the curtain sits idle, so only rule out a UAC prompt here.
    return locked && !processRunningInSession(L"consent.exe", session);
}

bool signInUiShowing() {
    DWORD session = 0;
    return ProcessIdToSessionId(GetCurrentProcessId(), &session) &&
           processRunningInSession(L"LogonUI.exe", session);
}
} // namespace tv
