import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { formatRangeInZone } from '../lib/timezone.js';

export default function BookingsTab({ tz }) {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState(null);

  async function loadBookings() {
    const { bookings } = await api.get('/api/admin/bookings');
    setBookings(bookings);
    setLoading(false);
  }

  useEffect(() => {
    loadBookings().catch(() => setLoading(false));
  }, []);

  async function cancelBooking(id) {
    setCancellingId(id);
    try {
      const { booking } = await api.delete(`/api/admin/bookings/${id}`);
      setBookings((prev) => prev.map((item) => (item.id === id ? { ...item, status: booking.status } : item)));
    } catch (err) {
      alert(err.message);
    } finally {
      setCancellingId(null);
    }
  }

  if (loading) return <p className="text-sm text-gray-400">Loading scheduled calls…</p>;

  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-gray-500 border-b border-gray-100 bg-gray-50">
            <th className="px-4 py-2.5 font-medium">User</th>
            <th className="px-4 py-2.5 font-medium">Mentor</th>
            <th className="px-4 py-2.5 font-medium">Call type</th>
            <th className="px-4 py-2.5 font-medium">When ({tz})</th>
            <th className="px-4 py-2.5 font-medium">Meet link</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 font-medium">Action</th>
          </tr>
        </thead>
        <tbody>
          {bookings.map((b) => (
            <tr key={b.id} className="border-b border-gray-50 last:border-0">
              <td className="px-4 py-2.5 text-gray-800">{b.user_name}</td>
              <td className="px-4 py-2.5 text-gray-800">{b.mentor_name}</td>
              <td className="px-4 py-2.5 text-gray-600">{b.call_type_name}</td>
              <td className="px-4 py-2.5 text-gray-600">{formatRangeInZone(b.start_at, b.end_at, tz)}</td>
              <td className="px-4 py-2.5">
                <a href={b.meet_link} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">
                  Join
                </a>
              </td>
              <td className="px-4 py-2.5">
                <span className="text-[11px] uppercase text-gray-500">{b.status}</span>
              </td>
              <td className="px-4 py-2.5">
                {b.status === 'scheduled' ? (
                  <button
                    onClick={() => cancelBooking(b.id)}
                    disabled={cancellingId === b.id}
                    className="text-xs text-red-600 hover:text-red-700 disabled:opacity-50"
                  >
                    {cancellingId === b.id ? 'Cancelling…' : 'Cancel'}
                  </button>
                ) : (
                  <span className="text-xs text-gray-400">—</span>
                )}
              </td>
            </tr>
          ))}
          {bookings.length === 0 && (
            <tr>
              <td colSpan={7} className="px-4 py-6 text-center text-gray-400 text-sm">No calls scheduled yet.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
