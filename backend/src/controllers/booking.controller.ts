import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../domain/errors';
import type { BookingService } from '../services/booking.service';

export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  public book = (req: Request, res: Response, next: NextFunction): void => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const eventId = String(req.params.id);
      const { tickets } = req.body as { tickets: number };
      const result = this.bookingService.bookTickets(req.user.sub, eventId, tickets);

      res.status(201).json({
        booking: result.booking,
        seatsAvailable: result.updatedEvent.seatsAvailable,
      });
    } catch (error) {
      next(error);
    }
  };

  public addSeats = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const eventId = String(req.params.id);
      const { seats } = req.body as { seats: number };
      const event = this.bookingService.addSeats(eventId, seats);
      res.status(200).json({ event });
    } catch (error) {
      next(error);
    }
  };

  public listMine = (req: Request, res: Response, next: NextFunction): void => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const bookings = this.bookingService.getUserBookings(req.user.sub);
      res.status(200).json({ bookings });
    } catch (error) {
      next(error);
    }
  };

  public cancel = (req: Request, res: Response, next: NextFunction): void => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const bookingId = String(req.params.id);
      const result = this.bookingService.cancelBooking(bookingId, req.user.sub);
      res.status(200).json({
        booking: result.booking,
        seatsAvailable: result.updatedEvent.seatsAvailable,
      });
    } catch (error) {
      next(error);
    }
  };
}
