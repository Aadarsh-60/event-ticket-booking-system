import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { AdminEventsPage } from '../src/pages/AdminEventsPage';
import * as api from '../src/api/client';
import type { EventItem } from '../src/types';

vi.mock('../src/api/client', async () => {
  const actual = await vi.importActual<typeof import('../src/api/client')>('../src/api/client');
  return {
    ...actual,
    fetchEvents: vi.fn(),
    createEvent: vi.fn(),
    updateEvent: vi.fn(),
    deleteEvent: vi.fn(),
    addEventSeats: vi.fn(),
  };
});

describe('AdminEventsPage', () => {
  const sampleEvent: EventItem = {
    id: 'evt-admin-1',
    eventCode: 'ADM-01',
    name: 'Tech Expo',
    venue: 'Hall 1',
    category: 'conference',
    dateTime: '2028-09-01T10:00:00.000Z',
    ticketPrice: 120,
    seatsAvailable: 50,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchEvents).mockResolvedValue([sampleEvent]);
    vi.mocked(api.addEventSeats).mockResolvedValue({ ...sampleEvent, seatsAvailable: 100 });
    vi.mocked(api.deleteEvent).mockResolvedValue(undefined);
  });

  it('loads all events for admin and supports adding seats and deleting events', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AdminEventsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Tech Expo')).toBeInTheDocument();
    });

    // Add 50 seats
    await user.click(screen.getByRole('button', { name: /add seats/i }));
    const seatsInput = screen.getByLabelText(/seats to add/i);
    await user.clear(seatsInput);
    await user.type(seatsInput, '50');
    await user.click(screen.getByRole('button', { name: /confirm add seats/i }));

    await waitFor(() => {
      expect(api.addEventSeats).toHaveBeenCalledWith('evt-admin-1', 50);
    });

    // Delete event
    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await user.click(screen.getByRole('button', { name: /confirm delete/i }));
    await waitFor(() => {
      expect(api.deleteEvent).toHaveBeenCalledWith('evt-admin-1');
    });
  });
});
