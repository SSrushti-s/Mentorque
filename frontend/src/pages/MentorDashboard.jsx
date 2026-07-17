import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';
import AvailabilityGrid from '../components/AvailabilityGrid.jsx';

// Deliberately near-identical to UserDashboard — the brief specifies mentors
// and users have the exact same "add availability only, cannot book" flow.
// Kept as a separate page component (rather than one generic component
// parameterized by role) because in a real product these two screens tend
// to diverge quickly (e.g. mentors later get profile-tag editing, users get
// a "request a call" button) — better to let them evolve independently now
// than to fight a shared abstraction later.
export default function MentorDashboard() {
  const { user, logout } = useAuth();
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(null);

  useEffect(() => {
    api.get('/api/availability/me').then(({ slots }) => {
      setSlots(slots);
      setLoading(false);
    });
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      const { slots: saved } = await api.post('/api/availability', { slots });
      setSlots(saved);
      setSavedAt(new Date());
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-8">
      <header className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Hi, {user.name}</h1>
          <p className="text-sm text-gray-500">Mark the hours you're free to take mentoring calls this week.</p>
        </div>
        <button onClick={logout} className="text-sm text-gray-500 hover:text-gray-800">
          Sign out
        </button>
      </header>

      {loading ? (
        <p className="text-sm text-gray-400">Loading your availability…</p>
      ) : (
        <div className="bg-white border border-gray-200 rounded-2xl p-6">
          <AvailabilityGrid value={slots} onChange={setSlots} />
          <div className="flex items-center gap-3 mt-6">
            <button
              onClick={handleSave}
              disabled={saving}
              className="bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg px-4 py-2 transition"
            >
              {saving ? 'Saving…' : 'Save availability'}
            </button>
            {savedAt && <span className="text-xs text-gray-400">Saved {savedAt.toLocaleTimeString()}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
