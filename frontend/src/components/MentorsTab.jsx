import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const ALL_TAGS = [
  'Tech', 'Non-tech', 'Big company', 'Public company', 'India', 'Ireland',
  'Senior Developer', 'Good communication',
];

// "Managing mentor metadata (tags + descriptions)" is called out as an
// explicit Admin responsibility in the brief — this is that screen.
export default function MentorsTab() {
  const [mentors, setMentors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);

  function load() {
    setLoading(true);
    api.get('/api/admin/mentors').then(({ mentors }) => {
      setMentors(mentors);
      setLoading(false);
    });
  }

  useEffect(load, []);

  function startEdit(mentor) {
    setEditingId(mentor.id);
    setDraft({ tags: [...mentor.tags], description: mentor.description, domain: mentor.domain || '' });
  }

  function toggleTag(tag) {
    setDraft((d) => ({
      ...d,
      tags: d.tags.includes(tag) ? d.tags.filter((t) => t !== tag) : [...d.tags, tag],
    }));
  }

  async function save(mentorId) {
    setSaving(true);
    try {
      await api.put(`/api/admin/mentors/${mentorId}`, draft);
      setEditingId(null);
      load();
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-gray-400">Loading mentors…</p>;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {mentors.map((m) => {
        const isEditing = editingId === m.id;
        return (
          <div key={m.id} className="bg-white border border-gray-200 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="font-semibold text-gray-900">{m.name}</h3>
                <p className="text-xs text-gray-400">{m.email} · {m.domain}</p>
              </div>
              {!isEditing && (
                <button onClick={() => startEdit(m)} className="text-xs font-medium text-brand-600 hover:text-brand-800">
                  Edit
                </button>
              )}
            </div>

            {!isEditing ? (
              <>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {m.tags.map((t) => (
                    <span key={t} className="text-[11px] bg-gray-100 text-gray-600 rounded-full px-2 py-0.5">{t}</span>
                  ))}
                </div>
                <p className="text-sm text-gray-600 leading-relaxed">{m.description}</p>
              </>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Tags</label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={[
                          'text-[11px] rounded-full px-2.5 py-1 border transition',
                          draft.tags.includes(tag)
                            ? 'bg-brand-600 border-brand-600 text-white'
                            : 'bg-white border-gray-300 text-gray-600 hover:border-brand-400',
                        ].join(' ')}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Domain</label>
                  <input
                    value={draft.domain}
                    onChange={(e) => setDraft((d) => ({ ...d, domain: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Description</label>
                  <textarea
                    value={draft.description}
                    onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                    rows={3}
                    className="w-full rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => save(m.id)}
                    disabled={saving}
                    className="text-sm bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white rounded-lg px-3 py-1.5"
                  >
                    {saving ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    onClick={() => setEditingId(null)}
                    className="text-sm text-gray-500 hover:text-gray-800 rounded-lg px-3 py-1.5"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
