import { formatMessageTime } from '../../utils/chatHelpers.js';

/**
 * Scrollable message feed and friendly load-error state for FloatingChat.
 */
export default function ChatMessageList({
  messages,
  loadingHistory,
  loadError,
  onRetryLoad,
  messagesEndRef,
}) {
  return (
    <div className="flex-1 p-3.5 overflow-y-auto bg-surface flex flex-col gap-3">
      {loadingHistory && (
        <div className="text-center py-6 text-outline text-[12px]">
          Loading conversation...
        </div>
      )}

      {!loadingHistory && loadError && (
        <div
          role="alert"
          className="my-auto flex flex-col items-center text-center gap-3 p-4"
        >
          <div className="w-12 h-12 rounded-full bg-error-container text-error flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px]">cloud_off</span>
          </div>
          <div className="flex flex-col gap-1">
            <h4 className="font-display text-[15px] text-on-surface font-bold m-0">
              Unable to load chat
            </h4>
            <p className="text-[12px] text-on-surface-variant max-w-[240px] m-0">
              We could not load your conversation right now. Please try again.
            </p>
          </div>
          <button
            type="button"
            onClick={onRetryLoad}
            className="px-4 py-2 rounded-full bg-primary hover:bg-primary-container text-on-primary text-[12px] font-semibold shadow-sm transition-colors flex items-center gap-1.5 border-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px]">refresh</span>
            <span>Retry</span>
          </button>
        </div>
      )}

      {!loadError &&
        messages.map((m, idx) => {
          const isUser = m.sender === 'user';
          const isAgent = m.sender === 'agent';
          const isSystem = m.intent === 'session_closed' || m.intent === 'agent_joined';

          if (isSystem) {
            return (
              <div key={m.id || idx} className="flex justify-center my-0.5">
                <span className="text-[11px] font-display font-semibold tracking-[0.03em] text-outline px-2.5 py-0.5 bg-surface-low rounded-full">
                  {m.text}
                </span>
              </div>
            );
          }

          if (isUser) {
            return (
              <div
                key={m.id || idx}
                className="flex items-start justify-end gap-2 ml-auto max-w-[85%]"
              >
                <div className="bg-primary text-on-primary p-3 rounded-2xl rounded-tr-sm shadow-sm flex flex-col gap-1">
                  <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words m-0">
                    {m.text}
                  </p>
                  <span className="text-[10px] text-white/70 text-right">
                    {formatMessageTime(m.timestamp)}
                  </span>
                </div>
                <div className="w-6 h-6 rounded-full bg-surface-highest text-primary flex items-center justify-center text-[12px] shrink-0 mt-0.5">
                  <span className="material-symbols-outlined text-[14px]">person</span>
                </div>
              </div>
            );
          }

          return (
            <div key={m.id || idx} className="flex items-start gap-2 max-w-[88%]">
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-[12px] shrink-0 mt-0.5 ${
                  isAgent
                    ? 'bg-secondary text-on-secondary'
                    : 'bg-primary-container text-on-primary-container'
                }`}
              >
                <span className="material-symbols-outlined text-[14px]">
                  {isAgent ? 'support_agent' : 'smart_toy'}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                {isAgent && (
                  <span className="text-[10.5px] font-bold text-secondary pl-1">
                    Airport Support Agent
                  </span>
                )}
                <div
                  className={`p-3 rounded-2xl rounded-tl-sm shadow-sm flex flex-col gap-1 border ${
                    isAgent
                      ? 'bg-secondary-fixed/40 text-on-surface border-secondary-fixed'
                      : 'bg-surface-lowest text-on-surface border-surface-container'
                  }`}
                >
                  {/* Render plain text only - never HTML */}
                  <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words m-0">
                    {m.text}
                  </p>
                  <span className="text-[10px] text-outline text-right">
                    {formatMessageTime(m.timestamp)}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      <div ref={messagesEndRef} />
    </div>
  );
}
