import { useState, useEffect, useCallback } from "react";
import {
  CalendarCheck,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  XCircle,
  User,
  Mail,
  MapPin,
  Calendar,
  ShieldCheck,
  Phone,
  Users,
  Sparkles,
  FileText,
  AlertTriangle,
  IdCard,
  Send,
} from "lucide-react";
import {
  loadSyncedBookings,
  saveSyncedBookings,
  approveBookingWithPriority,
  evaluateBookingsPriorityAndConflicts,
  normalizeBooking,
  pushGuestMessage,
  BOOKINGS_UPDATED_EVENT,
} from "../../../utils/bookingStore";
import { API_ROOT } from "../../../config/api";
import { getTabToken } from "../../../utils/authSession";

const STATUS_TABS = ["All", "Pending", "Confirmed", "Completed"];
const API_BASE_URL = `${API_ROOT}/api/v1`;

// The logged-in host's token for this tab (same source as the rest of the app).
function getAuthToken() {
  return getTabToken();
}

// Messages for responses the backend uses to refuse access.
const AUTH_MESSAGES = {
  401: "Your session has expired or you are not logged in. Please log in again as a host.",
  403: "You don't have permission to manage these bookings.",
  404: "This booking no longer exists.",
};

// Bookings that exist only in this browser (not yet saved to the server).
function loadLocalOnlyBookings() {
  return loadSyncedBookings().filter(
    (b) => String(b.id).startsWith("BK-") && !b.syncedToDb,
  );
}

function formatDateDisplay(dateVal) {
  if (!dateVal) return "N/A";
  const parsed = new Date(dateVal);
  if (Number.isNaN(parsed.getTime())) return String(dateVal);
  return parsed.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

// Returns { ok: true } when the change may be shown, or { ok: false, message }
// when the backend refused it (the UI must then NOT change the booking).
async function syncStatusToBackend(bookingId, statusValue) {
  const numericId = Number(bookingId);
  // Local-only bookings (not on the server) are handled in the browser.
  if (!Number.isInteger(numericId) || numericId <= 0) return { ok: true };

  const token = getAuthToken();
  if (!token) return { ok: false, message: AUTH_MESSAGES[401] };
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };

  try {
    const res = await fetch(`${API_BASE_URL}/bookings/${numericId}/status`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: statusValue }),
    });
    if (res.ok) return { ok: true };
    if (AUTH_MESSAGES[res.status]) {
      return { ok: false, message: AUTH_MESSAGES[res.status] };
    }
    if (res.status === 405 && statusValue.toLowerCase() === "confirmed") {
      const confirmRes = await fetch(
        `${API_BASE_URL}/bookings/${numericId}/confirm`,
        { method: "POST", headers },
      ).catch(() => null);
      if (confirmRes && confirmRes.ok) return { ok: true };
    }
    return {
      ok: false,
      message: "The booking could not be updated. Please try again.",
    };
  } catch {
    // Network/server unreachable: keep the existing offline behaviour
    // (change is kept in the local synced store).
    return { ok: true };
  }
}

export default function BookingsPanel() {
  const [initialToken] = useState(() => getAuthToken());
  const [bookings, setBookings] = useState(() =>
    initialToken ? loadSyncedBookings() : loadLocalOnlyBookings(),
  );
  const [loading, setLoading] = useState(Boolean(initialToken));
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [updatingId, setUpdatingId] = useState(null);
  const [notice, setNotice] = useState(
    initialToken ? "" : AUTH_MESSAGES[401],
  );

  const fetchHostBookings = useCallback(async () => {
    try {
      const token = getAuthToken();
      if (!token) {
        return {
          bookings: loadLocalOnlyBookings(),
          notice: AUTH_MESSAGES[401],
        };
      }
      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      };

      const response = await fetch(`${API_BASE_URL}/bookings/host`, {
        headers,
      });
      if (response.status === 401 || response.status === 403) {
        return {
          bookings: loadLocalOnlyBookings(),
          notice: AUTH_MESSAGES[response.status],
        };
      }

      if (response.ok) {
        const data = await response.json();
        const rawList = Array.isArray(data)
          ? data
          : Array.isArray(data?.bookings)
            ? data.bookings
            : Array.isArray(data?.results)
              ? data.results
              : Array.isArray(data?.items)
                ? data.items
                : [];
        const apiBookings = rawList.map((item) => normalizeBooking(item));
        const localOnly = loadLocalOnlyBookings();
        const mergedMap = new Map();
        [...apiBookings, ...localOnly].forEach((booking) => {
          mergedMap.set(String(booking.id), booking);
        });
        return {
          bookings: saveSyncedBookings(Array.from(mergedMap.values())),
          notice: "",
        };
      }
    } catch (error) {
      console.error("Failed to fetch host bookings:", error);
    }

    return { bookings: loadSyncedBookings(), notice: "" };
  }, []);

  const applyHostBookings = useCallback(
    ({ bookings: loadedBookings, notice: loadedNotice }) => {
      setBookings(loadedBookings);
      setNotice(loadedNotice);
    },
    [],
  );

  useEffect(() => {
    let active = true;
    if (initialToken) {
      fetchHostBookings()
        .then((result) => {
          if (active) applyHostBookings(result);
        })
        .catch((error) => {
          if (active) {
            console.error("Failed to fetch host bookings:", error);
            setBookings(loadSyncedBookings());
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    const handleSyncUpdate = () => {
      setBookings(loadSyncedBookings());
    };

    window.addEventListener(BOOKINGS_UPDATED_EVENT, handleSyncUpdate);
    window.addEventListener("storage", handleSyncUpdate);
    return () => {
      active = false;
      window.removeEventListener(BOOKINGS_UPDATED_EVENT, handleSyncUpdate);
      window.removeEventListener("storage", handleSyncUpdate);
    };
  }, [applyHostBookings, fetchHostBookings, initialToken]);

  const refreshHostBookings = () => {
    if (!getAuthToken()) return;
    setRefreshing(true);
    fetchHostBookings()
      .then(applyHostBookings)
      .catch((error) => {
        console.error("Failed to fetch host bookings:", error);
        setBookings(loadSyncedBookings());
      })
      .finally(() => setRefreshing(false));
  };

  const handleApprove = async (booking) => {
    setUpdatingId(booking.id);
    setNotice("");

    try {
      const result = await syncStatusToBackend(booking.id, "confirmed");
      if (!result.ok) {
        setNotice(result.message);
        return;
      }
      const updated = approveBookingWithPriority(bookings, booking.id);
      setBookings(updated);
      setNotice(
        `Booking #${booking.bookingCode} (${booking.guestName} — ${booking.submittedTimeDisplay}) approve ho chuki hai aur baqi competing requests ko message bhej diya gaya hai.`,
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleRejectOrComplete = async (booking, nextStatus) => {
    setUpdatingId(booking.id);
    setNotice("");

    try {
      const result = await syncStatusToBackend(
        booking.id,
        nextStatus.toLowerCase(),
      );
      if (!result.ok) {
        setNotice(result.message);
        return;
      }

      if (nextStatus === "Cancelled") {
        pushGuestMessage({
          dedupeKey: `rejected-${booking.id}`,
          recipientEmail: booking.guestEmail,
          recipientName: booking.guestName,
          propertyTitle: booking.propertyTitle,
          text: `Apka property koi or select kro q ky ${booking.propertyTitle} ki booking host ne decline/cancel kar di hai.`,
          createdAt: new Date().toISOString(),
        });
      }

      const nextRaw = bookings.map((b) =>
        b.id === booking.id ? { ...b, status: nextStatus } : b,
      );
      const updated = saveSyncedBookings(nextRaw);
      setBookings(updated);
      setNotice(`Booking #${booking.bookingCode} marked as ${nextStatus}.`);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSendSelectAnotherMessage = (booking) => {
    const msg =
      booking.guestConflictMessage ||
      `Apka property koi or select kro q ky phly ye booked ho chuki ha (${booking.propertyTitle}).`;

    pushGuestMessage({
      dedupeKey: `manual-msg-${booking.id}-${Date.now()}`,
      recipientEmail: booking.guestEmail,
      recipientName: booking.guestName,
      propertyTitle: booking.propertyTitle,
      text: msg,
      createdAt: new Date().toISOString(),
    });

    const updated = saveSyncedBookings(
      bookings.map((b) =>
        b.id === booking.id ? { ...b, guestConflictMessage: msg } : b,
      ),
    );
    setBookings(updated);
    setNotice(
      `Message ${booking.guestName} (${booking.guestEmail}) ko deliver kar diya gaya hai: "${msg}"`,
    );
  };

  const evaluatedBookings = evaluateBookingsPriorityAndConflicts(bookings);

  const filteredBookings = evaluatedBookings.filter((b) => {
    const matchesTab = activeTab === "All" || b.status === activeTab;
    if (!matchesTab) return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;

    return (
      String(b.bookingCode).toLowerCase().includes(q) ||
      String(b.id).toLowerCase().includes(q) ||
      String(b.guestName).toLowerCase().includes(q) ||
      String(b.guestEmail).toLowerCase().includes(q) ||
      String(b.cnicOrPassport).toLowerCase().includes(q) ||
      String(b.propertyTitle).toLowerCase().includes(q) ||
      String(b.propertyCity).toLowerCase().includes(q)
    );
  });

  const statusCounts = {
    All: evaluatedBookings.length,
    Pending: evaluatedBookings.filter((b) => b.status === "Pending").length,
    Confirmed: evaluatedBookings.filter((b) => b.status === "Confirmed").length,
    Completed: evaluatedBookings.filter((b) => b.status === "Completed").length,
  };

  const getStatusBadgeStyle = (status) => {
    switch (status) {
      case "Confirmed":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "Completed":
        return "bg-blue-50 text-blue-700 border-blue-200";
      case "Cancelled":
        return "bg-rose-50 text-rose-700 border-rose-200";
      default:
        return "bg-amber-50 text-amber-700 border-amber-200";
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-gray-200 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-coral-500/10 text-coral-500 flex items-center justify-center shrink-0">
            <CalendarCheck size={24} />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
              Bookings &amp; Verification
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 font-medium mt-0.5">
              Paid guest reservations with exact timestamp priority and approval
              queue.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={refreshHostBookings}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 bg-gray-50 hover:bg-gray-100 text-gray-800 border border-gray-200 text-xs font-bold px-4 py-2.5 rounded-2xl transition cursor-pointer disabled:opacity-60 self-start sm:self-auto"
        >
          <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold px-4 py-3 rounded-2xl flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="text-emerald-700 hover:underline ml-4 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-gray-200 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-gray-100">
          <div className="flex flex-wrap items-center gap-1.5 bg-gray-100/80 p-1 rounded-2xl w-fit">
            {STATUS_TABS.map((tab) => {
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                    isActive
                      ? "bg-white text-gray-900 shadow-xs"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <span>{tab}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                      isActive
                        ? "bg-coral-500/15 text-coral-600 font-extrabold"
                        : "bg-gray-200/80 text-gray-600"
                    }`}
                  >
                    {statusCounts[tab] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search
              size={15}
              className="text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search guest, email, CNIC or property..."
              className="w-full bg-white border border-gray-200 focus:border-coral-500 focus:outline-none rounded-2xl pl-9 pr-4 py-2.5 text-xs font-medium text-gray-800 placeholder-gray-400 transition"
            />
          </div>
        </div>

        {loading ? (
          <div className="space-y-4 py-4">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 rounded-2xl bg-gray-100 animate-pulse"
              />
            ))}
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="py-16 text-center space-y-1.5">
            <p className="text-sm sm:text-base font-extrabold text-gray-900">
              No Bookings Found
            </p>
            <p className="text-xs sm:text-sm text-gray-400 font-medium">
              Jab guest payment complete karega, uski approval request yahan
              time ke sath show hogi.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredBookings.map((booking) => {
              const isBusy = updatingId === booking.id;
              const guestCount = Number(
                booking.guestsCount || booking.guests_count || 1,
              );
              const stayLabel =
                booking.groupType || booking.group_type || "Solo Stay";
              const paidAmount = Number(
                booking.totalAmount ?? booking.amount ?? 0,
              );

              return (
                <div
                  key={booking.id}
                  className="rounded-2xl border border-gray-200 hover:border-coral-500/40 bg-gray-50/50 hover:bg-white p-5 transition flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-black text-coral-600 bg-coral-500/10 px-2.5 py-1 rounded-lg">
                        #{booking.bookingCode}
                      </span>

                      <span
                        className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full border ${getStatusBadgeStyle(
                          booking.status,
                        )}`}
                      >
                        {booking.status}
                      </span>

                      <span className="text-[11px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                        {booking.paymentStatus}
                      </span>

                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-gray-700 bg-white border border-gray-200 px-2.5 py-1 rounded-full">
                        <Clock size={12} className="text-coral-500" />
                        Time: {booking.submittedTimeDisplay}
                      </span>

                      {!booking.isOutbidByEarlierGuest ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-full">
                          <ShieldCheck size={12} /> Priority #
                          {booking.priorityRank} (Earliest)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-full">
                          <AlertTriangle size={12} /> Later Request (Already
                          Booked Earlier)
                        </span>
                      )}

                      {booking.marriage_certificate_name && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700 bg-purple-50 border border-purple-200 px-2.5 py-1 rounded-full">
                          <FileText size={12} /> Marriage Cert Attached
                        </span>
                      )}
                    </div>

                    <div>
                      <h3 className="text-sm sm:text-base font-extrabold text-gray-900">
                        {booking.propertyTitle}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-700 font-medium mt-1.5">
                        <span className="inline-flex items-center gap-1 font-bold text-gray-800">
                          <MapPin size={13} className="text-coral-500" />
                          {booking.propertyCity}
                        </span>

                        <span className="inline-flex items-center gap-1 font-bold text-gray-900">
                          <User size={13} className="text-gray-500" />
                          {booking.guestName}
                        </span>

                        <span className="inline-flex items-center gap-1">
                          <Mail size={13} className="text-gray-400" />
                          {booking.guestEmail}
                        </span>

                        <span className="inline-flex items-center gap-1">
                          <Phone size={13} className="text-gray-400" />
                          {booking.guestPhone}
                        </span>

                        <span className="inline-flex items-center gap-1 font-bold text-gray-800">
                          <IdCard size={13} className="text-coral-500" />
                          CNIC: {booking.cnicOrPassport}
                        </span>

                        <span className="inline-flex items-center gap-1">
                          <Users size={13} className="text-gray-400" />
                          {guestCount} {guestCount === 1 ? "Guest" : "Guests"} (
                          {stayLabel})
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-gray-500">
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={12} className="text-coral-500" />
                        Check-In: {formatDateDisplay(booking.checkIn)}
                      </span>
                      <span>→</span>
                      <span>
                        Check-Out: {formatDateDisplay(booking.checkOut)}
                      </span>
                      {booking.emergencyPhone && (
                        <>
                          <span>•</span>
                          <span>
                            Emergency Contact:{" "}
                            {booking.emergencyName || "Contact"} (
                            {booking.emergencyPhone})
                          </span>
                        </>
                      )}
                    </div>

                    {booking.guestConflictMessage && (
                      <div className="bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold px-3.5 py-2.5 rounded-xl flex items-start gap-2">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                        <span>{booking.guestConflictMessage}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-gray-200/80 shrink-0">
                    <div className="text-left lg:text-right">
                      <span className="text-[10px] font-bold text-gray-400 uppercase block">
                        Paid Amount
                      </span>
                      <span className="text-sm sm:text-base font-black text-gray-900">
                        Rs. {paidAmount.toLocaleString()}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {booking.status === "Pending" &&
                        !booking.isOutbidByEarlierGuest && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleApprove(booking)}
                              className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold px-3.5 py-2 rounded-xl transition cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 size={13} /> Approve
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleRejectOrComplete(booking, "Cancelled")
                              }
                              className="inline-flex items-center gap-1 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold px-3 py-2 rounded-xl transition cursor-pointer disabled:opacity-50"
                            >
                              <XCircle size={13} /> Reject
                            </button>
                          </>
                        )}

                      {booking.status === "Pending" &&
                        booking.isOutbidByEarlierGuest && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleSendSelectAnotherMessage(booking)
                            }
                            className="inline-flex items-center gap-1 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold px-3.5 py-2 rounded-xl transition cursor-pointer disabled:opacity-50"
                          >
                            <Send size={12} /> Send: Select Another Property
                          </button>
                        )}

                      {booking.status === "Confirmed" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleRejectOrComplete(booking, "Completed")
                          }
                          className="inline-flex items-center gap-1 bg-coral-500 hover:bg-coral-600 text-white text-[11px] font-bold px-3.5 py-2 rounded-xl transition cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles size={13} /> Mark Completed
                        </button>
                      )}

                      {booking.status === "Completed" && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 bg-blue-50 px-3 py-1.5 rounded-xl">
                          <Clock size={12} /> Stay Completed
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
