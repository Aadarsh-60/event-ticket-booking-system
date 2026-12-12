import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { DashboardPage } from '../src/pages/DashboardPage';
import * as api from '../src/api/client';
import type { EventItem } from '../src/types';

vi.mock('../src/api/client', async () => {
  const actual = await vi.importActual<typeof import('../src/api/client')>('../src/api/client');
  return {
    ...actual,
    fetchEvents: vi.fn(),
    searchEvents: vi.fn(),
    bookTickets: vi.fn(),
  };
});

describe('DashboardPage & Booking Flow', () => {
  const eventsFixture: EventItem[] = [
    {
      id: 'evt-1',
      eventCode: 'CON-1',
      name: 'Rock Night',
      venue: 'Arena',
      category: 'concert',
      dateTime: '2028-07-10T19:00:00.000Z',
      ticketPrice: 60,
      seatsAvailable: 10,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchEvents).mockResolvedValue(eventsFixture);
    vi.mocked(api.searchEvents).mockResolvedValue(eventsFixture);
    vi.mocked(api.bookTickets).mockResolvedValue({
      booking: {
        id: 'b1',
        userId: 'u1',
        eventId: 'evt-1',
        tickets: 2,
        totalPrice: 120,
        status: 'confirmed',
        bookedAt: new Date().toISOString(),
        cancelledAt: null,
      },
      seatsAvailable: 8,
    });
  });

  it('loads upcoming events, filters via search, and completes a ticket booking', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Rock Night')).toBeInTheDocument();
    });

    // Search filter
    await user.type(screen.getByPlaceholderText(/search by event name/i), 'Rock');
    await user.click(screen.getByRole('button', { name: /apply filters/i }));
    expect(api.searchEvents).toHaveBeenCalledWith(expect.objectContaining({ name: 'Rock' }));

    // Open booking modal and confirm 2 tickets
    await user.click(screen.getByRole('button', { name: /book tickets/i }));
    const qtyInput = screen.getByLabelText(/number of tickets/i);
    await user.clear(qtyInput);
    await user.type(qtyInput, '2');
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));

    await waitFor(() => {
      expect(api.bookTickets).toHaveBeenCalledWith('evt-1', 2);
      expect(screen.getByText(/8 seats left/i)).toBeInTheDocument();
    });
  });
});
