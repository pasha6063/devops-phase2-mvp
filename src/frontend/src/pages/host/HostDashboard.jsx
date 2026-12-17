import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  LayoutDashboard,
  Building2,
  PlusCircle,
  CalendarCheck,
  BarChart3,
  Sparkles,
  TrendingUp,
  Bell,
  LogOut,
  Settings,
  ChevronDown,
  Star,
} from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import logoImg from "../../assets/images/logo.png";
import {
  getTabAuthSession,
  clearTabAuthSession,
} from "../../utils/authSession";
import {
  loadSyncedBookings,
  getGuestMessages,
  getDismissedNotificationIds,
  BOOKINGS_UPDATED_EVENT,
} from "../../utils/bookingStore";

// --- SPA PANELS ---
import HostHomeStats from "./panels/HostHomeStats";
import MyPropertiesPanel from "./panels/MyPropertiesPanel";
import AddPropertyPanel from "./panels/AddPropertyPanel";
import BookingsPanel from "./panels/BookingsPanel";
import HostNotifications from "./panels/HostNotifications";
import AnalyticsPanel from "./panels/AnalyticsPanel";
import AIPricePanel from "./panels/AIPricePanel";
import DemandForecastPanel from "./panels/DemandForecastPanel";
import HostProfilePanel from "./panels/HostProfilePanel";
import HostReviewsPanel from "./panels/HostReviewsPanel";

export default function HostDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [activeTab, setActiveTab] = useState("Dashboard");

  const [userData, setUserData] = useState({
    full_name: "Host",
    email: "",
  });

  const computeLiveCounts = useCallback(() => {
    const bookings = loadSyncedBookings();
    const messages = getGuestMessages();
    const dismissed = getDismissedNotificationIds();

    const pendingBookingsCount = bookings.filter(
      (b) => b.status === "Pending",
    ).length;

    const unreadPendingApprovals = bookings.filter(
      (b) => b.status === "Pending" && !dismissed.has(String(b.id)),
    ).length;

    const unreadGuestMsgs = messages.filter(
      (m) => !m.read && !dismissed.has(String(m.id)),
    ).length;

    return {
      pendingBookingsCount,
      bellBadgeCount: unreadPendingApprovals + unreadGuestMsgs,
    };
  }, []);

  const [counts, setCounts] = useState(() => computeLiveCounts());

  useEffect(() => {
    const refreshCounts = () => setCounts(computeLiveCounts());
    refreshCounts();
    window.addEventListener(BOOKINGS_UPDATED_EVENT, refreshCounts);
    window.addEventListener("storage", refreshCounts);
    return () => {
      window.removeEventListener(BOOKINGS_UPDATED_EVENT, refreshCounts);
      window.removeEventListener("storage", refreshCounts);
    };
  }, [activeTab, computeLiveCounts]);

  useEffect(() => {
    const session = getTabAuthSession();
    const parsedUser = session.user || {};

    if (!session.isLoggedIn || !session.token) {
      navigate("/login", { state: { from: location.pathname }, replace: true });
      return;
    }

    setUserData({
      full_name: parsedUser.full_name || parsedUser.name || "Host",
      email: parsedUser.email || "",
    });
  }, [navigate, location.pathname]);

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const profileDropdownRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (
        profileDropdownRef.current &&
        !profileDropdownRef.current.contains(event.target)
      ) {
        setIsProfileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = () => {
    clearTabAuthSession();
    navigate("/login", { replace: true });
  };

  const sidebarItems = [
    { name: "Dashboard", icon: <LayoutDashboard size={18} /> },
    { name: "My Properties", icon: <Building2 size={18} /> },
    { name: "Add Property", icon: <PlusCircle size={18} /> },
    {
      name: "Bookings",
      icon: <CalendarCheck size={18} />,
      badge: counts.pendingBookingsCount,
    },
    { name: "Reviews", icon: <Star size={18} /> },
    { name: "Analytics", icon: <BarChart3 size={18} /> },
    { name: "AI Price Recommendation", icon: <Sparkles size={18} /> },
    { name: "Demand Forecast", icon: <TrendingUp size={18} /> },
  ];

  const renderActivePanel = () => {
    switch (activeTab) {
      case "Dashboard":
        return <HostHomeStats setActiveTab={setActiveTab} />;
      case "My Properties":
        return <MyPropertiesPanel />;
      case "Add Property":
        return <AddPropertyPanel />;
      case "Bookings":
        return <BookingsPanel />;
      case "Notifications":
        return <HostNotifications />;
      case "Reviews":
        return <HostReviewsPanel />;
      case "Analytics":
        return <AnalyticsPanel />;
      case "AI Price Recommendation":
        return <AIPricePanel />;
      case "Demand Forecast":
        return <DemandForecastPanel />;
      case "Host Profile":
        return <HostProfilePanel />;
      default:
        return <HostHomeStats setActiveTab={setActiveTab} />;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* --- TOP NAVBAR (Height: 70px) --- */}
      <header className="bg-white border-b border-gray-200 px-6 h-[70px] flex items-center justify-between sticky top-0 z-30 shadow-xs">
        <div className="flex items-center gap-8">
          <div
            className="flex items-center cursor-pointer select-none"
            onClick={() => setActiveTab("Dashboard")}
          >
            <img
              src={logoImg}
              alt="RentIQ Logo"
              className="h-14 sm:h-20 w-auto object-contain py-1"
            />
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Notification Center */}
          <button
            type="button"
            onClick={() => setActiveTab("Notifications")}
            aria-label="Open Notifications"
            className={`relative p-2 rounded-xl transition cursor-pointer ${
              activeTab === "Notifications"
                ? "text-coral-600 bg-coral-50"
                : "text-gray-600 hover:text-coral-600 bg-gray-50 hover:bg-gray-100"
            }`}
          >
            <Bell size={16} />
            {counts.bellBadgeCount > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[14px] h-3.5 px-1 bg-coral-500 text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-xs">
                {counts.bellBadgeCount}
              </span>
            )}
          </button>

          {/* User Profile Dropdown */}
          <div className="relative" ref={profileDropdownRef}>
            <div
              onClick={() => setIsProfileOpen(!isProfileOpen)}
              className="flex items-center gap-2.5 pl-2 pr-3 cursor-pointer select-none bg-gray-50 hover:bg-gray-100 py-1.5 rounded-2xl border border-gray-200 transition"
            >
              <div className="w-8 h-8 bg-gray-900 text-white rounded-xl flex items-center justify-center text-xs font-black shadow-xs">
                {userData.full_name
                  ? userData.full_name.charAt(0).toUpperCase()
                  : "H"}
              </div>

              <ChevronDown
                size={12}
                className={`text-gray-500 transition-transform ${
                  isProfileOpen ? "rotate-180" : ""
                }`}
              />
            </div>

            {isProfileOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-white border border-gray-100 rounded-2xl shadow-xl z-50 p-2">
                <div className="px-3 py-2.5 border-b border-gray-100 mb-1">
                  <p className="text-xs font-extrabold text-gray-900 truncate">
                    {userData.full_name}
                  </p>
                  <p className="text-[11px] text-gray-500 truncate font-medium">
                    {userData.email}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsProfileOpen(false);
                    setActiveTab("Host Profile");
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-gray-700 hover:bg-coral-50 hover:text-coral-600 rounded-xl transition cursor-pointer"
                >
                  <Settings size={14} className="text-gray-500" /> Settings
                </button>
                <div className="h-px bg-gray-100 my-1"></div>
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileOpen(false);
                    handleLogout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer"
                >
                  <LogOut size={14} /> Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* --- MAIN SPA LAYOUT WITH SIDEBAR & DYNAMIC CONTENT --- */}
      <div className="flex flex-1 w-full px-4 sm:px-6 lg:px-8 py-6 gap-6">
        <aside className="w-72 bg-white border border-gray-200/80 p-3 rounded-3xl shadow-sm space-y-1.5 hidden lg:block sticky top-24 h-fit ml-0">
          {sidebarItems.map((item) => {
            const isActive = activeTab === item.name;
            return (
              <button
                type="button"
                key={item.name}
                onClick={() => setActiveTab(item.name)}
                className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl text-xs font-bold transition cursor-pointer ${
                  isActive
                    ? "bg-coral-500 text-white shadow-md shadow-coral-500/20"
                    : "text-gray-600 hover:bg-coral-50 hover:text-coral-600"
                }`}
              >
                <span className="flex items-center gap-3">
                  <span
                    className={
                      isActive
                        ? "text-white"
                        : "text-gray-500 hover:text-coral-600"
                    }
                  >
                    {item.icon}
                  </span>
                  <span>{item.name}</span>
                </span>

                {typeof item.badge === "number" && item.badge > 0 && (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-black flex items-center justify-center ${
                      isActive
                        ? "bg-white text-coral-600"
                        : "bg-coral-500/15 text-coral-600"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        <main className="flex-1 py-2 overflow-hidden">
          {renderActivePanel()}
        </main>
      </div>
    </div>
  );
}
