import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../domain/errors';
import type { BookingService } from '../services/booking.service';

export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  public book = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const eventId = String(req.params.id);
      const { tickets } = req.body as { tickets: number };
      const idempotencyKey = req.header('idempotency-key');
      const result = await this.bookingService.bookTickets(
        req.user.sub,
        eventId,
        tickets,
        idempotencyKey
      );

      res.status(result.replayed ? 200 : 201).json({
        booking: result.booking,
        seatsAvailable: result.updatedEvent.seatsAvailable,
      });
    } catch (error) {
      next(error);
    }
  };

  public addSeats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const eventId = String(req.params.id);
      const { seats } = req.body as { seats: number };
      const event = await this.bookingService.addSeats(eventId, seats);
      res.status(200).json({ event });
    } catch (error) {
      next(error);
    }
  };

  public listMine = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const query = (res.locals.validatedQuery ?? {}) as { page?: number; limit?: number };
      const result = await this.bookingService.getUserBookingsPaginated(req.user.sub, query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public cancel = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError();
      }
      const bookingId = String(req.params.id);
      const result = await this.bookingService.cancelBooking(bookingId, req.user.sub);
      res.status(200).json({
        booking: result.booking,
        seatsAvailable: result.updatedEvent.seatsAvailable,
      });
    } catch (error) {
      next(error);
    }
  };
}
