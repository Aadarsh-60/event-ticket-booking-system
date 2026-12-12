import type { NextFunction, Request, Response } from 'express';
import type { EventSearchFilters } from '../repositories/interfaces';
import type { EventService } from '../services/event.service';

export class EventController {
  constructor(private readonly eventService: EventService) {}

  public create = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const event = this.eventService.createEvent(req.body);
      res.status(201).json({ event });
    } catch (error) {
      next(error);
    }
  };

  public listUpcoming = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const includePast =
        req.user?.role === 'admin' && req.query.includePast === 'true';
      const events = this.eventService.getUpcomingEvents(includePast);
      res.status(200).json({ events });
    } catch (error) {
      next(error);
    }
  };

  public search = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const filters = (res.locals.validatedQuery ?? {}) as EventSearchFilters;
      const events = this.eventService.searchEvents(filters);
      res.status(200).json({ events });
    } catch (error) {
      next(error);
    }
  };

  public getById = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const event = this.eventService.getEventById(String(req.params.id));
      res.status(200).json({ event });
    } catch (error) {
      next(error);
    }
  };

  public update = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const event = this.eventService.updateEvent(String(req.params.id), req.body);
      res.status(200).json({ event });
    } catch (error) {
      next(error);
    }
  };

  public remove = (req: Request, res: Response, next: NextFunction): void => {
    try {
      const id = String(req.params.id);
      this.eventService.deleteEvent(id);
      res.status(200).json({ message: 'Event deleted successfully', id });
    } catch (error) {
      next(error);
    }
  };
}
