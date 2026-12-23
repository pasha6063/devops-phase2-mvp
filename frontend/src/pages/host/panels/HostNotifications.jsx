import { useState, useEffect, useCallback } from "react";
import {
  Bell,
  CheckCircle2,
  XCircle,
  Clock,
  User,
  Mail,
  MapPin,
  IdCard,
  Phone,
  AlertTriangle,
  MessageSquareWarning,
  ShieldCheck,
  Calendar,
  RefreshCw,
  Send,
  Trash2,
  CheckSquare,
  Square,
} from "lucide-react";
import {
  loadSyncedBookings,
  approveBookingWithPriority,
  saveSyncedBookings,
  deleteBookingsPermanently,
  getDismissedNotificationIds,
  saveDismissedNotificationIds,
  getGuestMessages,
  saveGuestMessages,
  pushGuestMessage,
  BOOKINGS_UPDATED_EVENT,
} from "../../../utils/bookingStore";

let notificationSequence = Date.now();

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

export default function HostNotifications() {
  const [bookings, setBookings] = useState(() => loadSyncedBookings());
  const [guestMessages, setGuestMessages] = useState(() => getGuestMessages());
  const [dismissedIds, setDismissedIds] = useState(() =>
    Array.from(getDismissedNotificationIds()),
  );
  const [statusNotice, setStatusNotice] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  const syncAll = useCallback((isManual = false) => {
    if (isManual) setRefreshing(true);
    setBookings(loadSyncedBookings());
    setGuestMessages(getGuestMessages());
    setDismissedIds(Array.from(getDismissedNotificationIds()));
    if (isManual) {
      setTimeout(() => setRefreshing(false), 250);
    }
  }, []);

  useEffect(() => {
    const handleSync = () => syncAll(false);
    window.addEventListener(BOOKINGS_UPDATED_EVENT, handleSync);
    window.addEventListener("storage", handleSync);
    return () => {
      window.removeEventListener(BOOKINGS_UPDATED_EVENT, handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, [syncAll]);

  const dismissedSet = new Set(dismissedIds.map(String));

  const pendingApprovals = bookings.filter(
    (b) => b.status === "Pending" && !dismissedSet.has(String(b.id)),
  );

  const activeMessages = guestMessages.filter(
    (m) => !m.read && !dismissedSet.has(String(m.id)),
  );

  const allVisibleKeys = [
    ...pendingApprovals.map((b) => `booking:${b.id}`),
    ...activeMessages.map((m) => `msg:${m.id}`),
  ];

  const selectedSet = new Set(selectedIds);
  const allSelected =
    allVisibleKeys.length > 0 &&
    allVisibleKeys.every((key) => selectedSet.has(key));

  const toggleSelectMode = () => {
    setIsSelectMode((prev) => {
      if (prev) setSelectedIds([]);
      return !prev;
    });
  };

  const toggleItemSelection = (key) => {
    setSelectedIds((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(allVisibleKeys);
    }
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return;

    const bookingIdsToDelete = [];
    const msgIdsToRemove = new Set();
    const notifIdsToDismiss = new Set(dismissedIds.map(String));

    selectedIds.forEach((key) => {
      if (key.startsWith("booking:")) {
        const bId = key.replace("booking:", "");
        bookingIdsToDelete.push(bId);
        notifIdsToDismiss.add(String(bId));
      } else if (key.startsWith("msg:")) {
        const mId = key.replace("msg:", "");
        msgIdsToRemove.add(String(mId));
        notifIdsToDismiss.add(String(mId));
      }
    });

    const nextDismissed = saveDismissedNotificationIds(
      Array.from(notifIdsToDismiss),
    );
    setDismissedIds(nextDismissed);

    if (bookingIdsToDelete.length > 0) {
      const remainingBookings = deleteBookingsPermanently(bookingIdsToDelete);
      setBookings(remainingBookings);
    }

    if (msgIdsToRemove.size > 0) {
      const remainingMsgs = guestMessages.filter(
        (m) => !msgIdsToRemove.has(String(m.id)),
      );
      saveGuestMessages(remainingMsgs);
      setGuestMessages(remainingMsgs);
    }

    const deletedCount = selectedIds.length;
    setSelectedIds([]);
    setIsSelectMode(false);
    setStatusNotice(
      `${deletedCount} notification${deletedCount > 1 ? "s" : ""} permanently delete ho gaye aur unread count update ho gaya.`,
    );
  };

  const handleApprove = (booking) => {
    const updated = approveBookingWithPriority(bookings, booking.id);
    const nextDismissed = saveDismissedNotificationIds([
      ...dismissedIds,
      String(booking.id),
    ]);

    setBookings(updated);
    setDismissedIds(nextDismissed);
    setGuestMessages(getGuestMessages());
    setSelectedIds((prev) => prev.filter((k) => k !== `booking:${booking.id}`));
    setStatusNotice(
      `Approved: ${booking.propertyTitle} (${booking.propertyCity}) for ${booking.guestName} — Time: ${booking.submittedTimeDisplay}.`,
    );
  };

  const handleReject = (booking) => {
    const msg = `Apka property koi or select kro q ky ${booking.propertyTitle} ki request host ne reject kar di hai.`;
    pushGuestMessage({
      dedupeKey: `notif-reject-${booking.id}`,
      recipientEmail: booking.guestEmail,
      recipientName: booking.guestName,
      propertyTitle: booking.propertyTitle,
      text: msg,
      createdAt: new Date().toISOString(),
    });

    const next = bookings.map((b) =>
      b.id === booking.id
        ? { ...b, status: "Cancelled", guestConflictMessage: msg }
        : b,
    );
    const nextDismissed = saveDismissedNotificationIds([
      ...dismissedIds,
      String(booking.id),
    ]);

    saveSyncedBookings(next);
    setBookings(next);
    setDismissedIds(nextDismissed);
    setGuestMessages(getGuestMessages());
    setSelectedIds((prev) => prev.filter((k) => k !== `booking:${booking.id}`));
    setStatusNotice(
      `Rejected request #${booking.bookingCode} and delivered message to ${booking.guestName}.`,
    );
  };

  const handleDeliverSelectAnotherMessage = (booking) => {
    const msg =
      booking.guestConflictMessage ||
      `Apka property koi or select kro q ky phly ye booked ho chuki ha (${booking.propertyTitle}).`;

    pushGuestMessage({
      dedupeKey: `notif-select-other-${booking.id}-${++notificationSequence}`,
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
    setGuestMessages(getGuestMessages());
    setStatusNotice(
      `Message delivered to ${booking.guestName} (${booking.guestEmail}): "${msg}"`,
    );
  };

  const unreadTotalCount = pendingApprovals.length + activeMessages.length;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="bg-white p-6 rounded-3xl border border-gray-200 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-coral-500/10 text-coral-500 flex items-center justify-center shrink-0">
            <Bell size={22} />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-gray-900">
              Notifications &amp; Approvals
            </h1>
            <p className="text-xs text-gray-500 font-medium mt-0.5">
              Payment ke baad live approval requests, exact booking timestamps,
              aur multi-select permanent delete controls.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <span className="text-xs font-extrabold bg-coral-500/10 text-coral-600 px-3 py-1.5 rounded-full">
            {unreadTotalCount} Unread
          </span>

          <button
            type="button"
            onClick={toggleSelectMode}
            className={`inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-xl border transition cursor-pointer ${
              isSelectMode
                ? "bg-gray-900 text-white border-gray-900"
                : "bg-gray-50 hover:bg-gray-100 text-gray-800 border-gray-200"
            }`}
          >
            <Trash2 size={13} />
            <span>{isSelectMode ? "Cancel Select" : "Select & Delete"}</span>
          </button>

          {isSelectMode && allVisibleKeys.length > 0 && (
            <button
              type="button"
              onClick={handleToggleSelectAll}
              className="inline-flex items-center gap-1.5 bg-white hover:bg-gray-50 text-gray-800 border border-gray-300 text-xs font-bold px-3 py-2 rounded-xl transition cursor-pointer"
            >
              {allSelected ? (
                <CheckSquare size={13} className="text-coral-500" />
              ) : (
                <Square size={13} className="text-gray-400" />
              )}
              <span>{allSelected ? "Unselect All" : "Select All"}</span>
            </button>
          )}

          {isSelectMode && selectedIds.length > 0 && (
            <button
              type="button"
              onClick={handleDeleteSelected}
              className="inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-xs transition cursor-pointer"
            >
              <Trash2 size={13} />
              <span>Delete Selected ({selectedIds.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => syncAll(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 bg-gray-50 hover:bg-gray-100 text-gray-800 border border-gray-200 text-xs font-bold px-3.5 py-2 rounded-xl transition cursor-pointer"
          >
            <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold px-4 py-3 rounded-2xl flex items-center justify-between">
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice("")}
            className="text-emerald-700 hover:underline ml-4 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Approval Section */}
      <div className="bg-white p-6 rounded-3xl border border-gray-200 shadow-sm space-y-4">
        <h2 className="text-sm font-black text-gray-900">
          Booking Approval Requests
        </h2>

        {pendingApprovals.length === 0 ? (
          <p className="text-xs text-gray-400 font-medium py-8 text-center">
            Koi unread booking notification nahi hai. Jab koi nayi booking
            aayegi ya payment hogi toh yahan show hogi.
          </p>
        ) : (
          <div className="space-y-4">
            {pendingApprovals.map((item) => {
              const itemKey = `booking:${item.id}`;
              const isChecked = selectedSet.has(itemKey);

              return (
                <div
                  key={item.id}
                  onClick={
                    isSelectMode
                      ? () => toggleItemSelection(itemKey)
                      : undefined
                  }
                  className={`rounded-2xl border p-4 sm:p-5 transition flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${
                    isSelectMode ? "cursor-pointer select-none" : ""
                  } ${
                    isChecked
                      ? "border-coral-500 bg-coral-50/40 ring-1 ring-coral-500/30"
                      : "border-gray-200 bg-gray-50/60 hover:bg-white"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {isSelectMode && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleItemSelection(itemKey);
                        }}
                        className="mt-0.5 text-coral-600 cursor-pointer shrink-0"
                        aria-label="Select notification"
                      >
                        {isChecked ? (
                          <CheckSquare size={18} />
                        ) : (
                          <Square size={18} className="text-gray-400" />
                        )}
                      </button>
                    )}

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-black text-coral-600 bg-coral-500/10 px-2.5 py-0.5 rounded-lg">
                          #{item.bookingCode}
                        </span>
                        <span className="text-[11px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                          {item.paymentStatus}
                        </span>
                        <span className="text-[11px] font-bold text-gray-700 bg-white border border-gray-200 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                          <Clock size={11} className="text-coral-500" />
                          Time: {item.submittedTimeDisplay}
                        </span>
                        {!item.isOutbidByEarlierGuest ? (
                          <span className="text-[11px] font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                            <ShieldCheck size={11} /> Priority #
                            {item.priorityRank} (Earliest)
                          </span>
                        ) : (
                          <span className="text-[11px] font-extrabold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                            <AlertTriangle size={11} /> Already Booked Earlier
                          </span>
                        )}
                      </div>

                      {/* Property Name */}
                      <h3 className="text-sm sm:text-base font-extrabold text-gray-900">
                        {item.propertyTitle}
                      </h3>

                      {/* City, Guest Name, Email, Contact, CNIC */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-gray-700 font-medium">
                        <span className="inline-flex items-center gap-1 font-bold text-gray-800">
                          <MapPin size={13} className="text-coral-500" />
                          {item.propertyCity}
                        </span>
                        <span className="inline-flex items-center gap-1 font-bold text-gray-900">
                          <User size={13} className="text-gray-500" />
                          {item.guestName}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Mail size={13} className="text-gray-400" />
                          {item.guestEmail}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Phone size={13} className="text-gray-400" />
                          {item.guestPhone}
                        </span>
                        <span className="inline-flex items-center gap-1 font-bold text-gray-800">
                          <IdCard size={13} className="text-coral-500" />
                          CNIC: {item.cnicOrPassport}
                        </span>
                      </div>

                      {/* Dates & Emergency Contact */}
                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-gray-500">
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={12} className="text-coral-500" />
                          {formatDateDisplay(item.checkIn)} →{" "}
                          {formatDateDisplay(item.checkOut)}
                        </span>
                        {item.emergencyPhone && (
                          <span>
                            • Contact: {item.emergencyName || "Emergency"} (
                            {item.emergencyPhone})
                          </span>
                        )}
                        {item.totalAmount > 0 && (
                          <span>
                            • Amount: Rs. {item.totalAmount.toLocaleString()}
                          </span>
                        )}
                      </div>

                      {/* Conflict / Select Another Property Message */}
                      {item.guestConflictMessage && (
                        <p className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                          {item.guestConflictMessage}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex flex-wrap items-center gap-2 shrink-0"
                  >
                    {!item.isOutbidByEarlierGuest ? (
                      <button
                        type="button"
                        onClick={() => handleApprove(item)}
                        className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition cursor-pointer"
                      >
                        <CheckCircle2 size={14} /> Approve
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleDeliverSelectAnotherMessage(item)}
                        className="inline-flex items-center gap-1 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition cursor-pointer"
                      >
                        <Send size={12} /> Send: Select Another Property
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleReject(item)}
                      className="inline-flex items-center gap-1 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-xs font-bold px-3.5 py-2 rounded-xl transition cursor-pointer"
                    >
                      <XCircle size={14} /> Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Guest Availability & Selection Messages */}
      <div className="bg-white p-6 rounded-3xl border border-gray-200 shadow-sm space-y-4">
        <h2 className="text-sm font-black text-gray-900 flex items-center gap-2">
          <MessageSquareWarning size={16} className="text-coral-500" />
          Guest Availability &amp; Selection Messages
        </h2>

        {activeMessages.length === 0 ? (
          <p className="text-xs text-gray-400 font-medium py-4 text-center">
            Abhi koi unread conflict ya property-change message nahi hai.
          </p>
        ) : (
          <div className="space-y-3">
            {activeMessages.map((msg) => {
              const msgKey = `msg:${msg.id}`;
              const isChecked = selectedSet.has(msgKey);

              return (
                <div
                  key={msg.id}
                  onClick={
                    isSelectMode ? () => toggleItemSelection(msgKey) : undefined
                  }
                  className={`p-4 rounded-2xl border text-xs space-y-1 transition ${
                    isSelectMode ? "cursor-pointer select-none" : ""
                  } ${
                    isChecked
                      ? "bg-coral-50/50 border-coral-500 ring-1 ring-coral-500/30"
                      : "bg-amber-50/70 border-amber-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-bold text-gray-800">
                    <div className="flex items-center gap-2">
                      {isSelectMode && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleItemSelection(msgKey);
                          }}
                          className="text-coral-600 cursor-pointer shrink-0"
                        >
                          {isChecked ? (
                            <CheckSquare size={16} />
                          ) : (
                            <Square size={16} className="text-gray-400" />
                          )}
                        </button>
                      )}
                      <span>
                        To: {msg.recipientName} ({msg.recipientEmail || "Guest"}
                        ) — {msg.propertyTitle}
                      </span>
                    </div>
                    <span className="text-[11px] text-gray-500 shrink-0">
                      {new Date(msg.createdAt).toLocaleTimeString("en-PK", {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                        hour12: true,
                      })}
                    </span>
                  </div>
                  <p className="font-bold text-rose-700">{msg.text}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
