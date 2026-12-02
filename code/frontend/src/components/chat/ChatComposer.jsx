import { QUICK_REPLY_CHIPS } from '../../utils/chatHelpers.js';

/**
 * Quick-reply chips, human handoff bar, and message composer for FloatingChat.
 */
export default function ChatComposer({
  sessionStatus,
  inputText,
  onInputChange,
  inputError,
  sendError,
  failedText,
  submitting,
  onSendMessage,
  onStartNewSession,
}) {
  return (
    <>
      {sessionStatus !== 'closed' && (
        <div className="px-3 py-2 border-t border-surface-container bg-surface-lowest flex items-center gap-1.5 overflow-x-auto shrink-0">
          {QUICK_REPLY_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => onSendMessage(chip.query)}
              disabled={submitting}
              className="px-2.5 py-1 bg-surface-lowest hover:bg-surface-container text-on-surface text-[12px] font-medium rounded-full shadow-sm border border-surface-variant/40 transition-all flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[14px] text-primary">
                {chip.icon}
              </span>
              <span>{chip.label}</span>
            </button>
          ))}
        </div>
      )}

      {sessionStatus === 'active' && (
        <div className="px-3 py-1.5 bg-surface-lowest shrink-0">
          <div className="bg-surface-high/60 px-3 py-1.5 rounded-full flex items-center justify-between text-on-surface border border-surface-variant/30">
            <span className="text-[11px] font-medium text-on-surface">
              Need human assistance?
            </span>
            <button
              type="button"
              onClick={() =>
                onSendMessage('I would like to speak to a customer support agent.')
              }
              disabled={submitting}
              className="bg-transparent border-0 p-0 text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[14px]">person</span>
              <span>Talk to a person</span>
            </button>
          </div>
        </div>
      )}

      <div className="p-2.5 bg-surface-lowest shadow-sm flex flex-col gap-1.5 border-t border-surface-container shrink-0">
        {sessionStatus === 'closed' ? (
          <div className="text-center py-1">
            <button
              type="button"
              onClick={onStartNewSession}
              className="w-full py-2 px-4 rounded-full bg-primary hover:bg-primary-container text-on-primary text-[13px] font-bold border-0 cursor-pointer shadow-sm transition-colors"
            >
              Start New Chat
            </button>
          </div>
        ) : (
          <>
            {sendError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-error-container text-on-error-container text-[11px] font-medium"
              >
                <span>{sendError}</span>
                {failedText && (
                  <button
                    type="button"
                    onClick={() => onSendMessage(failedText)}
                    disabled={submitting}
                    className="bg-transparent border-0 p-0 text-[11px] font-bold text-on-error-container underline cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onSendMessage();
              }}
            >
              <div
                className={`flex items-center gap-2 bg-surface-low rounded-full px-3 py-1.5 focus-within:ring-2 focus-within:ring-primary/40 transition-all ${
                  inputError ? 'ring-1 ring-error' : ''
                }`}
              >
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => onInputChange(e.target.value)}
                  placeholder="Ask a question or flight #..."
                  maxLength={500}
                  disabled={submitting}
                  className="flex-1 min-w-0 bg-transparent border-0 text-[13px] text-on-surface placeholder:text-outline focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={submitting || !inputText.trim()}
                  aria-label="Send message"
                  title="Send message"
                  className="w-8 h-8 rounded-full bg-primary hover:bg-primary-container disabled:bg-surface-container disabled:text-outline text-on-primary flex items-center justify-center shadow-md transition-colors shrink-0 border-0 cursor-pointer disabled:cursor-default"
                >
                  <span className="material-symbols-outlined text-[16px]">send</span>
                </button>
              </div>

              <div className="flex items-center justify-between px-2 mt-1 text-[10px]">
                <span className={inputError ? 'text-error font-medium' : 'text-outline'}>
                  {inputError || `${inputText.length}/500`}
                </span>
                <span className="text-outline">Live airport assistant</span>
              </div>
            </form>
          </>
        )}
      </div>
    </>
  );
}
