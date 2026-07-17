import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { formatRangeInZone } from '../lib/timezone.js';

// The core "new admin flow" from the brief, all in one guided modal:
//   1. Confirm/select call type (pre-filled if opened from a pending request)
//   2. See ranked mentor recommendations (with human-readable "why")
//   3. Pick a mentor -> see overlapping availability windows
//   4. Pick a slot -> confirm -> booking created, meet link + email stubbed
export default function BookingModal({ user, callTypes, initialCallTypeId, callRequestId, tz, onClose, onBooked }) {
  const [step, setStep] = useState(1);
  const [callTypeId, setCallTypeId] = useState(initialCallTypeId || callTypes[0]?.id || '');
  const [recommendations, setRecommendations] = useState([]);
  const [loadingRecs, setLoadingRecs] = useState(false);
  const [selectedMentor, setSelectedMentor] = useState(null);
  const [overlap, setOverlap] = useState([]);
  const [loadingOverlap, setLoadingOverlap] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState('');

  async function fetchRecommendations() {
    setLoadingRecs(true);
    setError('');
    try {
      const { ranked } = await api.post('/api/admin/recommend', { userId: user.id, callTypeId });
      setRecommendations(ranked);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingRecs(false);
    }
  }

  function slotKey(slot) {
    return `${slot.start_at}|${slot.end_at}`;
  }

  function isSelectedSlot(slot) {
    return Boolean(selectedSlot && selectedSlot.start_at === slot.start_at && selectedSlot.end_at === slot.end_at);
  }

  async function selectMentor(mentor) {
    setSelectedMentor(mentor);
    setSelectedSlot(null);
    setLoadingOverlap(true);
    setError('');
    try {
      const { overlap } = await api.get('/api/admin/overlap', { userId: user.id, mentorId: mentor.id });
      const uniqueOverlap = Array.from(
        new Map((overlap || []).map((slot) => [slotKey(slot), slot])).values()
      );
      setOverlap(uniqueOverlap);
      setStep(3);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingOverlap(false);
    }
  }

  async function confirmBooking() {
    if (!selectedSlot || !selectedMentor) return;
    setBooking(true);
    setError('');
    try {
      const { booking } = await api.post('/api/admin/bookings', {
        userId: user.id,
        mentorId: selectedMentor.id,
        callTypeId,
        startAt: selectedSlot.start_at,
        endAt: selectedSlot.end_at,
        callRequestId,
      });
      onBooked(booking);
    } catch (err) {
      setError(err.message);
    } finally {
      setBooking(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 px-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Book a call for {user.name}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700">✕</button>
        </div>

        <div className="px-6 py-5 space-y-5">
          {error && <p className="text-sm text-red-600">{error}</p>}

          {/* Step 1: call type */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Call type</label>
            <select
              value={callTypeId}
              onChange={(e) => setCallTypeId(e.target.value)}
              disabled={step > 1}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-50"
            >
              {callTypes.map((ct) => (
                <option key={ct.id} value={ct.id}>{ct.name}</option>
              ))}
            </select>
            {step === 1 && (
              <button
                onClick={fetchRecommendations}
                disabled={loadingRecs || !callTypeId}
                className="mt-3 w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg py-2 transition"
              >
                {loadingRecs ? 'Finding mentors…' : 'Find recommended mentors'}
              </button>
            )}
          </div>

          {/* Step 2: recommended mentors */}
          {step >= 2 && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-gray-700">Recommended mentors</label>
                {step > 2 && (
                  <button onClick={() => setStep(2)} className="text-xs text-brand-600 hover:underline">
                    change
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {recommendations.map((r) => (
                  <button
                    key={r.mentor.id}
                    onClick={() => selectMentor(r.mentor)}
                    className={[
                      'w-full text-left border rounded-xl px-4 py-3 transition',
                      selectedMentor?.id === r.mentor.id
                        ? 'border-brand-500 bg-brand-50'
                        : 'border-gray-200 hover:border-brand-300',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm text-gray-900">{r.mentor.name}</span>
                      <span className="text-xs text-gray-400">match {Math.round(r.score * 100)}%</span>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">Because: {r.reasons.join(' · ')}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Step 3: overlap + slot picker */}
          {step >= 3 && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Overlapping availability ({tz})
              </label>
              {loadingOverlap ? (
                <p className="text-xs text-gray-400">Checking overlap…</p>
              ) : overlap.length === 0 ? (
                <p className="text-xs text-gray-400">No overlapping availability this week.</p>
              ) : (
                <div className="grid grid-cols-1 gap-1.5 max-h-48 overflow-y-auto pr-1">
                  {overlap.map((slot) => (
                    <button
                      key={slotKey(slot)}
                      onClick={() => setSelectedSlot(slot)}
                      className={[
                        'text-left text-sm border rounded-lg px-3 py-2 transition',
                        isSelectedSlot(slot)
                          ? 'border-brand-500 bg-brand-50'
                          : 'border-gray-200 hover:border-brand-300',
                      ].join(' ')}
                    >
                      {formatRangeInZone(slot.start_at, slot.end_at, tz)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {step >= 3 && (
          <div className="px-6 py-4 border-t border-gray-100">
            <button
              onClick={confirmBooking}
              disabled={!selectedSlot || booking}
              className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg py-2.5 transition"
            >
              {booking ? 'Booking…' : 'Confirm & book call'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
