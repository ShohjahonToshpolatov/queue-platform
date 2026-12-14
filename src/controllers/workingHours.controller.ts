import { NextFunction, Request, Response } from 'express';
import {
  bulkUpsertWorkingHours,
  bulkWorkingHoursSchema,
  deleteWorkingHour,
  getWorkingHourById,
  listWorkingHours,
  updateWorkingHour,
  updateWorkingHourSchema,
  upsertWorkingHour,
  upsertWorkingHourSchema,
} from '../services/workingHours.service';
import { getAuthContext, getDbPool, parseUuidParam } from '../utils/validation';

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const staffId =
      req.query.staffId !== undefined
        ? parseUuidParam(req.query.staffId, 'staffId')
        : undefined;
    const workingHours = await listWorkingHours(businessId, staffId, getDbPool(req));
    res.status(200).json({ workingHours });
  } catch (error) {
    next(error);
  }
}

export async function getById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const workingHourId = parseUuidParam(req.params.id, 'working hour id');
    const workingHour = await getWorkingHourById(businessId, workingHourId, getDbPool(req));
    res.status(200).json({ workingHour });
  } catch (error) {
    next(error);
  }
}

export async function upsert(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const input = upsertWorkingHourSchema.parse(req.body);
    const workingHour = await upsertWorkingHour(businessId, input, getDbPool(req));
    res.status(201).json({ workingHour });
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const workingHourId = parseUuidParam(req.params.id, 'working hour id');
    const input = updateWorkingHourSchema.parse(req.body);
    const workingHour = await updateWorkingHour(businessId, workingHourId, input, getDbPool(req));
    res.status(200).json({ workingHour });
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const workingHourId = parseUuidParam(req.params.id, 'working hour id');
    await deleteWorkingHour(businessId, workingHourId, getDbPool(req));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}

export async function bulkUpsert(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const input = bulkWorkingHoursSchema.parse(req.body);
    const workingHours = await bulkUpsertWorkingHours(businessId, input, getDbPool(req));
    res.status(200).json({ workingHours });
  } catch (error) {
    next(error);
  }
}
