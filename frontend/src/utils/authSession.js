const TAB_SESSION_KEY = "rentiq_tab_auth_session";

export function setTabAuthSession({
  token = "",
  user = null,
  role = "",
  isLoggedIn = false,
} = {}) {
  try {
    const payload = {
      token,
      user,
      role,
      isLoggedIn: Boolean(isLoggedIn),
      updatedAt: Date.now(),
    };
    sessionStorage.setItem(TAB_SESSION_KEY, JSON.stringify(payload));
  } catch (err) {
    console.error("Failed to write tab auth session:", err);
  }
}

export function getTabAuthSession() {
  try {
    const raw = sessionStorage.getItem(TAB_SESSION_KEY);
    if (!raw) {
      return { token: "", user: null, role: "", isLoggedIn: false };
    }
    const parsed = JSON.parse(raw);
    return {
      token: parsed.token || "",
      user: parsed.user || null,
      role: parsed.role || "",
      isLoggedIn: Boolean(parsed.isLoggedIn),
    };
  } catch (err) {
    console.error("Failed to read tab auth session:", err);
    return { token: "", user: null, role: "", isLoggedIn: false };
  }
}

export function getTabToken() {
  return getTabAuthSession().token || "";
}

export function getTabUser() {
  return getTabAuthSession().user || null;
}

export function getTabRole() {
  return getTabAuthSession().role || "";
}

export function isTabLoggedIn() {
  return Boolean(getTabAuthSession().isLoggedIn && getTabAuthSession().token);
}

export function clearTabAuthSession() {
  try {
    sessionStorage.removeItem(TAB_SESSION_KEY);
  } catch (err) {
    console.error("Failed to clear tab auth session:", err);
  }
}
