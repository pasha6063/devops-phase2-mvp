export const BOOKINGS_UPDATED_EVENT = "rentiq_bookings_updated";

const STORAGE_KEYS = {
  HOST_BOOKINGS: "rentiq_host_bookings_v2",
  GUEST_BOOKINGS: "rentiq_bookings",
  DELETED_IDS: "rentiq_permanently_deleted_booking_ids_v1",
  DISMISSED_NOTIFS: "rentiq_dismissed_notification_ids_v1",
  GUEST_MESSAGES: "rentiq_guest_messages_v1",
};

function safeParseArray(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getPermanentlyDeletedIds() {
  const list = safeParseArray(localStorage.getItem(STORAGE_KEYS.DELETED_IDS));
  return new Set(list.map(String));
}

export function markBookingsAsDeleted(ids = []) {
  const existing = getPermanentlyDeletedIds();
  ids.forEach((id) => {
    if (id !== undefined && id !== null && String(id).trim() !== "") {
      existing.add(String(id));
    }
  });
  localStorage.setItem(
    STORAGE_KEYS.DELETED_IDS,
    JSON.stringify(Array.from(existing)),
  );
  return existing;
}

export function getDismissedNotificationIds() {
  const list = safeParseArray(
    localStorage.getItem(STORAGE_KEYS.DISMISSED_NOTIFS),
  );
  return new Set(list.map(String));
}

export function saveDismissedNotificationIds(ids = []) {
  const unique = Array.from(
    new Set(
      (Array.isArray(ids) ? ids : [])
        .filter((x) => x !== undefined && x !== null && String(x).trim() !== "")
        .map(String),
    ),
  );
  localStorage.setItem(STORAGE_KEYS.DISMISSED_NOTIFS, JSON.stringify(unique));
  window.dispatchEvent(new CustomEvent(BOOKINGS_UPDATED_EVENT));
  return unique;
}

export function formatDateTimeDisplay(isoOrDate) {
  const dt = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(dt.getTime())) {
    return new Date().toLocaleString("en-PK", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });
  }
  return dt.toLocaleString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

function extractCity(raw) {
  const direct =
    raw.propertyCity ||
    raw.property_city ||
    raw.city ||
    raw.property?.city ||
    "";
  if (String(direct).trim()) return String(direct).trim();

  const loc = String(
    raw.location || raw.address || raw.property?.address || "",
  ).trim();
  if (!loc) return "Not Specified";

  if (loc.includes(",")) {
    const parts = loc
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const candidate =
        parts[parts.length - 1].toLowerCase() === "pakistan"
          ? parts[parts.length - 2]
          : parts[parts.length - 1];
      return candidate || parts[0];
    }
  }
  return loc;
}

function extractCnic(raw) {
  const primary = raw.primary_guest || raw.primaryGuest || {};
  const accompanying = Array.isArray(raw.accompanying_guests)
    ? raw.accompanying_guests
    : Array.isArray(raw.accompanyingGuests)
      ? raw.accompanyingGuests
      : [];

  const found =
    raw.cnicOrPassport ||
    raw.cnic_or_passport ||
    raw.cnic ||
    primary.cnic_or_passport ||
    primary.cnicOrPassport ||
    primary.cnic ||
    accompanying.find(
      (m) => m?.cnic_or_passport || m?.cnicOrPassport || m?.cnic,
    )?.cnic_or_passport ||
    accompanying.find(
      (m) => m?.cnic_or_passport || m?.cnicOrPassport || m?.cnic,
    )?.cnicOrPassport ||
    accompanying.find(
      (m) => m?.cnic_or_passport || m?.cnicOrPassport || m?.cnic,
    )?.cnic ||
    "";

  return String(found).trim() || "Not Provided";
}

export function normalizeBookingRecord(raw = {}) {
  const primary = raw.primary_guest || raw.primaryGuest || {};
  const emergency = raw.emergency_contact || raw.emergencyContact || {};
  const prop = raw.property || {};

  const id = raw.id ?? raw.booking_id ?? `BK-${Date.now()}`;
  const bookingCode =
    raw.bookingCode || raw.booking_code || String(id).replace(/^BK-/, "");

  const propertyTitle =
    String(
      raw.propertyTitle || raw.property_title || prop.title || raw.title || "",
    ).trim() || "Property";

  const propertyCity = extractCity(raw);

  const guestName =
    String(
      raw.guestName ||
        raw.guest_name ||
        primary.full_name ||
        primary.fullName ||
        primary.name ||
        "",
    ).trim() || "Guest";

  const guestEmail =
    String(raw.guestEmail || raw.guest_email || primary.email || "").trim() ||
    "Email Not Provided";

  const guestPhone =
    String(
      raw.guestPhone ||
        raw.guest_phone ||
        primary.phone ||
        primary.contact ||
        "",
    ).trim() || "Phone Not Provided";

  const cnicOrPassport = extractCnic(raw);

  const submittedAt =
    raw.submittedAt ||
    raw.submitted_at ||
    raw.createdAt ||
    raw.created_at ||
    new Date().toISOString();

  const submittedTimeDisplay =
    raw.submittedTimeDisplay || formatDateTimeDisplay(submittedAt);

  const rawStatus = String(raw.status || "Pending");
  let normalizedStatus = "Pending";
  if (/confirm|approv|complet/i.test(rawStatus)) {
    normalizedStatus = /complet/i.test(rawStatus) ? "Completed" : "Confirmed";
  } else if (/cancel|reject|declin/i.test(rawStatus)) {
    normalizedStatus = "Cancelled";
  }

  const totalAmount = Number(
    raw.totalAmount ?? raw.total_amount ?? raw.amount ?? 0,
  );

  return {
    ...raw,
    id,
    bookingCode,
    propertyId: raw.propertyId ?? raw.property_id ?? prop.id ?? null,
    propertyTitle,
    propertyCity,
    location: raw.location || raw.address || propertyCity,
    guestName,
    guestEmail,
    guestPhone,
    cnicOrPassport,
    emergencyName:
      raw.emergencyName || raw.emergency_name || emergency.name || "",
    emergencyRelation:
      raw.emergencyRelation ||
      raw.emergency_relation ||
      emergency.relation ||
      "",
    emergencyPhone:
      raw.emergencyPhone || raw.emergency_phone || emergency.phone || "",
    checkIn: raw.checkIn || raw.check_in || "",
    checkOut: raw.checkOut || raw.check_out || "",
    nightsCount: Number(raw.nightsCount ?? raw.nights_count ?? 1),
    guestsCount: Number(raw.guestsCount ?? raw.guests_count ?? 1),
    groupType: raw.groupType || raw.group_type || "Solo Stay",
    totalAmount: Number.isFinite(totalAmount) ? totalAmount : 0,
    paymentMethod: raw.paymentMethod || raw.payment_method || "Online Payment",
    paymentStatus: raw.paymentStatus || raw.payment_status || "Paid",
    status: normalizedStatus,
    submittedAt,
    submittedTimeDisplay,
    syncedToDb: Boolean(raw.syncedToDb),
  };
}

export const normalizeBooking = normalizeBookingRecord;

function attachPriorityMeta(list) {
  const normalizedList = (Array.isArray(list) ? list : []).map((item) =>
    normalizeBookingRecord(item),
  );

  const sortedByTime = [...normalizedList].sort(
    (a, b) =>
      new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime(),
  );

  const rankById = new Map();
  const earliestByPropertyWindow = new Map();

  sortedByTime.forEach((item, idx) => {
    rankById.set(String(item.id), idx + 1);
    const key = `${item.propertyId ?? item.propertyTitle}::${item.checkIn}::${item.checkOut}`;
    if (!earliestByPropertyWindow.has(key) && item.status !== "Cancelled") {
      earliestByPropertyWindow.set(key, item);
    }
  });

  return normalizedList.map((item) => {
    const key = `${item.propertyId ?? item.propertyTitle}::${item.checkIn}::${item.checkOut}`;
    const earliest = earliestByPropertyWindow.get(key);
    const isOutbid =
      Boolean(earliest) &&
      String(earliest.id) !== String(item.id) &&
      item.status === "Pending";

    return {
      ...item,
      priorityRank: rankById.get(String(item.id)) || 1,
      isOutbidByEarlierGuest: isOutbid,
      earlierGuestName: earliest?.guestName || "",
      earlierGuestTime: earliest?.submittedTimeDisplay || "",
      guestConflictMessage:
        item.guestConflictMessage ||
        (isOutbid
          ? `Apka property koi or select kro q ky phly ye booked ho chuki ha (${earliest.guestName} ne ${earliest.submittedTimeDisplay} par pehle reserve/pay kiya tha).`
          : ""),
    };
  });
}

export const evaluateBookingsPriorityAndConflicts = attachPriorityMeta;

export function loadSyncedBookings() {
  const deletedSet = getPermanentlyDeletedIds();
  const hostRaw = safeParseArray(
    localStorage.getItem(STORAGE_KEYS.HOST_BOOKINGS),
  );
  const guestRaw = safeParseArray(
    localStorage.getItem(STORAGE_KEYS.GUEST_BOOKINGS),
  );

  const mergedMap = new Map();

  [...guestRaw, ...hostRaw].forEach((item) => {
    if (!item || typeof item !== "object") return;
    const norm = normalizeBookingRecord(item);
    if (
      deletedSet.has(String(norm.id)) ||
      deletedSet.has(String(norm.bookingCode))
    ) {
      return;
    }
    const existing = mergedMap.get(String(norm.id));
    mergedMap.set(String(norm.id), existing ? { ...existing, ...norm } : norm);
  });

  const combined = Array.from(mergedMap.values()).sort(
    (a, b) =>
      new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
  );

  return attachPriorityMeta(combined);
}

export function saveSyncedBookings(bookingsList) {
  const deletedSet = getPermanentlyDeletedIds();
  const cleaned = (Array.isArray(bookingsList) ? bookingsList : [])
    .map((item) => normalizeBookingRecord(item))
    .filter(
      (item) =>
        !deletedSet.has(String(item.id)) &&
        !deletedSet.has(String(item.bookingCode)),
    );

  const prioritized = attachPriorityMeta(cleaned);
  localStorage.setItem(STORAGE_KEYS.HOST_BOOKINGS, JSON.stringify(prioritized));

  const existingGuest = safeParseArray(
    localStorage.getItem(STORAGE_KEYS.GUEST_BOOKINGS),
  );
  const byId = new Map(prioritized.map((b) => [String(b.id), b]));

  const updatedGuest = existingGuest
    .filter(
      (g) =>
        !deletedSet.has(String(g?.id)) &&
        !deletedSet.has(String(g?.bookingCode)),
    )
    .map((g) => {
      const match = byId.get(String(g.id));
      if (!match) return g;
      const isConfirmed =
        match.status === "Confirmed" || match.status === "Completed";
      return {
        ...g,
        propertyTitle: match.propertyTitle,
        propertyCity: match.propertyCity,
        guestName: match.guestName,
        guestEmail: match.guestEmail,
        guestPhone: match.guestPhone,
        cnicOrPassport: match.cnicOrPassport,
        totalAmount: match.totalAmount,
        status: match.status,
        hostApproved: isConfirmed,
        current_step: isConfirmed ? 4 : (g.current_step ?? 3),
      };
    });

  localStorage.setItem(
    STORAGE_KEYS.GUEST_BOOKINGS,
    JSON.stringify(updatedGuest),
  );

  window.dispatchEvent(new CustomEvent(BOOKINGS_UPDATED_EVENT));
  return prioritized;
}

export function deleteBookingsPermanently(idsToDelete = []) {
  const idSet = new Set(idsToDelete.map(String));
  markBookingsAsDeleted(Array.from(idSet));

  const currentHost = safeParseArray(
    localStorage.getItem(STORAGE_KEYS.HOST_BOOKINGS),
  ).filter(
    (b) => !idSet.has(String(b.id)) && !idSet.has(String(b.bookingCode)),
  );

  const currentGuest = safeParseArray(
    localStorage.getItem(STORAGE_KEYS.GUEST_BOOKINGS),
  ).filter(
    (b) => !idSet.has(String(b.id)) && !idSet.has(String(b.bookingCode)),
  );

  localStorage.setItem(STORAGE_KEYS.HOST_BOOKINGS, JSON.stringify(currentHost));
  localStorage.setItem(
    STORAGE_KEYS.GUEST_BOOKINGS,
    JSON.stringify(currentGuest),
  );

  window.dispatchEvent(new CustomEvent(BOOKINGS_UPDATED_EVENT));
  return loadSyncedBookings();
}

export function recordPaidBookingAfterPayment(payload) {
  const record = normalizeBookingRecord({
    ...payload,
    paymentStatus: "Paid",
    status: "Pending",
    submittedAt: payload.submittedAt || new Date().toISOString(),
  });

  const existing = loadSyncedBookings();
  const updatedList = saveSyncedBookings([record, ...existing]);
  const enriched =
    updatedList.find((item) => String(item.id) === String(record.id)) || record;

  if (enriched.isOutbidByEarlierGuest) {
    pushGuestMessage({
      dedupeKey: `conflict-${enriched.id}`,
      recipientEmail: enriched.guestEmail,
      recipientName: enriched.guestName,
      propertyTitle: enriched.propertyTitle,
      text: enriched.guestConflictMessage,
      createdAt: enriched.submittedAt,
    });
  }

  return enriched;
}

export function approveBookingWithPriority(bookingsList, targetId) {
  const target = bookingsList.find((b) => String(b.id) === String(targetId));
  if (!target) return bookingsList;

  const sameSlotKey = `${target.propertyId ?? target.propertyTitle}::${target.checkIn}::${target.checkOut}`;

  const next = bookingsList.map((b) => {
    if (String(b.id) === String(targetId)) {
      return { ...b, status: "Confirmed", hostApproved: true };
    }
    const bKey = `${b.propertyId ?? b.propertyTitle}::${b.checkIn}::${b.checkOut}`;
    if (bKey === sameSlotKey && b.status === "Pending") {
      const conflictMsg = `Apka property koi or select kro q ky phly ye booked ho chuki ha (${target.guestName} ki booking confirm ho chuki hai).`;
      pushGuestMessage({
        dedupeKey: `approved-conflict-${b.id}`,
        recipientEmail: b.guestEmail,
        recipientName: b.guestName,
        propertyTitle: b.propertyTitle,
        text: conflictMsg,
        createdAt: new Date().toISOString(),
      });
      return {
        ...b,
        status: "Cancelled",
        guestConflictMessage: conflictMsg,
      };
    }
    return b;
  });

  return saveSyncedBookings(next);
}

export function getGuestMessages() {
  return safeParseArray(localStorage.getItem(STORAGE_KEYS.GUEST_MESSAGES));
}

export function saveGuestMessages(messages = []) {
  localStorage.setItem(
    STORAGE_KEYS.GUEST_MESSAGES,
    JSON.stringify(Array.isArray(messages) ? messages : []),
  );
  window.dispatchEvent(new CustomEvent(BOOKINGS_UPDATED_EVENT));
}

export function pushGuestMessage(msg) {
  const existing = getGuestMessages();
  if (msg.dedupeKey && existing.some((m) => m.dedupeKey === msg.dedupeKey)) {
    return existing;
  }
  const entry = {
    id: msg.id || `MSG-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    dedupeKey: msg.dedupeKey || null,
    recipientEmail: msg.recipientEmail || "",
    recipientName: msg.recipientName || "Guest",
    propertyTitle: msg.propertyTitle || "Property",
    text: msg.text,
    read: false,
    createdAt: msg.createdAt || new Date().toISOString(),
  };
  const updated = [entry, ...existing];
  saveGuestMessages(updated);
  return updated;
}
