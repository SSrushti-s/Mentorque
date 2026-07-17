import { Fragment, useMemo } from 'react';

// A 7-day x hourly-slot grid, Cal.com-style. `value` is the array of
// { start_at, end_at } ISO slots currently saved; `onChange` receives the
// updated full array whenever a cell is toggled. Kept as one shared
// component because Users and Mentors mark availability in an identical
// way per the brief.
const HOURS = Array.from({ length: 10 }, (_, i) => 9 + i); // 9am - 6pm local-to-browser hours, simple by design

function startOfTomorrow() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  return d;
}

function slotKey(date, hour) {
  const d = new Date(date);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

export default function AvailabilityGrid({ value, onChange, readOnly = false }) {
  const days = useMemo(() => {
    const base = startOfTomorrow();
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, []);

  const selectedKeys = useMemo(() => {
    const set = new Set();
    for (const slot of value || []) {
      set.add(new Date(slot.start_at).toISOString());
    }
    return set;
  }, [value]);

  function toggle(day, hour) {
    if (readOnly) return;
    const startIso = slotKey(day, hour);
    const startDate = new Date(startIso);
    const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);

    const exists = selectedKeys.has(startIso);
    let next;
    if (exists) {
      next = (value || []).filter((s) => new Date(s.start_at).toISOString() !== startIso);
    } else {
      next = [...(value || []), { start_at: startDate.toISOString(), end_at: endDate.toISOString() }];
    }
    onChange(next);
  }

  return (
    <div className="overflow-x-auto">
      <div className="grid grid-cols-8 gap-1 min-w-[720px]">
        <div />
        {days.map((d) => (
          <div key={d.toISOString()} className="text-center text-xs font-medium text-gray-500 pb-1">
            {d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}
          </div>
        ))}

        {HOURS.map((hour) => (
          <Fragment key={hour}>
            <div className="text-xs text-gray-400 pr-2 text-right py-1.5">
              {hour % 12 === 0 ? 12 : hour % 12}{hour < 12 ? 'am' : 'pm'}
            </div>
            {days.map((day) => {
              const iso = slotKey(day, hour);
              const active = selectedKeys.has(iso);
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={readOnly}
                  onClick={() => toggle(day, hour)}
                  className={[
                    'h-7 rounded-md border text-[10px] transition',
                    active
                      ? 'bg-brand-500 border-brand-600 text-white'
                      : 'bg-white border-gray-200 hover:border-brand-300',
                    readOnly ? 'cursor-default' : 'cursor-pointer',
                  ].join(' ')}
                  aria-label={active ? 'Available' : 'Not available'}
                />
              );
            })}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
