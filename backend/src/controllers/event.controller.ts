import type { NextFunction, Request, Response } from 'express';
import type { EventQueryOptions, EventSearchFilters } from '../repositories/interfaces';
import type { EventService } from '../services/event.service';

export class EventController {
  constructor(private readonly eventService: EventService) {}

  public create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const event = await this.eventService.createEvent(req.body);
      res.status(201).json({ event });
    } catch (error) {
      next(error);
    }
  };

  public listUpcoming = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = (res.locals.validatedQuery ?? {}) as EventQueryOptions;
      const isAdmin = req.user?.role === 'admin';
      const result = await this.eventService.getUpcomingEvents({
        ...query,
        includePast: isAdmin ? query.includePast : false,
        includeCancelled: isAdmin ? query.includeCancelled : false,
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public search = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = (res.locals.validatedQuery ?? {}) as EventSearchFilters;
      const isAdmin = req.user?.role === 'admin';
      const result = await this.eventService.searchEvents({
        ...query,
        includePast: isAdmin ? query.includePast : false,
        includeCancelled: isAdmin ? query.includeCancelled : false,
      });
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const event = await this.eventService.getEventById(String(req.params.id));
      res.status(200).json({ event });
    } catch (error) {
      next(error);
    }
  };

  public update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const event = await this.eventService.updateEvent(String(req.params.id), req.body);
      res.status(200).json({ event });
    } catch (error) {
      next(error);
    }
  };

  public cancel = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.eventService.cancelEvent(String(req.params.id));
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public remove = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = String(req.params.id);
      await this.eventService.deleteEvent(id);
      res.status(200).json({ message: 'Event deleted successfully', id });
    } catch (error) {
      next(error);
    }
  };
}
