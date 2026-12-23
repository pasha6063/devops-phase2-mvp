// Central backend URL configuration for RentIQ.
//
// REACT_APP_API_BASE_URL is the backend's root URL, without a trailing slash
// and without /api/v1. Create React App reads REACT_APP_* variables at BUILD
// time (`npm run build`), so the value is baked into the bundle.
//
//   not set   -> http://localhost:8000  (local development with `npm start`)
//   ""        -> same origin: requests go to /api/v1/... on the site that
//                serves the frontend (used in Docker, where nginx forwards
//                /api/ and /static/uploads/ to the backend container)
//   a URL     -> that backend, e.g. https://api.example.com

const configured = import.meta.env.VITE_API_URL;
const rawBaseUrl = configured === undefined ? "http://localhost:8000" : configured;

// Backend root, e.g. http://localhost:8000, or "" for same-origin
// (used for /static/uploads images)
export const API_ROOT = rawBaseUrl.trim().replace(/\/+$/, "");

// Versioned API prefix, e.g. http://localhost:8000/api/v1 or /api/v1
export const API_V1 = `${API_ROOT}/api/v1`;
