// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../api/client.js', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: { id: 1, name: 'Admin', role: 'admin', email: 'admin@example.com' },
    token: 'mock-admin-token',
  }),
}));

import { apiFetch } from '../../api/client.js';
import AdminGates from './AdminGates.jsx';

describe('AdminGates Terminal field and column', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiFetch.mockImplementation((path) => {
      if (path === '/airports') {
        return Promise.resolve({ airports: [{ id: 1, code: 'DEL', name: 'Delhi', city: 'Delhi' }] });
      }
      if (path === '/aircraft-types') {
        return Promise.resolve({ aircraft_types: [] });
      }
      if (path === '/gates') {
        return Promise.resolve({
          gates: [
            { id: 10, airport_id: 1, code: 'A1', size_class: 'medium', status: 'available', terminal: 'T3' },
            { id: 11, airport_id: 1, code: 'B2', size_class: 'large', status: 'available', terminal: null },
          ],
        });
      }
      return Promise.resolve({});
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('displays Terminal column with gate terminal or "Unassigned" when empty', async () => {
    render(
      <MemoryRouter>
        <AdminGates />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('A1')).toBeDefined();
    });

    expect(screen.getByRole('columnheader', { name: 'Terminal' })).toBeDefined();
    expect(screen.getByText('T3')).toBeDefined();
    expect(screen.getByText('Unassigned')).toBeDefined();
  });

  it('sends optional terminal when creating a gate and omits it when left blank', async () => {
    apiFetch.mockImplementation((path, opts) => {
      if (path === '/airports') {
        return Promise.resolve({ airports: [{ id: 1, code: 'DEL', name: 'Delhi', city: 'Delhi' }] });
      }
      if (path === '/aircraft-types') {
        return Promise.resolve({ aircraft_types: [] });
      }
      if (path === '/gates' && (!opts || opts.method !== 'POST')) {
        return Promise.resolve({ gates: [] });
      }
      if (path === '/gates' && opts?.method === 'POST') {
        return Promise.resolve({
          gate: { id: 12, airport_id: 1, code: opts.body.code, size_class: 'medium', status: 'available', terminal: opts.body.terminal ?? null },
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <AdminGates />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'DEL' })).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText('Airport'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'C1' } });
    fireEvent.change(screen.getByLabelText('Terminal'), { target: { value: '  T2  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add gate' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/gates', {
        method: 'POST',
        token: 'mock-admin-token',
        body: { airport_id: 1, code: 'C1', size_class: 'medium', terminal: 'T2' },
      });
    });

    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'C2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add gate' }));

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/gates', {
        method: 'POST',
        token: 'mock-admin-token',
        body: { airport_id: 1, code: 'C2', size_class: 'medium', terminal: undefined },
      });
    });
  });

  it('passes admin token to GET /gates on load and refreshes gates list after creating a gate', async () => {
    const gatesStore = [];
    apiFetch.mockImplementation((path, opts) => {
      if (path === '/airports') {
        return Promise.resolve({ airports: [{ id: 1, code: 'DEL', name: 'Delhi', city: 'Delhi' }] });
      }
      if (path === '/aircraft-types') {
        return Promise.resolve({ aircraft_types: [] });
      }
      if (path === '/gates' && opts?.method === 'POST') {
        const created = {
          id: 99,
          airport_id: opts.body.airport_id,
          code: opts.body.code,
          size_class: opts.body.size_class,
          status: 'available',
          terminal: opts.body.terminal ?? null,
        };
        gatesStore.push(created);
        return Promise.resolve({ gate: created });
      }
      if (path === '/gates') {
        if (!opts?.token) {
          const err = new Error('Authentication required');
          err.status = 401;
          return Promise.reject(err);
        }
        return Promise.resolve({ gates: [...gatesStore] });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <AdminGates />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith('/gates', { token: 'mock-admin-token' });
    });

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'DEL' })).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText('Airport'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'Z9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add gate' }));

    await waitFor(() => {
      expect(screen.getByText('Z9')).toBeDefined();
    });
  });
});
