// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

vi.mock('../../api/client.js', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: { id: 1, name: 'Passenger', role: 'passenger', email: 'pass@example.com' },
    token: 'mock-token',
  }),
}));

vi.mock('../../context/SocketContext.jsx', () => ({
  useSocket: () => ({ socket: null, status: 'connected' }),
}));

import { apiFetch } from '../../api/client.js';
import FloatingChat from './FloatingChat.jsx';

const ACTIVE_SESSION = { id: 42, status: 'active' };
const INITIAL_MESSAGES = [
  {
    id: 1,
    sender: 'bot',
    text: 'Hello! I am Meridian Virtual Assistant. How can I help you today?',
    intent: 'greeting',
    timestamp: '2026-12-02T10:00:00Z',
  },
];

function mockSessionLoad(session = ACTIVE_SESSION, messages = INITIAL_MESSAGES) {
  apiFetch.mockImplementation((path, opts = {}) => {
    if (path === '/chat/sessions/mine') {
      return Promise.resolve({ session, messages });
    }
    if (path === '/chat/sessions' && opts.method === 'POST') {
      return Promise.resolve({ session });
    }
    return Promise.resolve({});
  });
}

describe('FloatingChat component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('opens and closes the chat panel using the round button and header close button', async () => {
    mockSessionLoad();
    render(<FloatingChat />);

    expect(screen.queryByRole('dialog', { name: 'Meridian Assistant Chat' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open Meridian Assistant' }));

    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Meridian Assistant Chat' })).toBeTruthy();
    });
    expect(screen.getByText('Meridian Assistant')).toBeTruthy();
    expect(screen.getByText('Live airport assistant')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Minimize chat' }));
    expect(screen.queryByRole('dialog', { name: 'Meridian Assistant Chat' })).toBeNull();

    // Also toggles closed from the FAB
    fireEvent.click(screen.getByRole('button', { name: 'Open Meridian Assistant' }));
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Meridian Assistant Chat' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close chat' }));
    expect(screen.queryByRole('dialog', { name: 'Meridian Assistant Chat' })).toBeNull();
  });

  it('sends a message from the composer and renders passenger and bot bubbles', async () => {
    apiFetch.mockImplementation((path, opts = {}) => {
      if (path === '/chat/sessions/mine') {
        return Promise.resolve({ session: ACTIVE_SESSION, messages: INITIAL_MESSAGES });
      }
      if (path === '/chat/sessions/42/messages' && opts.method === 'POST') {
        return Promise.resolve({
          session: ACTIVE_SESSION,
          userMessage: {
            id: 2,
            sender: 'user',
            text: opts.body.text,
            timestamp: '2026-12-02T10:01:00Z',
          },
          botMessage: {
            id: 3,
            sender: 'bot',
            text: 'Flight AI-101 is on time at Gate A4.',
            timestamp: '2026-12-02T10:01:01Z',
          },
        });
      }
      return Promise.resolve({});
    });

    render(<FloatingChat />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Meridian Assistant' }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Ask a question or flight #...')).toBeTruthy();
    });

    const input = screen.getByPlaceholderText('Ask a question or flight #...');
    fireEvent.change(input, { target: { value: 'Status of AI-101' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() => {
      expect(screen.getByText('Status of AI-101')).toBeTruthy();
      expect(screen.getByText('Flight AI-101 is on time at Gate A4.')).toBeTruthy();
    });

    expect(apiFetch).toHaveBeenCalledWith(
      '/chat/sessions/42/messages',
      expect.objectContaining({
        method: 'POST',
        body: { text: 'Status of AI-101' },
      })
    );
  });

  it('sends the corresponding query when a suggested chip is clicked', async () => {
    apiFetch.mockImplementation((path, opts = {}) => {
      if (path === '/chat/sessions/mine') {
        return Promise.resolve({ session: ACTIVE_SESSION, messages: INITIAL_MESSAGES });
      }
      if (path === '/chat/sessions/42/messages' && opts.method === 'POST') {
        return Promise.resolve({
          session: ACTIVE_SESSION,
          userMessage: {
            id: 4,
            sender: 'user',
            text: opts.body.text,
            timestamp: '2026-12-02T10:02:00Z',
          },
          botMessage: {
            id: 5,
            sender: 'bot',
            text: 'Parking starts at INR 120/hour.',
            timestamp: '2026-12-02T10:02:01Z',
          },
        });
      }
      return Promise.resolve({});
    });

    render(<FloatingChat />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Meridian Assistant' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Parking/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Parking/i }));

    await waitFor(() => {
      expect(screen.getByText('What are the parking rates?')).toBeTruthy();
      expect(screen.getByText('Parking starts at INR 120/hour.')).toBeTruthy();
    });
  });

  it('triggers human handoff via "Talk to a person" and shows assigned banner', async () => {
    apiFetch.mockImplementation((path, opts = {}) => {
      if (path === '/chat/sessions/mine') {
        return Promise.resolve({ session: ACTIVE_SESSION, messages: INITIAL_MESSAGES });
      }
      if (path === '/chat/sessions/42/messages' && opts.method === 'POST') {
        return Promise.resolve({
          session: { id: 42, status: 'assigned' },
          userMessage: {
            id: 6,
            sender: 'user',
            text: opts.body.text,
            timestamp: '2026-12-02T10:03:00Z',
          },
        });
      }
      return Promise.resolve({});
    });

    render(<FloatingChat />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Meridian Assistant' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Talk to a person/i })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Talk to a person/i }));

    await waitFor(() => {
      expect(screen.getByText('Support Agent is in the chat.')).toBeTruthy();
    });

    expect(apiFetch).toHaveBeenCalledWith(
      '/chat/sessions/42/messages',
      expect.objectContaining({
        method: 'POST',
        body: { text: 'I would like to speak to a customer support agent.' },
      })
    );
  });

  it('shows friendly load and send error states with Retry and no raw errors', async () => {
    let shouldFailLoad = true;
    let shouldFailSend = true;

    apiFetch.mockImplementation((path, opts = {}) => {
      if (path === '/chat/sessions/mine') {
        if (shouldFailLoad) {
          return Promise.reject(new Error('ECONNREFUSED 127.0.0.1:5000'));
        }
        return Promise.resolve({ session: ACTIVE_SESSION, messages: INITIAL_MESSAGES });
      }
      if (path === '/chat/sessions/42/messages' && opts.method === 'POST') {
        if (shouldFailSend) {
          return Promise.reject(new Error('SQLITE_BUSY: database locked'));
        }
        return Promise.resolve({
          session: ACTIVE_SESSION,
          userMessage: {
            id: 7,
            sender: 'user',
            text: opts.body.text,
            timestamp: '2026-12-02T10:04:00Z',
          },
        });
      }
      return Promise.resolve({});
    });

    render(<FloatingChat />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Meridian Assistant' }));

    await waitFor(() => {
      expect(screen.getByText('Unable to load chat')).toBeTruthy();
    });
    expect(screen.queryByText(/ECONNREFUSED/i)).toBeNull();

    // Retry load
    shouldFailLoad = false;
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Ask a question or flight #...')).toBeTruthy();
    });

    // Trigger send failure
    const input = screen.getByPlaceholderText('Ask a question or flight #...');
    fireEvent.change(input, { target: { value: 'Where is gate 4?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() => {
      expect(screen.getByText('Could not send your message. Please try again.')).toBeTruthy();
    });
    expect(screen.queryByText(/SQLITE_BUSY/i)).toBeNull();

    // Retry send
    shouldFailSend = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByText('Where is gate 4?')).toBeTruthy();
    });
  });

  it('does not render removed Stitch placeholder strings', async () => {
    mockSessionLoad();
    render(<FloatingChat />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Meridian Assistant' }));

    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: 'Meridian Assistant Chat' })).toBeTruthy();
    });

    const text = document.body.textContent || '';
    const removedStrings = [
      'Preview View',
      'AI Telemetry',
      'Aarav',
      'MO-742',
      'Carousel 4',
      'Apple Wallet',
      'In-Flight Wi-Fi',
      '24/7',
    ];
    for (const s of removedStrings) {
      expect(text).not.toContain(s);
    }
  });

  it('renders the closed floating button as a solid primary circle with white icon', () => {
    mockSessionLoad();
    render(<FloatingChat />);
    const fab = screen.getByRole('button', { name: 'Open Meridian Assistant' });
    expect(fab.className).toContain('bg-primary');
    expect(fab.className).toContain('text-white');
    expect(fab.className).not.toContain('bg-gradient-to-tr');
  });

  it('shows no waiting banner in a normal bot conversation, shows Waiting for a support agent after Talk to a person, and shows Support Agent is in the chat when assigned', async () => {
    apiFetch.mockImplementation((path, opts = {}) => {
      if (path === '/chat/sessions/mine') {
        return Promise.resolve({ session: ACTIVE_SESSION, messages: INITIAL_MESSAGES });
      }
      if (path === '/chat/sessions/42/messages' && opts.method === 'POST') {
        return Promise.resolve({
          session: { id: 42, status: 'escalated', assigned_agent_id: null },
          userMessage: {
            id: 10,
            sender: 'user',
            text: opts.body.text,
            timestamp: '2026-12-02T10:05:00Z',
          },
        });
      }
      return Promise.resolve({});
    });

    render(<FloatingChat />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Meridian Assistant' }));

    await waitFor(() => {
      expect(screen.getByText('Meridian Assistant')).toBeTruthy();
    });

    // Normal bot conversation: no waiting banner, no wait-time text, no assigned banner
    expect(screen.queryByText('Waiting for a support agent')).toBeNull();
    expect(screen.queryByText('Support Agent is in the chat.')).toBeNull();
    expect(screen.queryByText(/min wait/i)).toBeNull();

    // Press "Talk to a person" -> escalated & unassigned
    fireEvent.click(screen.getByRole('button', { name: /Talk to a person/i }));

    await waitFor(() => {
      expect(screen.getByText('Waiting for a support agent')).toBeTruthy();
    });
    expect(screen.queryByText('Support Agent is in the chat.')).toBeNull();

    // Re-open with an assigned session -> shows assigned banner, not waiting banner
    cleanup();
    apiFetch.mockImplementation((path) => {
      if (path === '/chat/sessions/mine') {
        return Promise.resolve({
          session: { id: 42, status: 'assigned', assigned_agent_id: 9 },
          messages: INITIAL_MESSAGES,
        });
      }
      return Promise.resolve({});
    });

    render(<FloatingChat />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Meridian Assistant' }));

    await waitFor(() => {
      expect(screen.getByText('Support Agent is in the chat.')).toBeTruthy();
    });
    expect(screen.queryByText('Waiting for a support agent')).toBeNull();
  });
});
