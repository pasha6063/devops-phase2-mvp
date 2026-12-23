import React, { useState, useEffect } from "react";
import axios from "axios";
import { TrendingUp, MapPin, Calendar } from "lucide-react";
import { getTabToken } from "../../../utils/authSession";
import { API_ROOT } from "../../../config/api";

const API_BASE_URL = `${API_ROOT}`;

export default function DemandForecastPanel() {
  const [properties, setProperties] = useState([]);
  const [selectedCity, setSelectedCity] = useState("All");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchProperties = async () => {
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
        const list = Array.isArray(res.data) ? res.data : [];
        setProperties(list);
        if (list.length > 0 && list[0].city) {
          setSelectedCity(list[0].city);
        }
      } catch {
        setProperties([]);
      } finally {
        setLoading(false);
      }
    };

    fetchProperties();
  }, []);

  const cities = [
    "All",
    ...Array.from(new Set(properties.map((p) => p.city).filter(Boolean))),
  ];

  const forecasts = [
    {
      period: "This Weekend (Fri – Sun)",
      demandLevel: "High Demand",
      score: 88,
      note: "Weekend leisure & short-stay travel peak.",
      badgeClass: "bg-emerald-50 text-emerald-700",
      barClass: "bg-emerald-500",
    },
    {
      period: "Next 14 Days",
      demandLevel: "Strong Demand",
      score: 79,
      note: "Steady corporate & family bookings expected.",
      badgeClass: "bg-coral-50 text-coral-600",
      barClass: "bg-coral-500",
    },
    {
      period: "Next 30 Days",
      demandLevel: "Moderate Demand",
      score: 68,
      note: "Good window for early-bird listing promotions.",
      badgeClass: "bg-amber-50 text-amber-700",
      barClass: "bg-amber-500",
    },
  ];

  return (
    <div className="space-y-6 pb-10">
      <div className="bg-white p-6 sm:p-8 rounded-3xl border border-gray-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-coral-500/10 text-coral-600 flex items-center justify-center shrink-0">
            <TrendingUp size={20} />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
              Demand Forecast
            </h2>
            <p className="text-xs text-gray-500 font-medium mt-0.5">
              Analyze upcoming seasonal trends and traveler demand.
            </p>
          </div>
        </div>

        {/* City Filter */}
        <div className="flex flex-wrap items-center gap-1.5 bg-gray-100 p-1 rounded-xl w-fit">
          {cities.map((city) => (
            <button
              key={city}
              type="button"
              onClick={() => setSelectedCity(city)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                selectedCity === city
                  ? "bg-white text-coral-600 shadow-2xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {city}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="bg-white p-12 rounded-3xl border border-gray-200 text-center text-xs font-bold text-gray-400 animate-pulse">
          Loading demand forecast...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {forecasts.map((item, idx) => (
            <div
              key={idx}
              className="bg-white p-6 rounded-3xl border border-gray-200 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-gray-500">
                  <Calendar size={13} className="text-coral-500" />
                  {item.period}
                </span>
                <span
                  className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full ${item.badgeClass}`}
                >
                  {item.demandLevel}
                </span>
              </div>

              <div className="flex items-baseline justify-between">
                <span className="text-3xl font-black text-gray-900">
                  {item.score}%
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-gray-500">
                  <MapPin size={12} /> {selectedCity}
                </span>
              </div>

              <div className="w-full h-2.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  style={{ width: `${item.score}%` }}
                  className={`h-full ${item.barClass} rounded-full transition-all duration-500`}
                />
              </div>

              <p className="text-xs text-gray-500 font-medium">{item.note}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
