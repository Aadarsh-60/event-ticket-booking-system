import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EventCard } from '../src/components/EventCard';
import type { EventItem } from '../src/types';

describe('EventCard', () => {
  const baseEvent: EventItem = {
    id: 'evt-1',
    eventCode: 'CON-2027-01',
    name: 'Midnight Symphony Live',
    venue: 'Grand Philharmonic Hall',
    category: 'concert',
    dateTime: '2028-06-20T19:00:00.000Z',
    ticketPrice: 89,
    seatsAvailable: 42,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  it('renders event metadata and enables Book button for upcoming available events', async () => {
    const user = userEvent.setup();
    const onBook = vi.fn();

    render(<EventCard event={baseEvent} onBook={onBook} />);

    expect(screen.getByText('Midnight Symphony Live')).toBeInTheDocument();
    expect(screen.getByText('CON-2027-01')).toBeInTheDocument();
    expect(screen.getByText('Grand Philharmonic Hall')).toBeInTheDocument();
    expect(screen.getByText(/42 seats left/i)).toBeInTheDocument();

    const bookBtn = screen.getByRole('button', { name: /book/i });
    expect(bookBtn).toBeEnabled();

    await user.click(bookBtn);
    expect(onBook).toHaveBeenCalledWith(baseEvent);
  });

  it('disables Book button when event is sold out', () => {
    render(
      <EventCard event={{ ...baseEvent, seatsAvailable: 0 }} onBook={vi.fn()} />
    );

    const bookBtn = screen.getByRole('button', { name: /sold out/i });
    expect(bookBtn).toBeDisabled();
  });

  it('disables Book button when event has already started', () => {
    render(
      <EventCard
        event={{ ...baseEvent, dateTime: '2020-01-01T10:00:00.000Z' }}
        onBook={vi.fn()}
      />
    );

    const bookBtn = screen.getByRole('button', { name: /already started/i });
    expect(bookBtn).toBeDisabled();
  });
});
