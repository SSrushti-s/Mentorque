import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../lib/api.js';
import TimezoneToggle from '../components/TimezoneToggle.jsx';
import UsersTab from '../components/UsersTab.jsx';
import MentorsTab from '../components/MentorsTab.jsx';
import BookingsTab from '../components/BookingsTab.jsx';

const TABS = [
  { key: 'users', label: 'Users' },
  { key: 'mentors', label: 'Mentors' },
  { key: 'bookings', label: 'Scheduled Calls' },
];

export default function AdminDashboard() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState('users');
  const [tz, setTz] = useState('IST'); // GMT/IST toggle, persists across tab switches
  const [callTypes, setCallTypes] = useState([]);

  useEffect(() => {
    api.get('/api/admin/call-types').then(({ callTypes }) => setCallTypes(callTypes));
  }, []);

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      <header className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Mentorque Admin</h1>
          <p className="text-sm text-gray-500">Manage users, mentors, and scheduling.</p>
        </div>
        <div className="flex items-center gap-4">
          <TimezoneToggle value={tz} onChange={setTz} />
          <button onClick={logout} className="text-sm text-gray-500 hover:text-gray-800">
            Sign out ({user.name})
          </button>
        </div>
      </header>

      <nav className="flex gap-1 mb-6 border-b border-gray-200">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={[
              'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition',
              tab === t.key ? 'border-brand-600 text-brand-700' : 'border-transparent text-gray-500 hover:text-gray-800',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'users' && <UsersTab callTypes={callTypes} tz={tz} />}
      {tab === 'mentors' && <MentorsTab />}
      {tab === 'bookings' && <BookingsTab tz={tz} />}
    </div>
  );
}
