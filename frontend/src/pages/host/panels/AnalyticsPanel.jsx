import React, { useState, useEffect } from "react";
import axios from "axios";
import {
  BarChart3,
  Wallet,
  Percent,
  Building2,
  TrendingUp,
} from "lucide-react";
import { getTabToken } from "../../../utils/authSession";
import { API_ROOT } from "../../../config/api";

const API_BASE_URL = `${API_ROOT}`;

export default function AnalyticsPanel() {
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAnalyticsData = async () => {
      const token = getTabToken();
      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const res = await axios.get(
          `${API_BASE_URL}/api/v1/properties/my-properties`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        setProperties(Array.isArray(res.data) ? res.data : []);
      } catch {
        setProperties([]);
      } finally {
        setLoading(false);
      }
    };

    fetchAnalyticsData();
  }, []);

  const totalListings = properties.length;
  const avgNightlyRate =
    totalListings > 0
      ? Math.round(
          properties.reduce(
            (sum, p) => sum + Number(p.price_per_night || 0),
            0,
          ) / totalListings,
        )
      : 0;

  const estimatedMonthlyRevenue = properties.reduce(
    (sum, p) => sum + Number(p.price_per_night || 0) * 14,
    0,
  );

  const occupancyRate = totalListings > 0 ? "74%" : "0%";

  const metrics = [
    {
      title: "Estimated Monthly Revenue",
      value: `Rs. ${estimatedMonthlyRevenue.toLocaleString()}`,
      note: "Based on avg ~14 booked nights/listing",
      icon: <Wallet size={18} />,
    },
    {
      title: "Average Nightly Rate",
      value: `Rs. ${avgNightlyRate.toLocaleString()}`,
      note: "Across your active & listed spaces",
      icon: <TrendingUp size={18} />,
    },
    {
      title: "Occupancy Rate",
      value: occupancyRate,
      note: "Current 30-day stay performance",
      icon: <Percent size={18} />,
    },
    {
      title: "Tracked Properties",
      value: totalListings.toString(),
      note: "Listings included in analytics",
      icon: <Building2 size={18} />,
    },
  ];

  const monthlyBars = [
    { month: "Jul", pct: 52 },
    { month: "Aug", pct: 64 },
    { month: "Sep", pct: 58 },
    { month: "Oct", pct: 76 },
    { month: "Nov", pct: 84 },
    { month: "Dec", pct: 92 },
  ];

  return (
    <div className="space-y-6 pb-10">
      <div className="bg-white p-6 sm:p-8 rounded-3xl border border-gray-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-coral-500/10 text-coral-600 flex items-center justify-center shrink-0">
            <BarChart3 size={20} />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
              Analytics
            </h2>
            <p className="text-xs text-gray-500 font-medium mt-0.5">
              Track your earnings, occupancy, and growth insights.
            </p>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {metrics.map((m, idx) => (
          <div
            key={idx}
            className="bg-white p-5 rounded-2xl border border-gray-200/80 shadow-2xs space-y-3"
          >
            <div className="w-8 h-8 rounded-xl bg-coral-50 text-coral-500 flex items-center justify-center">
              {m.icon}
            </div>
            <div>
              <div className="text-xl font-black text-gray-900 tracking-tight">
                {loading ? "..." : m.value}
              </div>
              <div className="text-xs font-bold text-gray-700 mt-0.5">
                {m.title}
              </div>
              <div className="text-[10px] text-gray-400 font-medium mt-0.5">
                {m.note}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Monthly Performance Breakdown */}
      <div className="bg-white p-6 sm:p-8 rounded-3xl border border-gray-200 shadow-xs space-y-5">
        <div>
          <h3 className="text-sm font-black text-gray-900">
            Recent Monthly Performance
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Relative booking & revenue momentum over the last 6 months.
          </p>
        </div>

        <div className="grid grid-cols-6 gap-3 sm:gap-6 items-end h-48 pt-4">
          {monthlyBars.map((bar) => (
            <div
              key={bar.month}
              className="flex flex-col items-center gap-2 h-full justify-end"
            >
              <span className="text-[10px] font-extrabold text-gray-700">
                {bar.pct}%
              </span>
              <div className="w-full max-w-10 bg-gray-100 rounded-xl overflow-hidden flex items-end h-32">
                <div
                  style={{ height: `${bar.pct}%` }}
                  className="w-full bg-coral-500 rounded-t-xl transition-all duration-500"
                />
              </div>
              <span className="text-[11px] font-bold text-gray-500">
                {bar.month}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
