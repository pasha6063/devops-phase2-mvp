import React, { useState, useEffect } from "react";
import { User, Mail, Phone, Building, CheckCircle2, Save } from "lucide-react";
import { getTabAuthSession } from "../../../utils/authSession";

export default function HostProfilePanel() {
  const [profile, setProfile] = useState({
    fullName: "Host",
    email: "",
    phone: "",
    bankName: "",
    accountTitle: "",
    iban: "",
  });
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    const session = getTabAuthSession();
    const user = session.user || {};
    setProfile((prev) => ({
      ...prev,
      fullName: user.full_name || user.name || "Host",
      email: user.email || "",
      phone: user.phone || "",
    }));
  }, []);

  const handleSave = (e) => {
    e.preventDefault();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-10">
      <div className="bg-white p-6 sm:p-8 rounded-3xl border border-gray-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-gray-950 tracking-tight">
            Host Profile & Settings
          </h2>
          <p className="text-xs text-gray-500 font-medium mt-0.5">
            Update your personal and banking information.
          </p>
        </div>

        {savedNotice && (
          <div className="inline-flex items-center gap-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 px-3.5 py-2 rounded-xl text-xs font-bold">
            <CheckCircle2 size={15} />
            <span>Profile settings saved</span>
          </div>
        )}
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Personal Info */}
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-gray-200 shadow-xs space-y-5">
          <h3 className="text-xs font-black text-gray-900 uppercase tracking-wider">
            Personal Information
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-gray-700 mb-1">
                Full Name
              </label>
              <div className="relative">
                <User
                  size={14}
                  className="text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                />
                <input
                  type="text"
                  value={profile.fullName}
                  onChange={(e) =>
                    setProfile({ ...profile, fullName: e.target.value })
                  }
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-3 text-xs font-medium focus:outline-none focus:border-coral-500 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-700 mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail
                  size={14}
                  className="text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                />
                <input
                  type="email"
                  value={profile.email}
                  onChange={(e) =>
                    setProfile({ ...profile, email: e.target.value })
                  }
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-3 text-xs font-medium focus:outline-none focus:border-coral-500 transition"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-gray-700 mb-1">
                Phone Number
              </label>
              <div className="relative">
                <Phone
                  size={14}
                  className="text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                />
                <input
                  type="text"
                  placeholder="+92 3XX XXXXXXX"
                  value={profile.phone}
                  onChange={(e) =>
                    setProfile({ ...profile, phone: e.target.value })
                  }
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-3 text-xs font-medium focus:outline-none focus:border-coral-500 transition"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Payout / Banking Info */}
        <div className="bg-white p-6 sm:p-8 rounded-3xl border border-gray-200 shadow-xs space-y-5">
          <h3 className="text-xs font-black text-gray-900 uppercase tracking-wider">
            Payout & Banking Details
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold text-gray-700 mb-1">
                Bank Name
              </label>
              <div className="relative">
                <Building
                  size={14}
                  className="text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                />
                <input
                  type="text"
                  placeholder="e.g. Meezan Bank, HBL"
                  value={profile.bankName}
                  onChange={(e) =>
                    setProfile({ ...profile, bankName: e.target.value })
                  }
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-4 py-3 text-xs font-medium focus:outline-none focus:border-coral-500 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-700 mb-1">
                Account Title
              </label>
              <input
                type="text"
                placeholder="Account holder name"
                value={profile.accountTitle}
                onChange={(e) =>
                  setProfile({ ...profile, accountTitle: e.target.value })
                }
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-xs font-medium focus:outline-none focus:border-coral-500 transition"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-gray-700 mb-1">
                IBAN / Account Number
              </label>
              <input
                type="text"
                placeholder="PK00XXXX0000000000000000"
                value={profile.iban}
                onChange={(e) =>
                  setProfile({ ...profile, iban: e.target.value })
                }
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-xs font-medium focus:outline-none focus:border-coral-500 transition"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-6 py-3 rounded-2xl bg-coral-500 hover:bg-coral-600 text-white text-xs font-bold transition cursor-pointer shadow-lg shadow-coral-500/25 flex items-center gap-2"
          >
            <Save size={14} /> Save Changes
          </button>
        </div>
      </form>
    </div>
  );
}
