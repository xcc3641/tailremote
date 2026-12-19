#include "PrivacyScreen.h"
#include <windows.h>
#include <mutex>
#include <thread>

namespace tv {
namespace {
constexpr wchar_t kClass[] = L"TailRemotePrivacyScreen";
constexpr DWORD kExcludeFromCapture = 0x00000011; // WDA_EXCLUDEFROMCAPTURE, Windows 10 2004+
std::mutex gMutex;
int gHolders = 0;
std::thread gThread;
HWND gWindow = nullptr;

void cover(HWND w) {
    SetWindowPos(w, HWND_TOPMOST,
                 GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN),
                 GetSystemMetrics(SM_CXVIRTUALSCREEN), GetSystemMetrics(SM_CYVIRTUALSCREEN),
                 SWP_NOACTIVATE | SWP_SHOWWINDOW);
}

LRESULT CALLBACK proc(HWND w, UINT m, WPARAM wp, LPARAM lp) {
    switch (m) {
    case WM_TIMER:         // other topmost windows can climb above the cover
    case WM_DISPLAYCHANGE: // monitors added, removed or resized
        cover(w);
        return 0;
    case WM_DESTROY:
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(w, m, wp, lp);
}

void run(HANDLE ready) {
    SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    // The host follows the input desktop elsewhere; the cover belongs on the user's desktop.
    HDESK prev = GetThreadDesktop(GetCurrentThreadId());
    HDESK desk = OpenDesktopW(L"Default", 0, FALSE, GENERIC_ALL);
    if (desk) SetThreadDesktop(desk);
    WNDCLASSW wc{};
    wc.lpfnWndProc = proc;
    wc.hInstance = GetModuleHandleW(nullptr);
    wc.hbrBackground = static_cast<HBRUSH>(GetStockObject(BLACK_BRUSH));
    wc.lpszClassName = kClass;
    RegisterClassW(&wc);
    // Layered + transparent: clicks and injected input fall through to the desktop underneath.
    HWND w = CreateWindowExW(WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_LAYERED | WS_EX_TRANSPARENT,
                             kClass, L"", WS_POPUP, 0, 0, 0, 0, nullptr, nullptr, wc.hInstance, nullptr);
    // Without the capture exclusion the viewer would get the black cover too, so give up instead.
    if (w && (!SetLayeredWindowAttributes(w, 0, 255, LWA_ALPHA) || !SetWindowDisplayAffinity(w, kExcludeFromCapture))) {
        DestroyWindow(w);
        w = nullptr;
    }
    gWindow = w;
    SetEvent(ready);
    if (w) {
        cover(w);
        SetTimer(w, 1, 1000, nullptr);
        MSG msg;
        while (GetMessageW(&msg, nullptr, 0, 0) > 0) DispatchMessageW(&msg);
    }
    if (desk) {
        SetThreadDesktop(prev);
        CloseDesktop(desk);
    }
}
} // namespace

bool acquirePrivacyScreen() {
    std::lock_guard lock(gMutex);
    if (gHolders > 0) {
        ++gHolders;
        return true;
    }
    HANDLE ready = CreateEventW(nullptr, TRUE, FALSE, nullptr);
    if (!ready) return false;
    gThread = std::thread(run, ready);
    WaitForSingleObject(ready, INFINITE);
    CloseHandle(ready);
    if (!gWindow) {
        gThread.join();
        return false;
    }
    gHolders = 1;
    return true;
}

void releasePrivacyScreen() {
    std::lock_guard lock(gMutex);
    if (gHolders == 0 || --gHolders > 0) return;
    PostMessageW(gWindow, WM_CLOSE, 0, 0);
    gThread.join();
    gWindow = nullptr;
}
} // namespace tv
