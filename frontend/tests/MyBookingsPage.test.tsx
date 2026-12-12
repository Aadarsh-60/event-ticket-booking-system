import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { MyBookingsPage } from '../src/pages/MyBookingsPage';
import * as api from '../src/api/client';
import type { BookingItem } from '../src/types';

vi.mock('../src/api/client', async () => {
  const actual = await vi.importActual<typeof import('../src/api/client')>('../src/api/client');
  return {
    ...actual,
    fetchMyBookings: vi.fn(),
    cancelBooking: vi.fn(),
  };
});

describe('MyBookingsPage', () => {
  const bookingsFixture: BookingItem[] = [
    {
      id: 'b-upcoming',
      userId: 'u1',
      eventId: 'e1',
      tickets: 2,
      totalPrice: 178,
      status: 'confirmed',
      bookedAt: '2026-12-12T10:00:00.000Z',
      cancelledAt: null,
      event: {
        id: 'e1',
        eventCode: 'CON-1',
        name: 'Future Concert',
        venue: 'Grand Hall',
        category: 'concert',
        dateTime: '2028-05-01T19:00:00.000Z',
        ticketPrice: 89,
      },
    },
    {
      id: 'b-cancelled',
      userId: 'u1',
      eventId: 'e2',
      tickets: 1,
      totalPrice: 50,
      status: 'cancelled',
      bookedAt: '2026-12-10T10:00:00.000Z',
      cancelledAt: '2026-12-11T10:00:00.000Z',
      event: {
        id: 'e2',
        eventCode: 'SPT-1',
        name: 'Cancelled Match',
        venue: 'Arena',
        category: 'sports',
        dateTime: '2028-06-01T19:00:00.000Z',
        ticketPrice: 50,
      },
    },
    {
      id: 'b-past',
      userId: 'u1',
      eventId: 'e3',
      tickets: 3,
      totalPrice: 120,
      status: 'confirmed',
      bookedAt: '2020-01-01T10:00:00.000Z',
      cancelledAt: null,
      event: {
        id: 'e3',
        eventCode: 'OLD-1',
        name: 'Past Theatre',
        venue: 'Old Stage',
        category: 'theatre',
        dateTime: '2020-02-01T19:00:00.000Z',
        ticketPrice: 40,
      },
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchMyBookings).mockResolvedValue(bookingsFixture);
    vi.mocked(api.cancelBooking).mockResolvedValue({
      booking: { ...bookingsFixture[0], status: 'cancelled', cancelledAt: new Date().toISOString() },
      seatsAvailable: 100,
    });
  });

  it('shows Cancel button only for confirmed upcoming bookings and cancels on click', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Future Concert')).toBeInTheDocument();
    });

    expect(screen.getByText('Cancelled Match')).toBeInTheDocument();
    expect(screen.getByText('Past Theatre')).toBeInTheDocument();

    // Only one booking (Future Concert) is cancellable
    const cancelButtons = screen.getAllByRole('button', { name: /cancel booking/i });
    expect(cancelButtons).toHaveLength(1);

    await user.click(cancelButtons[0]);
    expect(api.cancelBooking).toHaveBeenCalledWith('b-upcoming');
  });
});
