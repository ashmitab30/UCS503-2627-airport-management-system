export default function EmptyState({
  icon = 'search_off',
  title,
  description,
  actionLabel,
  onAction,
}) {
  return (
    <div className="text-center py-16 px-6 bg-surface-lowest rounded-2xl border border-dashed border-outline-variant shadow-card">
      <div className="w-12 h-12 rounded-full bg-surface-container mx-auto mb-3 flex items-center justify-center text-on-surface-variant">
        <span className="material-symbols-outlined text-[26px]">{icon}</span>
      </div>
      <h3 className="font-display text-lg font-bold text-on-surface mb-1.5">{title}</h3>
      {description && (
        <p className="text-sm text-on-surface-variant max-w-md mx-auto mb-5">{description}</p>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-semibold border-0 cursor-pointer hover:bg-primary-container transition-colors shadow-xs"
        >
          <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}
