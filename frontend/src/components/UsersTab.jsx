import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { formatRangeInZone } from '../lib/timezone.js';
import BookingModal from './BookingModal.jsx';

// Replaces the old "pick a user from a dropdown" admin flow with a
// searchable list + detail panel, per the walkthrough video's request for
// a Cal.com/Acuity-style "Users tab".
export default function UsersTab({ callTypes, tz }) {
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [bookingFor, setBookingFor] = useState(null); // { callRequestId?, callTypeId? } or null

  useEffect(() => {
    setLoadingList(true);
    const t = setTimeout(() => {
      api.get('/api/admin/users', { search }).then(({ users }) => {
        setUsers(users);
        setLoadingList(false);
      });
    }, 250); // debounce search-as-you-type
    return () => clearTimeout(t);
  }, [search]);

  function loadDetail(userId) {
    setSelectedUserId(userId);
    setLoadingDetail(true);
    api.get(`/api/admin/users/${userId}`).then((data) => {
      setDetail(data);
      setLoadingDetail(false);
    });
  }

  function handleBooked() {
    setBookingFor(null);
    if (selectedUserId) loadDetail(selectedUserId); // refresh pending calls / bookings
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-[320px_1fr] gap-6">
      {/* List */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search users by name or email…"
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
        {loadingList ? (
          <p className="text-xs text-gray-400 px-1">Loading…</p>
        ) : (
          <ul className="space-y-1 max-h-[70vh] overflow-y-auto">
            {users.map((u) => (
              <li key={u.id}>
                <button
                  onClick={() => loadDetail(u.id)}
                  className={[
                    'w-full text-left px-3 py-2 rounded-lg text-sm transition',
                    selectedUserId === u.id ? 'bg-brand-50 text-brand-700' : 'hover:bg-gray-50 text-gray-700',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{u.name}</span>
                    {Number(u.pending_calls) > 0 && (
                      <span className="text-[10px] bg-amber-100 text-amber-700 rounded-full px-1.5 py-0.5">
                        {u.pending_calls} pending
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-gray-400">{u.domain}</span>
                </button>
              </li>
            ))}
            {users.length === 0 && <p className="text-xs text-gray-400 px-1">No users match.</p>}
          </ul>
        )}
      </div>

      {/* Detail */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 min-h-[300px]">
        {!selectedUserId && <p className="text-sm text-gray-400">Select a user to view details.</p>}
        {loadingDetail && <p className="text-sm text-gray-400">Loading…</p>}

        {detail && !loadingDetail && (
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-semibold text-gray-900">{detail.user.name}</h3>
              <p className="text-sm text-gray-500">{detail.user.email} · {detail.user.domain}</p>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {(detail.user.tags || []).map((t) => (
                  <span key={t} className="text-[11px] bg-gray-100 text-gray-600 rounded-full px-2 py-0.5">{t}</span>
                ))}
              </div>
              <p className="text-sm text-gray-600 mt-3 leading-relaxed">{detail.user.description}</p>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-gray-800 mb-2">Pending call requests</h4>
              {detail.callRequests.filter((r) => r.status === 'pending').length === 0 ? (
                <p className="text-xs text-gray-400">No pending requests.</p>
              ) : (
                <ul className="space-y-2">
                  {detail.callRequests
                    .filter((r) => r.status === 'pending')
                    .map((r) => (
                      <li key={r.id} className="flex items-center justify-between border border-gray-200 rounded-lg px-3 py-2">
                        <span className="text-sm text-gray-700">{r.call_type_name}</span>
                        <button
                          onClick={() => setBookingFor({ callRequestId: r.id, callTypeId: r.call_type_id })}
                          className="text-xs font-medium text-brand-600 hover:text-brand-800"
                        >
                          Find mentor & book →
                        </button>
                      </li>
                    ))}
                </ul>
              )}
              <button
                onClick={() => setBookingFor({})}
                className="mt-3 text-xs font-medium text-gray-500 hover:text-brand-700"
              >
                + Book an ad-hoc call (no existing request)
              </button>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-gray-800 mb-2">Scheduled / past calls</h4>
              {detail.bookings.length === 0 ? (
                <p className="text-xs text-gray-400">No calls booked yet.</p>
              ) : (
                <ul className="space-y-2">
                  {detail.bookings.map((b) => (
                    <li key={b.id} className="border border-gray-200 rounded-lg px-3 py-2 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-gray-800">{b.call_type_name} with {b.mentor_name}</span>
                        <span className="text-[11px] uppercase text-gray-400">{b.status}</span>
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">{formatRangeInZone(b.start_at, b.end_at, tz)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      {bookingFor && detail && (
        <BookingModal
          user={detail.user}
          callTypes={callTypes}
          initialCallTypeId={bookingFor.callTypeId}
          callRequestId={bookingFor.callRequestId}
          tz={tz}
          onClose={() => setBookingFor(null)}
          onBooked={handleBooked}
        />
      )}
    </div>
  );
}
