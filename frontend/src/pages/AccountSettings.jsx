import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  User,
  Mail,
  Lock,
  ShieldCheck,
  ArrowLeft,
  Save,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  LogOut,
} from "lucide-react";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import {
  getTabToken,
  getTabAuthSession,
  setTabAuthSession,
} from "../utils/authSession";
import { API_ROOT } from "../config/api";
import { getPasswordError } from "../utils/passwordRules";

const API_BASE_URL = `${API_ROOT}/api/v1`;

export default function AccountSettings() {
  const navigate = useNavigate();
  const activeSession = getTabAuthSession();
  const activeUserObj =
    activeSession?.user && typeof activeSession.user === "object"
      ? activeSession.user
      : null;

  const initialName =
    activeSession?.userName ||
    activeUserObj?.full_name ||
    activeUserObj?.name ||
    localStorage.getItem("userName") ||
    localStorage.getItem("user_name") ||
    localStorage.getItem("fullName") ||
    "";

  const initialEmail =
    activeSession?.email ||
    activeUserObj?.email ||
    localStorage.getItem("email") ||
    "";

  const initialRole =
    activeSession?.userRole ||
    activeUserObj?.role ||
    localStorage.getItem("userRole") ||
    localStorage.getItem("role") ||
    "guest";

  // Profile State
  const [fullName, setFullName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [role] = useState(initialRole);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState(null);

  // Password Change State
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState(null);

  // Fetch latest user profile from backend if token exists
  useEffect(() => {
    const token = getTabToken();
    if (!token) return;

    const fetchProfile = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/me`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (res.ok) {
          const data = await res.json();
          const fetchedName =
            data.full_name || data.name || data.userName || "";
          const fetchedEmail = data.email || "";

          if (fetchedName) {
            setFullName(fetchedName);
            localStorage.setItem("userName", fetchedName);
            localStorage.setItem("user_name", fetchedName);
          }
          if (fetchedEmail) {
            setEmail(fetchedEmail);
            localStorage.setItem("email", fetchedEmail);
          }
        }
      } catch {
        // Keep localStorage values as fallback
      }
    };

    fetchProfile();
  }, []);

  // Save Profile Changes
  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileFeedback(null);

    if (!fullName.trim() || !email.trim()) {
      setProfileFeedback({
        type: "error",
        message: "Please enter both your full name and email address.",
      });
      return;
    }

    setProfileLoading(true);
    const token = getTabToken();

    try {
      if (token) {
        const res = await fetch(`${API_BASE_URL}/auth/profile`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            full_name: fullName.trim(),
            email: email.trim(),
          }),
        });

        if (!res.ok && res.status !== 404 && res.status !== 405) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.detail || "Failed to update profile");
        }
      }

      const trimmedName = fullName.trim();
      const trimmedEmail = email.trim();

      localStorage.setItem("userName", trimmedName);
      localStorage.setItem("user_name", trimmedName);
      localStorage.setItem("fullName", trimmedName);
      localStorage.setItem("email", trimmedEmail);

      try {
        const currentSession = getTabAuthSession();
        if (currentSession) {
          sessionStorage.setItem(
            "rentiq_tab_auth_session",
            JSON.stringify({
              ...currentSession,
              userName: trimmedName,
              email: trimmedEmail,
            }),
          );
        }
      } catch {
        // Ignore session storage errors
      }

      setProfileFeedback({
        type: "success",
        message: "Account details updated successfully!",
      });
    } catch (err) {
      setProfileFeedback({
        type: "error",
        message: err.message || "Could not update profile.",
      });
    } finally {
      setProfileLoading(false);
    }
  };

  // Change Password
  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordFeedback(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordFeedback({
        type: "error",
        message: "Please fill out all password fields.",
      });
      return;
    }

    const newPasswordError = getPasswordError(newPassword);
    if (newPasswordError) {
      setPasswordFeedback({
        type: "error",
        message: newPasswordError,
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        type: "error",
        message: "New password and confirm password do not match.",
      });
      return;
    }

    setPasswordLoading(true);
    const token = getTabToken();

    try {
      if (!token) {
        throw new Error("Please log in again to change your password.");
      }

      const res = await fetch(`${API_BASE_URL}/auth/change-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });

      // Only report success when the backend actually confirmed the change.
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const detail = Array.isArray(errData.detail)
          ? errData.detail.map((d) => d.msg).join(", ")
          : errData.detail;
        throw new Error(detail || "Failed to change password");
      }

      // The backend revokes all older tokens and returns a fresh one for this
      // session; store it so this tab stays signed in.
      const data = await res.json().catch(() => ({}));
      if (data.access_token) {
        setTabAuthSession({ ...getTabAuthSession(), token: data.access_token });
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordFeedback({
        type: "success",
        message:
          "Password changed successfully! You have been signed out on other devices and tabs.",
      });
    } catch (err) {
      setPasswordFeedback({
        type: "error",
        message: err.message || "Could not change password.",
      });
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleLogout = () => {
    try {
      sessionStorage.removeItem("token");
      sessionStorage.removeItem("access_token");
      sessionStorage.removeItem("rentiq_tab_auth_session");
    } catch {
      // Ignore storage errors
    }
    localStorage.removeItem("token");
    localStorage.removeItem("access_token");
    localStorage.removeItem("userRole");
    localStorage.removeItem("role");
    localStorage.removeItem("userName");
    localStorage.removeItem("user_name");
    localStorage.removeItem("email");
    navigate("/login");
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-gray-50">
      <div>
        <Navbar />

        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Top Bar */}
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="inline-flex items-center gap-2 text-xs font-bold text-gray-600 hover:text-coral-500 bg-white border border-gray-200 px-4 py-2 rounded-xl transition cursor-pointer shadow-xs"
            >
              <ArrowLeft size={16} /> Back
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 text-xs font-bold text-rose-600 hover:bg-rose-50 bg-white border border-rose-200 px-4 py-2 rounded-xl transition cursor-pointer shadow-xs"
            >
              <LogOut size={15} /> Sign Out
            </button>
          </div>

          {/* Page Header */}
          <div className="mb-8">
            <h1 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
              Account Settings
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 font-medium mt-1">
              Manage your personal profile information and security credentials
            </p>
          </div>

          <div className="space-y-8">
            {/* Profile Information Card */}
            <form
              onSubmit={handleProfileSave}
              className="bg-white rounded-3xl border border-gray-200 shadow-sm p-6 sm:p-8 space-y-6"
            >
              <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-coral-500/10 text-coral-500 flex items-center justify-center">
                    <User size={20} />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-gray-900">
                      Profile Information
                    </h2>
                    <p className="text-xs text-gray-500 font-medium">
                      Update your display name and email address
                    </p>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-gray-100 text-gray-700 capitalize">
                  <ShieldCheck size={13} className="text-coral-500" />
                  {role}
                </span>
              </div>

              {profileFeedback && (
                <div
                  className={`p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2.5 ${
                    profileFeedback.type === "success"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-rose-50 text-rose-700 border border-rose-200"
                  }`}
                >
                  {profileFeedback.type === "success" ? (
                    <CheckCircle2 size={16} className="shrink-0" />
                  ) : (
                    <AlertCircle size={16} className="shrink-0" />
                  )}
                  <span>{profileFeedback.message}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                    <User size={13} className="text-gray-400" />
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full bg-gray-50 border border-gray-200 text-xs font-semibold text-gray-900 rounded-xl p-3 focus:outline-none focus:border-coral-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                    <Mail size={13} className="text-gray-400" />
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email"
                    className="w-full bg-gray-50 border border-gray-200 text-xs font-semibold text-gray-900 rounded-xl p-3 focus:outline-none focus:border-coral-500"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={profileLoading}
                  className="inline-flex items-center gap-2 bg-coral-500 hover:bg-coral-600 disabled:opacity-60 text-white text-xs font-bold px-6 py-3 rounded-xl shadow-md transition cursor-pointer"
                >
                  <Save size={14} />
                  {profileLoading ? "Saving..." : "Save Profile Changes"}
                </button>
              </div>
            </form>

            {/* Change Password Card */}
            <form
              onSubmit={handlePasswordChange}
              className="bg-white rounded-3xl border border-gray-200 shadow-sm p-6 sm:p-8 space-y-6"
            >
              <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
                <div className="w-10 h-10 rounded-2xl bg-coral-500/10 text-coral-500 flex items-center justify-center">
                  <KeyRound size={20} />
                </div>
                <div>
                  <h2 className="text-base font-black text-gray-900">
                    Change Password
                  </h2>
                  <p className="text-xs text-gray-500 font-medium">
                    Keep your account secure with a strong password
                  </p>
                </div>
              </div>

              {passwordFeedback && (
                <div
                  className={`p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2.5 ${
                    passwordFeedback.type === "success"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-rose-50 text-rose-700 border border-rose-200"
                  }`}
                >
                  {passwordFeedback.type === "success" ? (
                    <CheckCircle2 size={16} className="shrink-0" />
                  ) : (
                    <AlertCircle size={16} className="shrink-0" />
                  )}
                  <span>{passwordFeedback.message}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                    <Lock size={13} className="text-gray-400" />
                    Current Password
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPass ? "text" : "password"}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                      className="w-full bg-gray-50 border border-gray-200 text-xs font-semibold text-gray-900 rounded-xl p-3 pr-10 focus:outline-none focus:border-coral-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPass((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 cursor-pointer"
                    >
                      {showCurrentPass ? (
                        <EyeOff size={15} />
                      ) : (
                        <Eye size={15} />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                    <Lock size={13} className="text-gray-400" />
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPass ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password"
                      className="w-full bg-gray-50 border border-gray-200 text-xs font-semibold text-gray-900 rounded-xl p-3 pr-10 focus:outline-none focus:border-coral-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 cursor-pointer"
                    >
                      {showNewPass ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                    <Lock size={13} className="text-gray-400" />
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full bg-gray-50 border border-gray-200 text-xs font-semibold text-gray-900 rounded-xl p-3 focus:outline-none focus:border-coral-500"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={passwordLoading}
                  className="inline-flex items-center gap-2 bg-gray-900 hover:bg-gray-800 disabled:opacity-60 text-white text-xs font-bold px-6 py-3 rounded-xl shadow-md transition cursor-pointer"
                >
                  <KeyRound size={14} />
                  {passwordLoading ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
}
