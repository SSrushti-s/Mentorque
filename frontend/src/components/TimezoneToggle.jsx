export default function TimezoneToggle({ value, onChange }) {
  return (
    <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs">
      {['IST', 'GMT'].map((tz) => (
        <button
          key={tz}
          onClick={() => onChange(tz)}
          className={[
            'px-2.5 py-1 rounded-md font-medium transition',
            value === tz ? 'bg-brand-600 text-white' : 'text-gray-500 hover:text-gray-800',
          ].join(' ')}
        >
          {tz}
        </button>
      ))}
    </div>
  );
}
