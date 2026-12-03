import { useState } from 'react';

export default function FlightGroupSection({ title, count, defaultOpen = true, children }) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  if (count === 0) return null;

  return (
    <section className="mb-6">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="w-full flex items-center justify-between py-2.5 px-1 mb-3 border-b border-slate-200 text-left bg-transparent cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <h2 className="text-base font-extrabold text-slate-900 font-display m-0">
            {title}
          </h2>
          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
            {count}
          </span>
        </div>
        <span className="material-symbols-outlined text-slate-500 text-[20px]">
          {isOpen ? 'expand_less' : 'expand_more'}
        </span>
      </button>

      {isOpen && <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">{children}</div>}
    </section>
  );
}
