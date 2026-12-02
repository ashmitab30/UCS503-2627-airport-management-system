import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { apiFetch } from '../../api/client.js';
import {
  validateChatMessage,
  getChatSessionStatusMeta,
  appendMessageDeduped,
} from '../../utils/chatHelpers.js';
import ChatHeader from './ChatHeader.jsx';
import ChatMessageList from './ChatMessageList.jsx';
import ChatComposer from './ChatComposer.jsx';

export default function FloatingChat() {
  const { token, user } = useAuth();
  const { socket, status } = useSocket();

  const [isOpen, setIsOpen] = useState(false);
  const [session, setSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [inputError, setInputError] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [sendError, setSendError] = useState(null);
  const [failedText, setFailedText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const messagesEndRef = useRef(null);

  // Auto-scroll to bottom of messages
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen]);

  // Load current session when chat panel is opened
  const loadChatSession = async () => {
    if (!token) return;
    setLoadingHistory(true);
    setLoadError(false);
    try {
      const data = await apiFetch('/chat/sessions/mine', { token });
      if (data.session) {
        setSession(data.session);
        setMessages(data.messages || []);
      } else {
        // If no session exists, create a new active one
        const initData = await apiFetch('/chat/sessions', {
          method: 'POST',
          token,
        });
        setSession(initData.session);
        setMessages([
          {
            id: 'welcome',
            sender: 'bot',
            text: 'Hello! I am Meridian Virtual Assistant. How can I help you today? Ask about your flights, baggage, check-in, parking, or airport facilities.',
            intent: 'greeting',
            timestamp: new Date().toISOString(),
          },
        ]);
      }
    } catch {
      setLoadError(true);
    } finally {
      setLoadingHistory(false);
    }
  };

  // Reload current session when chat panel is opened or socket status transitions
  useEffect(() => {
    if (isOpen && token) {
      loadChatSession();
    }
  }, [isOpen, token, status]);

  // Also listen directly for socket connect/reconnect to reload messages
  useEffect(() => {
    if (!socket) return;
    const handleReconnect = () => {
      if (isOpen && token) {
        loadChatSession();
      }
    };
    socket.on('connect', handleReconnect);
    return () => {
      socket.off('connect', handleReconnect);
    };
  }, [socket, isOpen, token]);

  // Real-time socket listeners
  useEffect(() => {
    if (!socket || !user) return;

    function handleAgentMessage(payload) {
      if (String(payload.sessionId) === String(session?.id) || !session) {
        setMessages((prev) => appendMessageDeduped(prev, payload.message));
      }
    }

    function handleSessionClaimed(payload) {
      if (payload.session && (String(payload.session.id) === String(session?.id) || !session)) {
        setSession(payload.session);
      }
    }

    function handleSessionClosed(payload) {
      if (payload.session && (String(payload.session.id) === String(session?.id) || !session)) {
        setSession(payload.session);
      }
    }

    socket.on('chat:message', handleAgentMessage);
    socket.on('chat:claimed', handleSessionClaimed);
    socket.on('chat:closed', handleSessionClosed);

    return () => {
      socket.off('chat:message', handleAgentMessage);
      socket.off('chat:claimed', handleSessionClaimed);
      socket.off('chat:closed', handleSessionClosed);
    };
  }, [socket, user, session?.id]);

  // Send message handler
  const handleSendMessage = async (textToSend) => {
    const messageText = typeof textToSend === 'string' ? textToSend : inputText;
    const validation = validateChatMessage(messageText);

    if (!validation.isValid) {
      setInputError(validation.error);
      return;
    }

    setInputError(null);
    setSendError(null);
    setFailedText('');
    if (typeof textToSend !== 'string') {
      setInputText('');
    }
    setSubmitting(true);

    try {
      // Ensure we have an open session
      let activeSession = session;
      if (!activeSession || activeSession.status === 'closed') {
        const initData = await apiFetch('/chat/sessions', { method: 'POST', token });
        activeSession = initData.session;
        setSession(activeSession);
      }

      const res = await apiFetch(`/chat/sessions/${activeSession.id}/messages`, {
        method: 'POST',
        token,
        body: { text: validation.trimmedText },
      });

      // Append user message and bot reply using deduplication helper
      setMessages((prev) => {
        let next = appendMessageDeduped(prev, res.userMessage);
        if (res.botMessage) {
          next = appendMessageDeduped(next, res.botMessage);
        }
        return next;
      });

      if (res.session) {
        setSession(res.session);
      }
    } catch {
      setFailedText(validation.trimmedText);
      setSendError('Could not send your message. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Close session action
  const handleCloseSession = async () => {
    if (!session || session.status === 'closed') return;
    try {
      const res = await apiFetch(`/chat/sessions/${session.id}/close`, {
        method: 'POST',
        token,
      });
      if (res.session) {
        setSession(res.session);
        setMessages((prev) => [
          ...prev,
          {
            id: `close-${Date.now()}`,
            sender: 'bot',
            text: 'This chat session has been closed. Click "Start New Chat" anytime you need help!',
            intent: 'session_closed',
            timestamp: new Date().toISOString(),
          },
        ]);
      }
    } catch {
      setSendError('Could not close this session. Please try again.');
    }
  };

  // Start new session
  const handleStartNewSession = async () => {
    setSendError(null);
    setLoadError(false);
    try {
      const initData = await apiFetch('/chat/sessions', { method: 'POST', token });
      setSession(initData.session);
      setMessages([
        {
          id: `welcome-${Date.now()}`,
          sender: 'bot',
          text: 'Hello! I am Meridian Virtual Assistant. How can I help you today?',
          intent: 'greeting',
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch {
      setLoadError(true);
    }
  };

  // Status metadata
  const statusMeta = getChatSessionStatusMeta(session?.status || 'active');

  // If user is not logged in, do not render chat
  if (!user) return null;

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 flex flex-col items-end gap-3 font-body">
      {/* Floating Chat Panel */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Meridian Assistant Chat"
          className="w-[calc(100vw-2rem)] sm:w-[380px] max-w-[380px] h-[560px] max-h-[calc(100vh-6.5rem)] bg-surface-lowest rounded-card shadow-2xl border border-surface-variant/40 flex flex-col overflow-hidden transition-all duration-300 origin-bottom-right"
        >
          <ChatHeader
            session={session}
            statusLabel={statusMeta.label}
            onCloseSession={handleCloseSession}
            onMinimize={() => setIsOpen(false)}
          />

          <ChatMessageList
            messages={messages}
            loadingHistory={loadingHistory}
            loadError={loadError}
            onRetryLoad={loadChatSession}
            messagesEndRef={messagesEndRef}
          />

          <ChatComposer
            sessionStatus={session?.status || 'active'}
            inputText={inputText}
            onInputChange={(val) => {
              setInputText(val);
              if (inputError) setInputError(null);
            }}
            inputError={inputError}
            sendError={sendError}
            failedText={failedText}
            submitting={submitting}
            onSendMessage={handleSendMessage}
            onStartNewSession={handleStartNewSession}
          />
        </div>
      )}

      {/* Floating Action Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={isOpen ? 'Close chat' : 'Open Meridian Assistant'}
        className="relative w-14 h-14 rounded-full bg-primary hover:bg-primary-container focus:bg-primary-container focus:outline-none text-white flex items-center justify-center shadow-xl hover:shadow-2xl transition-all duration-200 border-0 cursor-pointer"
      >
        <span className="material-symbols-outlined text-[26px] text-white">
          {isOpen ? 'close' : 'support_agent'}
        </span>
      </button>
    </div>
  );
}
