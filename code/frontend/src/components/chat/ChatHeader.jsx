function getStatusDotClass(sessionStatus) {
  if (sessionStatus === 'escalated') return 'bg-amber-400';
  if (sessionStatus === 'assigned') return 'bg-sky-300';
  if (sessionStatus === 'closed') return 'bg-slate-400';
  return 'bg-emerald-400 animate-pulse';
}

/**
 * Header and status banners for the passenger floating chat panel.
 */
export default function ChatHeader({
  session,
  statusLabel,
  onCloseSession,
  onMinimize,
}) {
  return (
    <>
      <div className="bg-primary text-on-primary p-4 shrink-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative w-8 h-8 rounded-full bg-surface-lowest/15 backdrop-blur-md flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px] text-white">
              support_agent
            </span>
            <span
              className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-primary ${getStatusDotClass(
                session?.status
              )}`}
            />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-[16px] leading-tight text-white font-bold m-0 truncate">
              Meridian Assistant
            </h3>
            <p className="text-[11px] text-surface-high leading-tight m-0 truncate">
              {statusLabel}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {session && session.status !== 'closed' && (
            <button
              type="button"
              onClick={onCloseSession}
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/25 text-white text-[11px] font-semibold transition-colors border-0 cursor-pointer"
              title="Close this chat session"
            >
              End Chat
            </button>
          )}
          <button
            type="button"
            onClick={onMinimize}
            aria-label="Minimize chat"
            title="Minimize chat"
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/25 flex items-center justify-center transition-colors text-white border-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      </div>

      {session?.status === 'escalated' && !session?.assigned_agent_id && (
        <div className="px-3.5 py-2 bg-warn-bg text-warn-text border-b border-warn/20 text-[12px] font-semibold flex items-center gap-1.5 shrink-0">
          <span className="material-symbols-outlined text-[16px]">support_agent</span>
          <span>Waiting for a support agent</span>
        </div>
      )}

      {session?.status === 'assigned' && (
        <div className="px-3.5 py-2 bg-secondary-fixed/50 text-secondary border-b border-secondary-fixed text-[12px] font-semibold flex items-center gap-1.5 shrink-0">
          <span className="material-symbols-outlined text-[16px]">badge</span>
          <span>Support Agent is in the chat.</span>
        </div>
      )}
    </>
  );
}
