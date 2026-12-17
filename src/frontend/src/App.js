import React, { useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import ScrollToTop from "./components/ScrollToTop";
import Home from "./pages/Home";
import HowItWorks from "./pages/HowItWorks";
import FAQ from "./pages/FAQ";
import Blog from "./pages/Blog";
import AccountSettings from "./pages/AccountSettings";
import BookingHistoryTracking from "./pages/BookingHistoryTracking";
import BlogDetail from "./pages/BlogDetail";
import Explore from "./pages/Explore";
import PropertyDetail from "./pages/PropertyDetail";
import Favorites from "./pages/Favorites";
import Checkout from "./pages/Checkout";
import Auth from "./pages/Auth";

import HostDashboard from "./pages/host/HostDashboard";
import AdminDashboard from "./pages/admin/AdminDashboard";

import { getTabToken, getTabAuthSession } from "./utils/authSession";

const LAST_PAGE_STORAGE_KEY = "rentiq_last_guest_page";

function RouteTracker() {
  const location = useLocation();

  useEffect(() => {
    const currentPath = `${location.pathname || ""}${location.search || ""}`;
    if (
      !currentPath ||
      location.pathname === "/login" ||
      location.pathname === "/register" ||
      location.pathname === "/auth"
    ) {
      return;
    }

    try {
      sessionStorage.setItem(LAST_PAGE_STORAGE_KEY, currentPath);
    } catch {
      // Ignore sessionStorage errors
    }
  }, [location.pathname, location.search]);

  return null;
}

function ProtectedGuestRoute({ children }) {
  const location = useLocation();
  const token = getTabToken();
  const session = getTabAuthSession();
  const isAuthenticated = Boolean(token) || session?.isLoggedIn === true;

  if (!isAuthenticated) {
    const intendedPath = `${location.pathname || ""}${location.search || ""}`;
    try {
      if (intendedPath) {
        sessionStorage.setItem(LAST_PAGE_STORAGE_KEY, intendedPath);
      }
    } catch {
      // Ignore sessionStorage errors
    }

    return (
      <Navigate
        to="/login"
        replace
        state={{ from: intendedPath || "/explore", reason: "auth_required" }}
      />
    );
  }

  return children;
}

function App() {
  return (
    <Router>
      <ScrollToTop />
      <RouteTracker />
      <Routes>
        {/* --- Guest Routes --- */}
        <Route path="/" element={<Home />} />
        <Route path="/explore" element={<Explore />} />
        <Route path="/login" element={<Auth />} />
        <Route path="/register" element={<Auth />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/faq" element={<FAQ />} />
        <Route path="/blog" element={<Blog />} />
        <Route
          path="/account-settings"
          element={
            <ProtectedGuestRoute>
              <AccountSettings />
            </ProtectedGuestRoute>
          }
        />
        <Route
          path="/history-tracking"
          element={
            <ProtectedGuestRoute>
              <BookingHistoryTracking />
            </ProtectedGuestRoute>
          }
        />
        <Route
          path="/favorites"
          element={
            <ProtectedGuestRoute>
              <Favorites />
            </ProtectedGuestRoute>
          }
        />
        <Route path="/blog/:id" element={<BlogDetail />} />
        <Route path="/property/:id" element={<PropertyDetail />} />
        <Route path="/checkout" element={<Checkout />} />

        {/* --- Host Dashboard Route (SPA Setup) --- */}
        <Route path="/host/dashboard" element={<HostDashboard />} />

        {/* --- Admin Dashboard Route (SPA Setup) --- */}
        <Route path="/admin/dashboard" element={<AdminDashboard />} />
      </Routes>
    </Router>
  );
}

export default App;
